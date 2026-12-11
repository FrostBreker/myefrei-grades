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

/**
 * Create a magic login link token stored hashed in MongoDB (expires in `ttlDays` days).
 * Admin accounts are never allowed to use magic login links.
 */
export async function createMagicLoginToken(params: {
    userId: ObjectId | string;
    email: string;
    redirectTo: string;
    campaignId?: ObjectId;
    ttlDays?: number;
}): Promise<string> {
    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const ttlDays = params.ttlDays ?? 7;
    const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);

    const client = await clientPromise;
    const db = client.db();

    const doc: Omit<MagicLoginTokenDB, "_id"> = {
        tokenHash,
        userId: typeof params.userId === "string" ? new ObjectId(params.userId) : params.userId,
        email: params.email,
        redirectTo: sanitizeInternalRedirect(params.redirectTo),
        ...(params.campaignId ? { campaignId: params.campaignId } : {}),
        createdAt: now,
        expiresAt,
        useCount: 0,
    };

    await db.collection<MagicLoginTokenDB>(MAGIC_TOKENS_COLLECTION).insertOne(doc as MagicLoginTokenDB);

    return `${getAppBaseUrl()}/api/auth/magic-link?token=${encodeURIComponent(rawToken)}`;
}

/**
 * Verify a raw magic login token, ensuring it exists and is not expired.
 */
export async function verifyMagicLoginToken(rawToken: string): Promise<MagicLoginTokenDB | null> {
    if (!rawToken || typeof rawToken !== "string" || rawToken.length < 32 || rawToken.length > 128) {
        return null;
    }

    const tokenHash = hashToken(rawToken);
    const client = await clientPromise;
    const db = client.db();

    const tokenDoc = await db.collection<MagicLoginTokenDB>(MAGIC_TOKENS_COLLECTION).findOne({
        tokenHash,
        expiresAt: { $gt: new Date() },
    });

    if (!tokenDoc) return null;

    await db.collection<MagicLoginTokenDB>(MAGIC_TOKENS_COLLECTION).updateOne(
        { _id: tokenDoc._id },
        {
            $inc: { useCount: 1 },
            $set: { lastUsedAt: new Date() },
        }
    );

    return tokenDoc;
}
