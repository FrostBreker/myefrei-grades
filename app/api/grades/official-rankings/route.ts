import { NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { getAcademicProfile, updateManualOfficialRanking } from "@lib/grades/profileService";
import { getStudentOfficialRankingsForPaths } from "@lib/grades/officialRankingService";
import { ManualOfficialRanking } from "@lib/grades/types";
import { requestAuthCheck } from "@lib/api/request_check";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";
import { UserDB } from "@lib/user/types";

/**
 * GET - Get official jury or manual rankings for all academic paths of the authenticated student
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
            if (!profile) {
                return NextResponse.json({
                    success: true,
                    studentNumber: user.studentNumber || null,
                    rankingsByPath: {}
                });
            }

            const rankingsByPath = await getStudentOfficialRankingsForPaths(
                profile.paths,
                user.studentNumber
            );

            return NextResponse.json({
                success: true,
                studentNumber: user.studentNumber || null,
                rankingsByPath
            });
        } catch (error) {
            console.error("Error getting student official rankings:", error);
            if (error instanceof Error) noticeError(error, { route: "grades/official-rankings/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

/**
 * PUT - Save or clear manual official ranking on one of the student's academic paths
 */
export async function PUT(request: Request) {
    return instrumentApiRoute("grades/official-rankings/PUT", async () => {
        try {
            const session = await requestAuthCheck();
            if (!session || !session.user?.email) return;

            const { pathId, ranking } = await request.json();

            if (!pathId) {
                return NextResponse.json({ error: "pathId requis" }, { status: 400 });
            }

            const client = await clientPromise;
            const db = client.db();
            const user = await db.collection<UserDB>("users").findOne({ email: session.user.email });

            if (!user) {
                return NextResponse.json({ error: "Utilisateur non trouvé" }, { status: 404 });
            }

            let sanitizedRanking: ManualOfficialRanking | null = null;
            if (ranking !== null && ranking !== undefined) {
                const annualAverage =
                    ranking.annualAverage !== null && ranking.annualAverage !== "" && ranking.annualAverage !== undefined
                        ? Number(ranking.annualAverage)
                        : null;
                const officialRank =
                    ranking.officialRank !== null && ranking.officialRank !== "" && ranking.officialRank !== undefined
                        ? parseInt(String(ranking.officialRank), 10)
                        : null;
                const realPosition =
                    ranking.realPosition !== null && ranking.realPosition !== "" && ranking.realPosition !== undefined
                        ? parseInt(String(ranking.realPosition), 10)
                        : null;
                const totalRanked =
                    ranking.totalRanked !== null && ranking.totalRanked !== "" && ranking.totalRanked !== undefined
                        ? parseInt(String(ranking.totalRanked), 10)
                        : null;

                if (annualAverage !== null && (Number.isNaN(annualAverage) || annualAverage < 0 || annualAverage > 20)) {
                    return NextResponse.json({ error: "Moyenne officielle invalide (0 à 20)" }, { status: 400 });
                }
                if (officialRank !== null && (Number.isNaN(officialRank) || officialRank < 1)) {
                    return NextResponse.json({ error: "Rang officiel invalide" }, { status: 400 });
                }

                sanitizedRanking = {
                    annualAverage,
                    officialRank,
                    realPosition: realPosition && !Number.isNaN(realPosition) ? realPosition : null,
                    totalRanked: totalRanked && !Number.isNaN(totalRanked) ? totalRanked : null,
                    juryDecision: String(ranking.juryDecision || "").trim(),
                    nextProgram: String(ranking.nextProgram || "").trim()
                };
            }

            const updatedProfile = await updateManualOfficialRanking(
                user._id.toString(),
                pathId,
                sanitizedRanking
            );

            if (!updatedProfile) {
                return NextResponse.json({ error: "Parcours non trouvé" }, { status: 404 });
            }

            const rankingsByPath = await getStudentOfficialRankingsForPaths(
                updatedProfile.paths,
                user.studentNumber
            );

            return NextResponse.json({
                success: true,
                profile: updatedProfile,
                rankingsByPath
            });
        } catch (error) {
            console.error("Error updating manual official ranking:", error);
            if (error instanceof Error) noticeError(error, { route: "grades/official-rankings/PUT" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
