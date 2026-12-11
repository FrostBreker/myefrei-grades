import { processPendingCampaigns } from "./campaignService";

declare global {
    var _emailCampaignSchedulerStarted: boolean | undefined;
}

const CHECK_INTERVAL_MS = 30 * 60 * 1000; // Every 30 minutes
const INITIAL_DELAY_MS = 60 * 1000; // 1 minute after server startup

/**
 * Start a lightweight in-process scheduler for long-running Node.js deployments (Docker).
 * Automatically drains running email campaigns every day as the 24h Resend quota refreshes,
 * protected by a MongoDB distributed lock.
 */
export function startEmailCampaignScheduler(): void {
    if (global._emailCampaignSchedulerStarted) {
        return;
    }

    const shouldRun =
        process.env.NODE_ENV === "production" ||
        process.env.ENABLE_EMAIL_SCHEDULER === "true";

    if (!shouldRun) {
        return;
    }

    global._emailCampaignSchedulerStarted = true;
    console.log("📬 [EmailScheduler] Automatic campaign processor enabled (every 30 min)");

    const tick = async () => {
        try {
            const result = await processPendingCampaigns();
            if (result.sent > 0 || result.skipped > 0 || result.failed > 0) {
                console.log(
                    `📬 [EmailScheduler] Batch done: sent=${result.sent}, skipped=${result.skipped}, failed=${result.failed}, remainingQuota=${result.remainingQuotaAfter}`
                );
            }
        } catch (err) {
            console.error("📬 [EmailScheduler] Error processing campaigns:", err);
        }
    };

    const initialTimer = setTimeout(() => {
        void tick();
    }, INITIAL_DELAY_MS);
    if (typeof initialTimer.unref === "function") {
        initialTimer.unref();
    }

    const interval = setInterval(() => {
        void tick();
    }, CHECK_INTERVAL_MS);
    if (typeof interval.unref === "function") {
        interval.unref();
    }
}
