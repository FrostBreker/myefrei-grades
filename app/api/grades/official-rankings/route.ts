import { NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { getAcademicProfile } from "@lib/grades/profileService";
import { getStudentOfficialRankingsBundle } from "@lib/grades/officialRankingService";
import { requestAuthCheck } from "@lib/api/request_check";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";
import { UserDB } from "@lib/user/types";

/**
 * GET - Get admin-published official jury rankings for all academic paths of the authenticated student,
 * plus any published official rankings matched via studentNumber for past years not yet in their profile.
 */
export async function GET() {
    return instrumentApiRoute("grades/official-rankings/GET", async () => {
        try {
            const session = await requestAuthCheck();
            if (!session || !session.user?.email) return;

            const client = await clientPromise;
            const db = client.db();
            const user = await db.collection<UserDB>("users").findOne({ email: session.user.email });

            if (!user) {
                return NextResponse.json({ error: "Utilisateur non trouvé" }, { status: 404 });
            }

            const profile = await getAcademicProfile(user._id.toString());
            const paths = profile?.paths ?? [];

            const { rankingsByPath, unlinkedRankings } = await getStudentOfficialRankingsBundle(
                paths,
                user.studentNumber
            );

            return NextResponse.json({
                success: true,
                studentNumber: user.studentNumber || null,
                rankingsByPath,
                unlinkedRankings
            });
        } catch (error) {
            console.error("Error getting student official rankings:", error);
            if (error instanceof Error) noticeError(error, { route: "grades/official-rankings/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
