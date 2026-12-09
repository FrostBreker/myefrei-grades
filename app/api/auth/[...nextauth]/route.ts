import NextAuth, { AuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { MongoDBAdapter } from "@next-auth/mongodb-adapter";
import clientPromise from "../../../lib/mongodb";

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
        async jwt({ token }) {
            return token;
        }
    },
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };