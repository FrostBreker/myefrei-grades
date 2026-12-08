import { NextResponse } from "next/server";
import { requestAuthCheck } from "@lib/api/request_check";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";
import { GetUserSemesterBySemesterId } from "@lib/userSemesters/users";
import clientPromise from "@lib/mongodb";
import { RankingDB } from "@lib/stats/types";
import { CohortDistribution, CohortDistributionPayload } from "@lib/grades/whatIf";

function buildDistribution(
    name: string,
    rankings: RankingDB["studentRankings"],
    currentUserId: string
): CohortDistribution | null {
    if (!rankings || rankings.length === 0) return null;

    const allAverages = rankings
        .map((r) => r.average)
        .filter((a): a is number => typeof a === "number" && !Number.isNaN(a));

    if (allAverages.length === 0) return null;

    const otherAverages = rankings
        .filter((r) => r.userId?.toString() !== currentUserId)
        .map((r) => Math.round(r.average * 100) / 100)
        .filter((a) => !Number.isNaN(a))
        .sort((a, b) => b - a);

    const sum = allAverages.reduce((acc, v) => acc + v, 0);
    const cohortAverage = Math.round((sum / allAverages.length) * 100) / 100;

    return {
        name,
        otherAverages,
        totalIncludingSelf: otherAverages.length + 1,
        cohortAverage,
    };
}

export async function GET(request: Request) {
    return instrumentApiRoute("grades/cohort-distribution/GET", async () => {
        try {
            const session = await requestAuthCheck();
            if (!session?.user) {
                return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
            }

            const { searchParams } = new URL(request.url);
            const semesterId = searchParams.get("semesterId");
            if (!semesterId) {
                return NextResponse.json({ error: "semesterId requis" }, { status: 400 });
            }

            const semester = await GetUserSemesterBySemesterId(semesterId);
            if (!semester) {
                return NextResponse.json({ error: "Semestre non trouvé" }, { status: 404 });
            }

            if (semester.userEmail && session.user.email && semester.userEmail !== session.user.email) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const client = await clientPromise;
            const db = client.db();

            const latestFiliereStats = (await db.collection("gradesStats").findOne(
                {
                    name: semester.filiere,
                    semester: semester.semester,
                    academicYear: semester.academicYear,
                },
                {
                    sort: { date: -1 },
                    projection: { studentRankings: 1 },
                }
            )) as Pick<RankingDB, "studentRankings"> | null;

            const currentUserId = semester.userId.toString();
            const allRankings = latestFiliereStats?.studentRankings ?? [];

            const filiereDist = buildDistribution(semester.filiere, allRankings, currentUserId);

            const groupRankings = allRankings.filter((r) => r.spe === semester.groupe);
            const groupeDist =
                groupRankings.length >= 2 && groupRankings.length !== allRankings.length
                    ? buildDistribution(semester.groupe, groupRankings, currentUserId)
                    : null;

            const payload: CohortDistributionPayload = {
                filiere: filiereDist,
                groupe: groupeDist,
            };

            return NextResponse.json({
                success: true,
                distribution: payload,
            });
        } catch (error) {
            console.error("Error getting cohort distribution:", error);
            if (error instanceof Error) {
                noticeError(error, { route: "grades/cohort-distribution/GET" });
            }
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    }, { email: undefined });
}
