import { NextRequest, NextResponse } from "next/server";
import { processPendingCampaigns } from "@lib/email/campaignService";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";
import { createHash, timingSafeEqual } from "crypto";

/** Constant-time string comparison (hash both sides so lengths always match). */
function safeEqual(a: string, b: string): boolean {
    const ha = createHash("sha256").update(a).digest();
    const hb = createHash("sha256").update(b).digest();
    return timingSafeEqual(ha, hb);
}

/**
 * Optional HTTP endpoint for external cron triggers (protected by CRON_SECRET).
 */
export async function POST(request: NextRequest) {
    return instrumentApiRoute("cron/process-email-campaigns/POST", async () => {
        try {
            const cronSecret = process.env.CRON_SECRET;
            if (!cronSecret) {
                return NextResponse.json(
                    { error: "CRON_SECRET non configuré" },
                    { status: 503 }
                );
            }

            const authHeader = request.headers.get("authorization") || "";
            if (!safeEqual(authHeader, `Bearer ${cronSecret}`)) {
                return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
            }

            const result = await processPendingCampaigns();
            return NextResponse.json({ success: true, ...result });
        } catch (error) {
            console.error("Error in email campaign cron:", error);
            if (error instanceof Error) {
                noticeError(error, { route: "cron/process-email-campaigns/POST" });
            }
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
