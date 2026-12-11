import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { MagicLoginTokenDB, getAppBaseUrl } from "./types";

const MAGIC_TOKENS_COLLECTION = "magicLoginTokens";

function getSigningSecret(): string {
    const secret = process.env.NEXTAUTH_SECRET;
    if (!secret) {
        throw new Error("NEXTAUTH_SECRET is not configured");
    }
    return secret;
}

function hashToken(rawToken: string): string {
    return createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Create a tamper-proof HMAC unsubscribe token for a userId.
 * Format: <userId>.<hmacHex>
 */
export function createUnsubscribeToken(userId: string): string {
    const sig = createHmac("sha256", getSigningSecret())
        .update(`unsubscribe:${userId}`)
        .digest("hex");
    return `${userId}.${sig}`;
}

/**
 * Verify an unsubscribe token and return the userId if valid.
 */
export function verifyUnsubscribeToken(token: string): string | null {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;

    const [userId, providedSig] = parts;
    if (!ObjectId.isValid(userId) || !/^[a-f0-9]{64}$/i.test(providedSig)) {
        return null;
    }

    const expectedSig = createHmac("sha256", getSigningSecret())
        .update(`unsubscribe:${userId}`)
        .digest("hex");

    const a = Buffer.from(providedSig, "hex");
    const b = Buffer.from(expectedSig, "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return null;
    }

    return userId;
}

export function buildUnsubscribeUrl(userId: string): string {
    const token = createUnsubscribeToken(userId);
    return `${getAppBaseUrl()}/unsubscribe?token=${encodeURIComponent(token)}`;
}

/**
 * Sanitize redirect path to ensure it stays strictly internal.
 */
export function sanitizeInternalRedirect(path: string): string {
    if (!path || typeof path !== "string") return "/grades";
    if (!path.startsWith("/") || path.startsWith("//")) return "/grades";
    return path;
}

/** Default lifetime of a magic login link. Kept short because the link grants a full session. */
export const MAGIC_LINK_TTL_DAYS = 3;

/**
 * Create a single-use magic login link token stored hashed in MongoDB (expires in `ttlDays` days).
 * Admin and delegate accounts are refused at consumption time.
 * The link opens a confirmation page: the session is only issued by an explicit POST,
 * so email scanners and link previews cannot consume it.
 */
export async function createMagicLoginToken(params: {
    userId: ObjectId | string;
    email: string;
    redirectTo: string;
    campaignId?: ObjectId;
    ttlDays?: number;
    /** Overrides ttlDays when set (still capped by MAGIC_LINK_TTL_DAYS). */
    ttlHours?: number;
    /** Admin who generated the link manually, for traceability. */
    createdBy?: ObjectId;
}): Promise<string> {
    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const maxTtlMs = MAGIC_LINK_TTL_DAYS * 24 * 60 * 60 * 1000;
    const requestedTtlMs =
        params.ttlHours !== undefined
            ? params.ttlHours * 60 * 60 * 1000
            : (params.ttlDays ?? MAGIC_LINK_TTL_DAYS) * 24 * 60 * 60 * 1000;
    const expiresAt = new Date(now.getTime() + Math.min(requestedTtlMs, maxTtlMs));

    const client = await clientPromise;
    const db = client.db();

    const doc: Omit<MagicLoginTokenDB, "_id"> = {
        tokenHash,
        userId: typeof params.userId === "string" ? new ObjectId(params.userId) : params.userId,
        email: params.email,
        redirectTo: sanitizeInternalRedirect(params.redirectTo),
        ...(params.campaignId ? { campaignId: params.campaignId } : {}),
        ...(params.createdBy ? { createdBy: params.createdBy } : {}),
        createdAt: now,
        expiresAt,
        useCount: 0,
    };

    await db.collection<MagicLoginTokenDB>(MAGIC_TOKENS_COLLECTION).insertOne(doc as MagicLoginTokenDB);

    return `${getAppBaseUrl()}/magic-link?token=${encodeURIComponent(rawToken)}`;
}

function isWellFormedRawToken(rawToken: unknown): rawToken is string {
    return typeof rawToken === "string" && /^[a-f0-9]{64}$/i.test(rawToken);
}

/**
 * Atomically consume a raw magic login token: succeeds only once, and only before expiry.
 * Returns the token document, or null if it is unknown, expired or already used.
 */
export async function consumeMagicLoginToken(rawToken: unknown): Promise<MagicLoginTokenDB | null> {
    if (!isWellFormedRawToken(rawToken)) {
        return null;
    }

    const tokenHash = hashToken(rawToken);
    const client = await clientPromise;
    const db = client.db();

    const result = await db.collection<MagicLoginTokenDB>(MAGIC_TOKENS_COLLECTION).findOneAndUpdate(
        {
            tokenHash,
            expiresAt: { $gt: new Date() },
            useCount: 0,
        },
        {
            $inc: { useCount: 1 },
            $set: { lastUsedAt: new Date() },
        },
        { returnDocument: "after" }
    );

    return result.value ?? null;
}
