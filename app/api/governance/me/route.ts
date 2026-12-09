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
                    openFeedbackCount: 0,
                    pendingRequestsCount: 0,
                });
            }

            let openReportsCount = 0;
            let openFeedbackCount = 0;
            let pendingRequestsCount = 0;

            if (ctx.hasAnyGovernanceRole) {
                const client = await clientPromise;
                const db = client.db();

                if (ctx.isAdmin) {
                    const [reports, feedback, reqCounts] = await Promise.all([
                        db.collection("rankingReports").countDocuments({ status: "open" }),
                        db.collection("templateFeedbackTickets").countDocuments({ status: "open" }),
                        getPendingRequestsCounts(),
                    ]);
                    openReportsCount = reports;
                    openFeedbackCount = feedback;
                    pendingRequestsCount = reqCounts.total;
                } else {
                    const promises: Promise<void>[] = [];
                    if (ctx.promoScopes.length > 0) {
                        const promoOr = ctx.promoScopes.map((p) => ({
                            academicYear: p.academicYear,
                            filiere: p.filiere,
                        }));
                        promises.push(
                            db
                                .collection("rankingReports")
                                .countDocuments({ status: "open", $or: promoOr })
                                .then((c) => {
                                    openReportsCount = c;
                                })
                        );
                    }
                    if (ctx.groupScopes.length > 0) {
                        const groupOr = ctx.groupScopes.map((g) => ({
                            "scope.academicYear": g.academicYear,
                            "scope.cursus": g.cursus,
                            "scope.filiere": g.filiere,
                            "scope.groupe": g.groupe,
                        }));
                        promises.push(
                            db
                                .collection("templateFeedbackTickets")
                                .countDocuments({ status: "open", $or: groupOr })
                                .then((c) => {
                                    openFeedbackCount = c;
                                })
                        );
                    }
                    await Promise.all(promises);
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
                openFeedbackCount,
                pendingRequestsCount,
            });
        } catch (error) {
            console.error("Error in governance/me:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/me/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
