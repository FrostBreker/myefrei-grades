import {NextResponse} from "next/server";
import clientPromise from "@lib/mongodb";
import {requireAuth} from "@lib/api/request_check";
import {instrumentApiRoute, noticeError} from "@lib/newrelic";
import {UserSemesterDB} from "@lib/grades/types";
import {GetUserSemesterBySemesterId} from "@lib/userSemesters/users";
import {GetGlobalStatistics} from "@lib/stats/global_statistics";
import {UserStats} from "@lib/stats/types";

export async function GET(request: Request) {
    return instrumentApiRoute('grades/stats/GET', async () => {
        try {
            const {session, errorResponse} = await requireAuth();
            if (errorResponse) return errorResponse;

            const {searchParams} = new URL(request.url);
            const semesterId = searchParams.get('semesterId');

            if (!semesterId) {
                return NextResponse.json(
                    {error: "semesterId requis"},
                    {status: 400}
                );
            }

            const client = await clientPromise;
            const db = client.db();
            const user = await db.collection('users').findOne({email: session.user.email});
            if (!user) {
                return NextResponse.json(
                    {error: "Utilisateur non trouvé"},
                    {status: 404}
                );
            }

            const semester: UserSemesterDB | null = await GetUserSemesterBySemesterId(semesterId);
            if (!semester) {
                return NextResponse.json(
                    {error: "Semestre non trouvé"},
                    {status: 404}
                );
            }

            if (!semester.userId || semester.userId.toString() !== user._id.toString()) {
                return NextResponse.json(
                    {error: "Accès refusé"},
                    {status: 403}
                );
            }

            const stats: UserStats | null = await GetGlobalStatistics({
                userId: semester.userId,
                semester: semester.semester,
                academicYear: semester.academicYear,
            });
            if (!stats) {
                return NextResponse.json(
                    {error: "Statistiques non trouvées"},
                    {status: 404}
                );
            }

            return NextResponse.json({
                success: true,
                stats,
                userAverage: stats.overall?.userAverage?.current,
            });

        } catch (error) {
            console.error("Error getting stats:", error);
            if (error instanceof Error) noticeError(error, {route: 'grades/stats/GET'});
            return NextResponse.json(
                {error: "Erreur serveur"},
                {status: 500}
            );
        }
    }, {email: undefined});
}