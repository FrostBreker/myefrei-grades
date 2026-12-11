import { NextRequest, NextResponse } from "next/server";
import { encode } from "next-auth/jwt";
import clientPromise from "@lib/mongodb";
import { sanitizeInternalRedirect, verifyMagicLoginToken } from "@lib/email/tokens";
import { getAppBaseUrl } from "@lib/email/types";

const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // 30 days (NextAuth default)

/**
 * GET /api/auth/magic-link?token=...
 * Authenticates a non-admin student directly from a reactivation/reminder email link
 * by issuing a standard NextAuth JWT session cookie, then redirects to the target page.
 */
export async function GET(request: NextRequest) {
    const baseUrl = getAppBaseUrl();
    const { searchParams } = new URL(request.url);
    const rawToken = searchParams.get("token") || "";

    try {
        const secret = process.env.NEXTAUTH_SECRET;
        if (!secret) {
            return NextResponse.redirect(`${baseUrl}/?magic_link=error`);
        }

        const tokenDoc = await verifyMagicLoginToken(rawToken);
        if (!tokenDoc) {
            return NextResponse.redirect(`${baseUrl}/?magic_link=expired`);
        }

        const client = await clientPromise;
        const db = client.db();

        const user = await db.collection("users").findOne(
            { _id: tokenDoc.userId },
            { projection: { _id: 1, email: 1, name: 1, image: 1, role: 1 } }
        );

        // Security: never allow magic-link login for admin accounts or deleted users
        if (!user || !user.email || user.role === "admin") {
            return NextResponse.redirect(`${baseUrl}/?magic_link=invalid`);
        }

        // Update lastLogin timestamp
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
            },
            secret,
            maxAge: SESSION_MAX_AGE,
        });

        const redirectPath = sanitizeInternalRedirect(tokenDoc.redirectTo);
        const response = NextResponse.redirect(`${baseUrl}${redirectPath}`);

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
            maxAge: SESSION_MAX_AGE,
        });

        return response;
    } catch (error) {
        console.error("[MagicLink] Error authenticating via magic link:", error);
        return NextResponse.redirect(`${baseUrl}/?magic_link=error`);
    }
}
