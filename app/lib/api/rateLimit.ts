/**
 * In-memory fixed-window rate limiter.
 *
 * The app runs as a single long-lived Node process (Docker), so a process-local
 * store is enough. If the app is ever scaled to several instances, move this
 * store to MongoDB/Redis.
 */

interface Bucket {
    count: number;
    resetAt: number;
}

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();
const SWEEP_INTERVAL_MS = 60_000;
const MAX_BUCKETS = 50_000;

function sweep(now: number) {
    if (now - lastSweep < SWEEP_INTERVAL_MS && buckets.size < MAX_BUCKETS) return;
    lastSweep = now;
    for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key);
    }
}

export interface RateLimitResult {
    allowed: boolean;
    retryAfterSeconds: number;
}

export function consumeRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    sweep(now);

    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return { allowed: true, retryAfterSeconds: 0 };
    }

    bucket.count += 1;
    if (bucket.count > limit) {
        return {
            allowed: false,
            retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        };
    }
    return { allowed: true, retryAfterSeconds: 0 };
}

export interface RateLimitRule {
    /** Rule id, part of the bucket key */
    id: string;
    method: string | "MUTATING";
    /** Path prefix (matched with startsWith) */
    path: string;
    limit: number;
    windowMs: number;
}

const MINUTE = 60_000;

/** Most specific rules first: every matching rule is enforced. */
export const RATE_LIMIT_RULES: RateLimitRule[] = [
    // Login with a magic link (unauthenticated): brute force / token spraying
    { id: "magic-link", method: "POST", path: "/api/auth/magic-link", limit: 20, windowMs: 10 * MINUTE },
    // Email verification
    { id: "send-verif", method: "POST", path: "/api/user/send-verification", limit: 5, windowMs: 10 * MINUTE },
    { id: "verify-code", method: "POST", path: "/api/user/verify-code", limit: 10, windowMs: 10 * MINUTE },
    // User generated content / reports
    { id: "report", method: "POST", path: "/api/stats/report", limit: 10, windowMs: 10 * MINUTE },
    { id: "feedback", method: "POST", path: "/api/governance/feedback", limit: 20, windowMs: 10 * MINUTE },
    { id: "requests", method: "POST", path: "/api/governance/requests", limit: 10, windowMs: 10 * MINUTE },
    { id: "profile", method: "PUT", path: "/api/user/profile", limit: 20, windowMs: 10 * MINUTE },
    // Directory search (enumeration)
    { id: "user-search", method: "GET", path: "/api/governance/users/search", limit: 60, windowMs: MINUTE },
    // Admin actions on users (magic link generation)
    { id: "admin-users", method: "POST", path: "/api/admin/users/", limit: 60, windowMs: 10 * MINUTE },
    // Global safety net on every state-changing API call
    { id: "mutating", method: "MUTATING", path: "/api/", limit: 120, windowMs: MINUTE },
];

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function matchRateLimitRules(method: string, pathname: string): RateLimitRule[] {
    return RATE_LIMIT_RULES.filter((rule) => {
        if (!pathname.startsWith(rule.path)) return false;
        if (rule.method === "MUTATING") return MUTATING.has(method);
        return rule.method === method;
    });
}
