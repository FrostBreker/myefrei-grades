import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { requireAuth } from "@lib/api/request_check";
import { fetchLatestGitHubRelease } from "@lib/changelogs/githubReleases";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

/**
 * GET /api/user/changelog
 * Checks whether an already-registered user should be shown the latest changelog popup.
 */
export async function GET() {
    return instrumentApiRoute("user/changelog/GET", async () => {
        try {
            const { session, errorResponse } = await requireAuth();
            if (errorResponse) return errorResponse;

            const client = await clientPromise;
            const db = client.db();

            const user = await db.collection("users").findOne(
                { email: session.user.email },
                {
                    projection: {
                        _id: 1,
                        emailVerified: 1,
                        firstName: 1,
                        lastName: 1,
                        studentNumber: 1,
                        createdAt: 1,
                        lastSeenChangelogVersion: 1,
                    },
                }
            );

            // Only show to users who have completed registration (verified + profile)
            if (
                !user ||
                !user.emailVerified ||
                !user.firstName ||
                !user.lastName ||
                !user.studentNumber
            ) {
                return NextResponse.json({ shouldShow: false, release: null });
            }

            // Ensure the user also completed academic path setup
            const academicProfile = await db.collection("academicProfiles").findOne(
                { userId: user._id },
                { projection: { paths: 1 } }
            );
            if (!academicProfile || !Array.isArray(academicProfile.paths) || academicProfile.paths.length === 0) {
                return NextResponse.json({ shouldShow: false, release: null });
            }

            const latestRelease = await fetchLatestGitHubRelease();
            if (!latestRelease || !latestRelease.tag_name) {
                return NextResponse.json({ shouldShow: false, release: null });
            }

            // Already seen this version
            if (user.lastSeenChangelogVersion === latestRelease.tag_name) {
                return NextResponse.json({ shouldShow: false, release: null });
            }

            // If this is a brand-new user who registered AFTER the release was published,
            // silently mark the current release as seen so they only see future updates.
            if (!user.lastSeenChangelogVersion && user.createdAt && latestRelease.published_at) {
                const userCreatedAt = new Date(user.createdAt);
                const releasePublishedAt = new Date(latestRelease.published_at);
                if (
                    !Number.isNaN(userCreatedAt.getTime()) &&
                    !Number.isNaN(releasePublishedAt.getTime()) &&
                    userCreatedAt.getTime() > releasePublishedAt.getTime()
                ) {
                    await db.collection("users").updateOne(
                        { _id: user._id },
                        { $set: { lastSeenChangelogVersion: latestRelease.tag_name } }
                    );
                    return NextResponse.json({ shouldShow: false, release: null });
                }
            }

            return NextResponse.json({
                shouldShow: true,
                release: latestRelease,
            });
        } catch (error) {
            console.error("Error checking changelog status:", error);
            if (error instanceof Error) noticeError(error, { route: "user/changelog/GET" });
            return NextResponse.json({ shouldShow: false, release: null });
        }
    });
}

/**
 * POST /api/user/changelog
 * Marks a changelog release version as seen for the authenticated user.
 */
export async function POST(request: NextRequest) {
    return instrumentApiRoute("user/changelog/POST", async () => {
        try {
            const { session, errorResponse } = await requireAuth();
            if (errorResponse) return errorResponse;

            const body = await request.json().catch(() => null);
            const rawVersion = typeof body?.version === "string" ? body.version.trim() : "";

            if (!rawVersion || rawVersion.length > 50) {
                return NextResponse.json(
                    { error: "Version invalide" },
                    { status: 400 }
                );
            }

            const client = await clientPromise;
            const db = client.db();

            await db.collection("users").updateOne(
                { email: session.user.email },
                { $set: { lastSeenChangelogVersion: rawVersion } }
            );

            return NextResponse.json({ success: true });
        } catch (error) {
            console.error("Error marking changelog as seen:", error);
            if (error instanceof Error) noticeError(error, { route: "user/changelog/POST" });
            return NextResponse.json(
                { error: "Erreur serveur" },
                { status: 500 }
            );
        }
    });
}
