import { NextRequest, NextResponse } from "next/server";
import { encode } from "next-auth/jwt";
import clientPromise from "@lib/mongodb";
import { consumeMagicLoginToken, sanitizeInternalRedirect } from "@lib/email/tokens";
import { getAppBaseUrl } from "@lib/email/types";

// Sessions opened from an email link are shorter than regular Google sessions (30 days).
const MAGIC_SESSION_MAX_AGE = 7 * 24 * 60 * 60; // 7 days

/**
 * GET /api/auth/magic-link?token=...
 * Legacy entry point (links already sent by email). Never consumes the token:
 * it only forwards to the confirmation page, so email scanners and link previews
 * cannot open a session.
 */
export async function GET(request: NextRequest) {
    const baseUrl = getAppBaseUrl();
    const rawToken = new URL(request.url).searchParams.get("token") || "";
    return NextResponse.redirect(
        `${baseUrl}/magic-link?token=${encodeURIComponent(rawToken)}`,
        303
    );
}

function redirectWithError(baseUrl: string, error: "expired" | "invalid" | "error") {
    return NextResponse.redirect(`${baseUrl}/magic-link?error=${error}`, 303);
}

/**
 * POST /api/auth/magic-link (form field `token`)
 * Consumes a single-use token and issues a NextAuth JWT session cookie for a regular student.
 * Admins and students holding a delegate role must sign in with Google.
 */
export async function POST(request: NextRequest) {
    const baseUrl = getAppBaseUrl();

    try {
        const secret = process.env.NEXTAUTH_SECRET;
        if (!secret) {
            return redirectWithError(baseUrl, "error");
        }

        const form = await request.formData().catch(() => null);
        const rawToken = form?.get("token");

        const tokenDoc = await consumeMagicLoginToken(rawToken);
        if (!tokenDoc) {
            return redirectWithError(baseUrl, "expired");
        }

        const client = await clientPromise;
        const db = client.db();

        const [user, activeDelegateRole] = await Promise.all([
            db.collection("users").findOne(
                { _id: tokenDoc.userId },
                { projection: { _id: 1, email: 1, name: 1, image: 1, role: 1, sessionVersion: 1 } }
            ),
            db.collection("delegateRoles").findOne(
                { userId: tokenDoc.userId, active: true },
                { projection: { _id: 1 } }
            ),
        ]);

        // Security: no magic-link login for deleted users, admins or delegates
        // (accounts that can see other students' data must use Google sign-in).
        if (!user || !user.email || user.role === "admin" || activeDelegateRole) {
            return redirectWithError(baseUrl, "invalid");
        }

        await db.collection("users").updateOne(
            { _id: user._id },
            { $set: { lastLogin: new Date() } }
        );

        const jwtToken = await encode({
            token: {
                sub: user._id.toString(),
                email: user.email,
                name: user.name || user.email,
                picture: user.image || undefined,
                sv: typeof user.sessionVersion === "number" ? user.sessionVersion : 0,
            },
            secret,
            maxAge: MAGIC_SESSION_MAX_AGE,
        });

        const redirectPath = sanitizeInternalRedirect(tokenDoc.redirectTo);
        const response = NextResponse.redirect(`${baseUrl}${redirectPath}`, 303);

        const isSecure =
            baseUrl.startsWith("https://") ||
            request.nextUrl.protocol === "https:" ||
            process.env.NODE_ENV === "production";

        const cookieName = isSecure
            ? "__Secure-next-auth.session-token"
            : "next-auth.session-token";

        response.cookies.set(cookieName, jwtToken, {
            httpOnly: true,
            sameSite: "lax",
            path: "/",
            secure: isSecure,
            maxAge: MAGIC_SESSION_MAX_AGE,
        });

        return response;
    } catch (error) {
        console.error("[MagicLink] Error authenticating via magic link:", error);
        return redirectWithError(baseUrl, "error");
    }
}
