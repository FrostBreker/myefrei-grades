import {NextResponse} from "next/server";
import clientPromise from "@lib/mongodb";
import {
    getAcademicProfile,
    addAcademicPath,
    setActivePath,
    removeAcademicPath,
    updatePathBranch,
    replaceAcademicPath
} from "@lib/grades/profileService";
import {AcademicPath, Branch, Cursus, Filiere, Groupe} from "@lib/grades/types";
import {getCurrentAcademicYear, isAcademicYearLocked} from "@lib/grades/utils";
import {requestAuthCheck} from "@lib/api/request_check";
import {academicPathInputSchema, academicPathTemplateExists, parseJsonBody, unknownPathResponse} from "@lib/api/validation";
import {instrumentApiRoute, noticeError} from "@lib/newrelic";

/**
 * GET - Get user's academic profile with all paths
 */
export async function GET() {
    return instrumentApiRoute('grades/paths/GET', async () => {
        try {
            const session = await requestAuthCheck();
            if (!session || !session.user?.email) {
                return NextResponse.json({error: "Non autorisé"}, {status: 401});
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

            const profile = await getAcademicProfile(user._id.toString());

            if (!profile) {
                return NextResponse.json({
                    success: true,
                    profile: null
                });
            }

            return NextResponse.json({
                success: true,
                profile
            });
        } catch (error) {
            console.error("Error getting academic profile:", error);
            if (error instanceof Error) noticeError(error, {route: 'grades/paths/GET'});
            return NextResponse.json(
                {error: "Erreur serveur"},
                {status: 500}
            );
        }
    });
}

/**
 * POST - Add a new academic path
 */
export async function POST(request: Request) {
    return instrumentApiRoute('grades/paths/POST', async () => {
        try {
            const session = await requestAuthCheck();
            if (!session || !session.user?.email) {
                return NextResponse.json({error: "Non autorisé"}, {status: 401});
            }

            const parsed = await parseJsonBody(request, academicPathInputSchema);
            if (parsed.errorResponse) return parsed.errorResponse;
            const {cursus, filiere, groupe, branch, academicYear, setAsActive} = parsed.data;

            if (!(await academicPathTemplateExists({
                cursus,
                filiere,
                groupe,
                academicYear: academicYear || getCurrentAcademicYear(),
            }))) {
                return unknownPathResponse();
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

            const targetAcademicYear = academicYear || getCurrentAcademicYear();
            const isPastYear = isAcademicYearLocked(targetAcademicYear);

            const existingProfile = await getAcademicProfile(user._id.toString());
            if (existingProfile?.paths.some(p => p.academicYear === targetAcademicYear)) {
                return NextResponse.json(
                    {error: `Vous avez déjà un parcours pour l'année ${targetAcademicYear}. Utilisez « Changer mon parcours » pour en changer.`},
                    {status: 409}
                );
            }

            // Never override the student's current active path when adding a past academic year
            const effectiveSetAsActive =
                isPastYear && (existingProfile?.paths.length ?? 0) > 0
                    ? false
                    : Boolean(setAsActive);

            const profile = await addAcademicPath(
                user._id.toString(),
                cursus as Cursus,
                filiere as Filiere,
                groupe as Groupe,
                (branch || "") as Branch,
                targetAcademicYear,
                effectiveSetAsActive,
                session.user.email
            );

            return NextResponse.json({
                success: true,
                profile
            });
        } catch (error) {
            console.error("Error adding academic path:", error);
            if (error instanceof Error) noticeError(error, {route: 'grades/paths/POST'});
            return NextResponse.json(
                {error: "Erreur serveur"},
                {status: 500}
            );
        }
    });
}

/**
 * PUT - Set active path
 */
export async function PUT(request: Request) {
    return instrumentApiRoute('grades/paths/PUT', async () => {
        try {
            const session = await requestAuthCheck();
            if (!session || !session.user?.email) {
                return NextResponse.json({error: "Non autorisé"}, {status: 401});
            }

            const {pathId} = await request.json();

            if (!pathId) {
                return NextResponse.json(
                    {error: "Path ID requis"},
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

            const profile = await setActivePath(user._id.toString(), pathId);

            return NextResponse.json({
                success: true,
                profile
            });
        } catch (error) {
            console.error("Error setting active path:", error);
            if (error instanceof Error) noticeError(error, {route: 'grades/paths/PUT'});
            return NextResponse.json(
                {error: "Erreur serveur"},
                {status: 500}
            );
        }
    });
}

/**
 * PATCH - Atomically update a path:
 *  - action: "change_branch" -> update only the Classe (branch) with zero grade loss
 *  - action: "replace_path"  -> atomically switch path/cohort with optional grade preservation
 *    (works for both open years and correcting mistaken past-year paths)
 */
export async function PATCH(request: Request) {
    return instrumentApiRoute('grades/paths/PATCH', async () => {
        try {
            const session = await requestAuthCheck();
            if (!session || !session.user?.email) {
                return NextResponse.json({error: "Non autorisé"}, {status: 401});
            }

            const body = await request.json();
            const {action, pathId} = body;

            if (!pathId || !action) {
                return NextResponse.json(
                    {error: "Paramètres manquants (action et pathId requis)"},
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

            if (action === "change_branch") {
                const {branch} = body;
                if (typeof branch !== "string" || !branch.trim()) {
                    return NextResponse.json(
                        {error: "Classe requise"},
                        {status: 400}
                    );
                }

                const profile = await updatePathBranch(
                    user._id.toString(),
                    pathId,
                    branch.trim() as Branch
                );

                if (!profile) {
                    return NextResponse.json(
                        {error: "Parcours non trouvé"},
                        {status: 404}
                    );
                }

                return NextResponse.json({
                    success: true,
                    profile
                });
            }

            if (action === "replace_path") {
                const {
                    cursus,
                    filiere,
                    groupe,
                    branch,
                    academicYear,
                    preserveCommonGrades = true
                } = body;

                if (!cursus || !filiere || !groupe || !academicYear) {
                    return NextResponse.json(
                        {error: "Cursus, promo/niveau, cohorte et année académique requis"},
                        {status: 400}
                    );
                }

                try {
                    const result = await replaceAcademicPath(
                        user._id.toString(),
                        session.user.email,
                        pathId,
                        cursus as Cursus,
                        filiere as Filiere,
                        groupe as Groupe,
                        (branch || "") as Branch,
                        academicYear as string,
                        preserveCommonGrades !== false
                    );

                    if (!result) {
                        return NextResponse.json(
                            {error: "Parcours non trouvé"},
                            {status: 404}
                        );
                    }

                    return NextResponse.json({
                        success: true,
                        profile: result.profile,
                        preservedGradesCount: result.preservedGradesCount
                    });
                } catch (err) {
                    if (err instanceof Error && err.message === "CONFLICT_YEAR") {
                        return NextResponse.json(
                            {error: `Vous avez déjà un autre parcours pour l'année ${academicYear}`},
                            {status: 409}
                        );
                    }
                    throw err;
                }
            }

            return NextResponse.json(
                {error: "Action non reconnue"},
                {status: 400}
            );
        } catch (error) {
            console.error("Error patching academic path:", error);
            if (error instanceof Error) noticeError(error, {route: 'grades/paths/PATCH'});
            return NextResponse.json(
                {error: "Erreur serveur"},
                {status: 500}
            );
        }
    });
}

/**
 * DELETE - Remove an academic path (allowed for both open and mistaken past-year paths,
 * as long as the user keeps at least 1 path).
 */
export async function DELETE(request: Request) {
    return instrumentApiRoute('grades/paths/DELETE', async () => {
        try {
            const session = await requestAuthCheck();
            if (!session || !session.user?.email) {
                return NextResponse.json({error: "Non autorisé"}, {status: 401});
            }

            const {searchParams} = new URL(request.url);
            const pathId = searchParams.get('pathId');

            if (!pathId) {
                return NextResponse.json(
                    {error: "Path ID requis"},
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

            const academicProfile = await db.collection('academicProfiles').findOne({
                userId: user._id,
            });

            if (!academicProfile) {
                return NextResponse.json(
                    {error: "Profil académique non trouvé"},
                    {status: 404}
                );
            }

            const paths = (academicProfile.paths || []) as AcademicPath[];
            const path = paths.find((p: AcademicPath) => p.id === pathId);
            if (!path) {
                return NextResponse.json(
                    {error: "Parcours non trouvé"},
                    {status: 404}
                );
            }

            // Ensure the user keeps at least 1 path (use PATCH replace_path to replace the only path)
            if (paths.length <= 1) {
                return NextResponse.json(
                    {error: "Impossible de supprimer votre unique parcours. Utilisez « Changer mon parcours » pour le modifier."},
                    {status: 400}
                );
            }

            const deleted = await removeAcademicPath(user._id.toString(), pathId);

            if (!deleted) {
                return NextResponse.json(
                    {error: "Parcours non trouvé"},
                    {status: 404}
                );
            }

            // Remove associated semesters
            await db.collection('userSemesters').deleteMany({
                userId: user._id,
                cursus: path.cursus,
                filiere: path.filiere,
                groupe: path.groupe,
                academicYear: path.academicYear
            });

            return NextResponse.json({
                success: true,
                message: "Parcours supprimé"
            });
        } catch (error) {
            console.error("Error removing academic path:", error);
            if (error instanceof Error) noticeError(error, {route: 'grades/paths/DELETE'});
            return NextResponse.json(
                {error: "Erreur serveur"},
                {status: 500}
            );
        }
    });
}
