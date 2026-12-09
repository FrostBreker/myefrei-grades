import {getServerSession, Session} from "next-auth";
import {authOptions} from "@api/auth/[...nextauth]/route";
import {NextResponse} from "next/server";
import {isAdmin} from "@lib/user/checkAdmin";

export function unauthorizedResponse(): NextResponse {
    return NextResponse.json({error: "Non autorisé"}, {status: 401});
}

export function forbiddenResponse(): NextResponse {
    return NextResponse.json({error: "Accès refusé"}, {status: 403});
}

export type AuthenticatedSession = Session & {
    user: NonNullable<Session["user"]> & { email: string };
};

export async function requestAuthCheck(): Promise<AuthenticatedSession | null> {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
        return null;
    }
    return session as AuthenticatedSession;
}

export async function requestAdminCheck(): Promise<AuthenticatedSession | null> {
    const session = await requestAuthCheck();
    if (!session) {
        return null;
    }

    const userIsAdmin = await isAdmin();
    if (!userIsAdmin) {
        return null;
    }

    return session;
}

export async function requireAuth(): Promise<
    { session: AuthenticatedSession; errorResponse: null } | { session: null; errorResponse: NextResponse }
> {
    const session = await requestAuthCheck();
    if (!session) {
        return {session: null, errorResponse: unauthorizedResponse()};
    }
    return {session, errorResponse: null};
}

export async function requireAdmin(): Promise<
    { session: AuthenticatedSession; errorResponse: null } | { session: null; errorResponse: NextResponse }
> {
    const session = await requestAuthCheck();
    if (!session) {
        return {session: null, errorResponse: unauthorizedResponse()};
    }

    const userIsAdmin = await isAdmin();
    if (!userIsAdmin) {
        return {session: null, errorResponse: forbiddenResponse()};
    }

    return {session, errorResponse: null};
}