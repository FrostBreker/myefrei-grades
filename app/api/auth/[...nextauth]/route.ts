import NextAuth, { AuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { MongoDBAdapter } from "@next-auth/mongodb-adapter";
import clientPromise from "../../../lib/mongodb";

// 14 days, rolling (renewed on activity)
export const SESSION_MAX_AGE = 14 * 24 * 60 * 60;

const clientId: string | undefined = process.env.GOOGLE_CLIENT_ID;
const clientSecret: string | undefined = process.env.GOOGLE_CLIENT_SECRET;

if (!clientId || !clientSecret) {
    throw new Error("Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET environment variables");
}

export const authOptions: AuthOptions = {
    providers: [
        GoogleProvider({
            clientId: clientId,
            clientSecret: clientSecret,
        }),
    ],
    adapter: MongoDBAdapter(clientPromise),
    session: {
        strategy: "jwt",
        maxAge: SESSION_MAX_AGE,
        updateAge: 24 * 60 * 60, // refresh the cookie at most once a day
    },
    callbacks: {
        async signIn() {
            return true;
        },
        async redirect({ url, baseUrl }) {
            if (url.startsWith("/") && !url.startsWith("//")) {
                return `${baseUrl}${url}`;
            }
            try {
                if (new URL(url).origin === baseUrl) {
                    return url;
                }
            } catch {
                // Invalid URL, fall back to baseUrl
            }
            return baseUrl;
        },
        async session({ session }) {
            return session;
        },
        /**
         * Revocable JWT sessions: every token carries the user's `sessionVersion` (sv).
         * The session is rejected (and its cookie cleared by NextAuth) when the user no
         * longer exists (account deleted) or when `sessionVersion` was incremented
         * (e.g. "log out everywhere", ban). Throwing here makes getServerSession return null.
         */
        async jwt({ token, user }) {
            const email = token.email;
            if (!email) {
                throw new Error("SESSION_REVOKED");
            }

            const client = await clientPromise;
            const dbUser = await client.db().collection("users").findOne(
                { email },
                { projection: { _id: 1, sessionVersion: 1 } }
            );
            if (!dbUser) {
                throw new Error("SESSION_REVOKED");
            }

            const currentVersion = typeof dbUser.sessionVersion === "number" ? dbUser.sessionVersion : 0;

            // Fresh sign-in: stamp the current version
            if (user) {
                token.sv = currentVersion;
                return token;
            }

            const tokenVersion = typeof token.sv === "number" ? token.sv : 0;
            if (tokenVersion !== currentVersion) {
                throw new Error("SESSION_REVOKED");
            }

            return token;
        }
    },
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };