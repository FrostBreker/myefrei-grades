import { NextRequest, NextResponse } from "next/server";
import { getGovernanceContext, isPromoLeadFor } from "@lib/governance/permissions";
import { getGovernanceAuditLogs } from "@lib/governance/auditService";
import { Cursus } from "@lib/grades/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/audit/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.isPromoLeadAny) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const academicYear = searchParams.get("academicYear") || undefined;
            const cursus = (searchParams.get("cursus") || undefined) as Cursus | undefined;
            const filiere = searchParams.get("filiere") || undefined;
            const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit")) || 40));

            if (!ctx.isAdmin) {
                if (!academicYear || !cursus || !filiere || !isPromoLeadFor(ctx, { academicYear, cursus, filiere })) {
                    return NextResponse.json({ error: "Périmètre promo requis" }, { status: 403 });
                }
            }

            const logs = await getGovernanceAuditLogs({ academicYear, cursus, filiere, limit });
            return NextResponse.json({ success: true, logs });
        } catch (error) {
            console.error("Error in governance/audit GET:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/audit/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
