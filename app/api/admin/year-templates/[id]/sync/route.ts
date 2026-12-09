import {after, NextResponse} from "next/server";
import {getYearTemplateById} from "@lib/grades/yearTemplateService";
import {syncUserSemestersWithYearTemplate} from "@lib/grades/semesterService";
import {requireAdmin} from "@lib/api/request_check";
import {instrumentApiRoute, noticeError, recordCustomEvent} from "@lib/newrelic";
import {updateSemesterGlobalStats} from "@api/grades/semesters/route";
import {UserSemester} from "@lib/grades/types";

interface RouteParams {
    params: Promise<{ id: string }>;
}

/**
 * POST - Sync all users who use this template
 */
export async function POST(request: Request, {params}: RouteParams) {
    return instrumentApiRoute('admin/year-templates/[id]/sync/POST', async () => {
        try {
            const {errorResponse} = await requireAdmin();
            if (errorResponse) return errorResponse;

            const {id} = await params;

            // Verify template exists
            const template = await getYearTemplateById(id);
            if (!template) {
                return NextResponse.json(
                    {error: "Template non trouvé"},
                    {status: 404}
                );
            }

            // Sync all users with this template
            const updatedCount = await syncUserSemestersWithYearTemplate(id);

            after(async () => {
                for (let i = 0; i < template.semesters.length; i++) {
                    const semester = template.semesters[i];
                    const existingSemester: UserSemester = {
                        semester: semester.semester,
                        academicYear: template.academicYear,
                        ues: [],
                        filiere: template.filiere,
                        groupe: "",
                        branch: "",
                        _id: "",
                        average: 0,
                        cursus: template.cursus,
                        templateId: template._id,
                        templateVersion: template.version,
                        name: template.name,
                        code: template.code,
                        createdAt: template.createdAt,
                        userId: "",
                        locked: false,
                        updatedAt: template.updatedAt,
                        ectsObtained: 0,
                        totalECTS: 0,
                        userEmail: ""
                    };
                    await Promise.allSettled([
                        updateSemesterGlobalStats(existingSemester, existingSemester.filiere, false),
                        updateSemesterGlobalStats(existingSemester, existingSemester.cursus, true),
                    ]);
                }
            });

            // Record sync operation
            recordCustomEvent('TemplateSync', {
                templateId: id,
                updatedCount
            });

            return NextResponse.json({
                success: true,
                updatedCount,
                message: `${updatedCount} semestre(s) utilisateur mis à jour`
            });
        } catch (error) {
            console.error("Error syncing users:", error);
            if (error instanceof Error) noticeError(error, {route: 'admin/year-templates/[id]/sync/POST'});
            return NextResponse.json(
                {error: "Erreur serveur"},
                {status: 500}
            );
        }
    });
}
