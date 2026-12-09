import {after, NextResponse} from "next/server";
import {getUserSemesters, getSemesterById, updateSemesterGrades, updateSemesterBranch} from "@lib/grades/semesterService";
import clientPromise from "@lib/mongodb";
import {UE, UserSemester} from "@lib/grades/types";
import {isSemesterLocked} from "@lib/grades/utils";
import {requireAuth} from "@lib/api/request_check";
import {instrumentApiRoute, noticeError, startBackgroundTransaction, addCustomAttributes} from "@lib/newrelic";
import {ConstructGlobalStatisticsDocument, UpdateLastGlobalStatistics} from "@lib/stats/global_statistics";
import {FetchStatisticsOPTS} from "@lib/types";

export async function GET(request: Request) {
    return instrumentApiRoute('grades/semesters/GET', async () => {
        try {
            // Check authentication
            const {session, errorResponse} = await requireAuth();
            if (errorResponse) return errorResponse;

            // Check if requesting a specific semester
            const {searchParams} = new URL(request.url);
            const semesterId = searchParams.get('id');

            // Get user ID
            const client = await clientPromise;
            const db = client.db();
            const user = await db.collection('users').findOne({email: session.user.email});

            if (!user) {
                return NextResponse.json(
                    {error: "Utilisateur non trouvé"},
                    {status: 404}
                );
            }

            // If specific semester requested
            if (semesterId) {
                const semester = await getSemesterById(semesterId);

                if (!semester) {
                    return NextResponse.json(
                        {error: "Semestre non trouvé"},
                        {status: 404}
                    );
                }

                // Verify user owns this semester
                if (semester.userId !== user._id.toString()) {
                    return NextResponse.json(
                        {error: "Non autorisé"},
                        {status: 403}
                    );
                }

                return NextResponse.json({
                    success: true,
                    semester
                });
            }

            // Get all user semesters
            const semesters = await getUserSemesters(user._id.toString());

            return NextResponse.json({
                success: true,
                semesters
            });
        } catch (error) {
            console.error("Error getting semesters:", error);
            if (error instanceof Error) noticeError(error, {route: 'grades/semesters/GET'});
            return NextResponse.json(
                {error: "Erreur serveur"},
                {status: 500}
            );
        }
    }, {email: undefined});
}

/**
 * PUT - Update grades for a semester
 */
export async function PUT(request: Request) {
    return instrumentApiRoute('grades/semesters/PUT', async () => {
        try {
            const {session, errorResponse} = await requireAuth();
            if (errorResponse) return errorResponse;

            const {semesterId, ues, branch} = await request.json();

            if (!semesterId || (!ues && branch === undefined)) {
                return NextResponse.json(
                    {error: "Paramètres manquants"},
                    {status: 400}
                );
            }

            // Get user ID
            const client = await clientPromise;
            const db = client.db();
            const user = await db.collection('users').findOne({email: session.user.email});

            if (!user) {
                return NextResponse.json(
                    {error: "Utilisateur non trouvé"},
                    {status: 404}
                );
            }

            // Verify user owns this semester
            const existingSemester = await getSemesterById(semesterId);
            if (!existingSemester) {
                return NextResponse.json(
                    {error: "Semestre non trouvé"},
                    {status: 404}
                );
            }

            if (existingSemester.userId !== user._id.toString()) {
                return NextResponse.json(
                    {error: "Non autorisé"},
                    {status: 403}
                );
            }

            // Check if semester or its academic year is locked
            if (isSemesterLocked(existingSemester)) {
                return NextResponse.json(
                    {error: `Cette période (${existingSemester.academicYear}) est clôturée et verrouillée`},
                    {status: 403}
                );
            }

            if (ues !== undefined) {
                if (!Array.isArray(ues)) {
                    return NextResponse.json(
                        {error: "Format des UEs invalide"},
                        {status: 400}
                    );
                }

                // Update grades (server merges only grade values onto canonical template/semester structure)
                const updatedSemester = await updateSemesterGrades(semesterId, ues as UE[]);

                if (!updatedSemester) {
                    return NextResponse.json(
                        {error: "Semestre non trouvé"},
                        {status: 404}
                    );
                }

                after(async () => {
                    await Promise.allSettled([
                        updateSemesterGlobalStats(existingSemester, existingSemester.filiere, false),
                        updateSemesterGlobalStats(existingSemester, existingSemester.cursus, true),
                    ]);
                });

                return NextResponse.json({
                    success: true,
                    semester: updatedSemester
                });
            } else if (branch !== undefined) {
                if (typeof branch !== "string") {
                    return NextResponse.json(
                        {error: "Branche invalide"},
                        {status: 400}
                    );
                }

                const updatedSemester = await updateSemesterBranch(semesterId, branch);

                return NextResponse.json({
                    success: true,
                    semester: updatedSemester
                });
            }

            return NextResponse.json(
                {error: "Paramètres manquants"},
                {status: 400}
            );


        } catch (error) {
            console.error("Error updating grades:", error);
            if (error instanceof Error) noticeError(error, {route: 'grades/semesters/PUT'});
            return NextResponse.json(
                {error: "Erreur serveur"},
                {status: 500}
            );
        }
    }, {email: undefined});
}

// Function to update global stats for a semester (e.g., after grades are updated)
export async function updateSemesterGlobalStats(semester: UserSemester, name: string, isCursus: boolean) {
    return startBackgroundTransaction(
        `UpdateGlobalStats/${name}`,
        'stats',
        async () => {
            try {
                const fetchOpts: FetchStatisticsOPTS = {
                    name: name,
                    isCursus: isCursus,
                    semester: semester.semester,
                    academicYear: semester.academicYear
                }

                addCustomAttributes({
                    statsName: name,
                    semester: semester.semester,
                    academicYear: semester.academicYear,
                    isCursus: isCursus,
                });

                const newRankings = await ConstructGlobalStatisticsDocument(fetchOpts);
                if (!newRankings) {
                    console.error("Failed to construct global statistics document for", name, "semester:", semester._id);
                    noticeError(new Error("Failed to construct global statistics document"), {
                        statsName: name,
                        semester: semester.semester,
                        academicYear: semester.academicYear,
                        isCursus: isCursus,
                    });
                    return;
                }

                await UpdateLastGlobalStatistics(fetchOpts, newRankings);
                return;
            } catch (error) {
                console.error("Error updating global statistics for", name, "semester:", semester._id, error);
                if (error instanceof Error) {
                    noticeError(error, {
                        operation: 'updateSemesterGlobalStats',
                        statsName: name,
                        semester: semester.semester,
                        academicYear: semester.academicYear,
                        isCursus: isCursus,
                    });
                }
                throw error;
            }
        }
    );
}
