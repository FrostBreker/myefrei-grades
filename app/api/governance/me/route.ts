import { NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { getGovernanceContext } from "@lib/governance/permissions";
import { getPendingRequestsCounts } from "@lib/governance/requestService";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

export async function GET() {
    return instrumentApiRoute("governance/me/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx) {
                return NextResponse.json({
                    authenticated: false,
                    isAdmin: false,
                    hasAnyGovernanceRole: false,
                    isPromoLeadAny: false,
                    roles: [],
                    promoScopes: [],
                    groupScopes: [],
                    openReportsCount: 0,
                    pendingRequestsCount: 0,
                });
            }

            let openReportsCount = 0;
            let pendingRequestsCount = 0;

            if (ctx.isPromoLeadAny || ctx.isAdmin) {
                const client = await clientPromise;
                const db = client.db();

                if (ctx.isAdmin) {
                    const [reports, reqCounts] = await Promise.all([
                        db.collection("rankingReports").countDocuments({ status: "open" }),
                        getPendingRequestsCounts(),
                    ]);
                    openReportsCount = reports;
                    pendingRequestsCount = reqCounts.total;
                } else if (ctx.promoScopes.length > 0) {
                    // Count open reports scoped to the promo lead's promos
                    const promoOr = ctx.promoScopes.map((p) => ({
                        academicYear: p.academicYear,
                        filiere: p.filiere,
                    }));
                    openReportsCount = await db.collection("rankingReports").countDocuments({
                        status: "open",
                        $or: promoOr,
                    });
                }
            }

            return NextResponse.json({
                authenticated: true,
                userId: ctx.userId,
                userEmail: ctx.userEmail,
                userName: ctx.userName,
                isAdmin: ctx.isAdmin,
                hasAnyGovernanceRole: ctx.hasAnyGovernanceRole,
                isPromoLeadAny: ctx.isPromoLeadAny,
                roles: ctx.roles,
                promoScopes: ctx.promoScopes,
                groupScopes: ctx.groupScopes,
                openReportsCount,
                pendingRequestsCount,
            });
        } catch (error) {
            console.error("Error in governance/me:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/me/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
