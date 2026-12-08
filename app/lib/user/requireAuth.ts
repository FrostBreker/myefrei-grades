import { cache } from "react";
import { getServerSession, Session } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@api/auth/[...nextauth]/route";
import clientPromise from "@lib/mongodb";
import { UserDB } from "@lib/user/types";
import { checkIfProfileComplete } from "@lib/user/checkIfProfileComplete";
import { checkIfEmailVerified } from "@lib/user/checkIfEmailVerified";

interface RequireAuthOptions {
    requireCompleteProfile?: boolean;
    requireVerifiedEmail?: boolean;
}

/**
 * Per-request cached loader for session + DB user.
 * Deduplicates getServerSession and users.findOne within the same React Server render.
 */
export const getAuthenticatedUser = cache(async (): Promise<{ session: Session; user: UserDB } | null> => {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
        return null;
    }

    const client = await clientPromise;
    const db = client.db();
    const user = await db.collection<UserDB>("users").findOne({ email: session.user.email });
    if (!user) {
        return null;
    }

    return { session, user };
});

/**
 * Ensures the user is authenticated (and optionally has completed onboarding & email verification).
 * Redirects automatically if any requirement is not met.
 */
export async function requireAuthenticatedUser(
    options: RequireAuthOptions = {}
): Promise<{ session: Session; user: UserDB }> {
    const { requireCompleteProfile = true, requireVerifiedEmail = true } = options;

    const auth = await getAuthenticatedUser();
    if (!auth) {
        redirect("/");
    }

    if (requireCompleteProfile && !checkIfProfileComplete(auth.user)) {
        redirect("/onboarding");
    }

    if (requireVerifiedEmail && !checkIfEmailVerified(auth.user)) {
        redirect("/verify-email");
    }

    return auth;
}
