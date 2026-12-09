import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
    canAccessGroupTemplate,
    canDirectEditTemplateSemester,
    computeTemplateSemesterDiff,
    getDelegateHubPromoScopes,
    getGovernanceContext,
    matchesPromoScope,
} from "@lib/governance/permissions";
import { createGovernanceRequest } from "@lib/governance/requestService";
import { logGovernanceAction } from "@lib/governance/auditService";
import {
    getAllYearTemplates,
    getYearTemplateById,
    updateYearTemplate,
} from "@lib/grades/yearTemplateService";
import { syncUserSemestersWithYearTemplate } from "@lib/grades/semesterService";
import { updateSemesterGlobalStats } from "@api/grades/semesters/route";
import { isTemplateSemesterLocked } from "@lib/grades/utils";
import {
    AcademicYearTemplateDB,
    Branch,
    SemesterData,
    UserSemester,
} from "@lib/grades/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/templates/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const mode = searchParams.get("mode") || "editable";
            const includeAllForAdmin = ctx.isAdmin && searchParams.get("scope") === "all";
            const adminHubScopes = ctx.isAdmin ? getDelegateHubPromoScopes(ctx) : [];

            const allTemplates = await getAllYearTemplates();

            // Read-only clone sources: delegates may inspect other cohorts' or previous years' templates
            // strictly in read-only mode to import UEs/modules into their own assigned group.
            if (mode === "clone_sources") {
                const sources = allTemplates.map((t) => ({
                    _id: t._id,
                    code: t.code,
                    name: t.name,
                    academicYear: t.academicYear,
                    cursus: t.cursus,
                    filiere: t.filiere,
                    groupe: t.groupe,
                    version: t.version,
                    branches: t.branches,
                    semesters: t.semesters,
                    readOnly: true,
                }));
                return NextResponse.json({ success: true, templates: sources });
            }

            const accessible = allTemplates
                .filter((t) => {
                    const scope = {
                        academicYear: t.academicYear,
                        cursus: t.cursus,
                        filiere: t.filiere,
                        groupe: t.groupe,
                    };
                    if (ctx.isAdmin && !includeAllForAdmin) {
                        return adminHubScopes.some((p) => matchesPromoScope(p, scope));
                    }
                    return canAccessGroupTemplate(ctx, scope);
                })
                .map((t) => ({
                    ...t,
                    semesterLockStatus: {
                        1: isTemplateSemesterLocked(t, 1),
                        2: isTemplateSemesterLocked(t, 2),
                    },
                }));

            return NextResponse.json({ success: true, templates: accessible });
        } catch (error) {
            console.error("Error in governance/templates GET:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/templates/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function PUT(request: NextRequest) {
    return instrumentApiRoute("governance/templates/PUT", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const body = await request.json();
            const { templateId, semester, proposedSemester, proposedBranches, reason, autoSync } = body as {
                templateId?: string;
                semester?: number;
                proposedSemester?: SemesterData;
                proposedBranches?: Branch[];
                reason?: string;
                autoSync?: boolean;
            };

            if (!templateId || (semester !== 1 && semester !== 2) || !proposedSemester) {
                return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
            }

            const existingTemplate = await getYearTemplateById(templateId);
            if (!existingTemplate) {
                return NextResponse.json({ error: "Template introuvable" }, { status: 404 });
            }

            const access = canDirectEditTemplateSemester(ctx, existingTemplate, semester);
            if (!access.allowed || access.mode === "forbidden") {
                return NextResponse.json(
                    { error: "Vous n'avez pas les droits pour modifier ce template" },
                    { status: 403 }
                );
            }

            const currentSem = existingTemplate.semesters.find((s) => s.semester === semester);
            const cleanProposedSemester: SemesterData = {
                ...proposedSemester,
                semester,
                // Preserve lock metadata (delegates cannot unlock semesters)
                locked: currentSem?.locked,
                lockedAt: currentSem?.lockedAt,
                lockedBy: currentSem?.lockedBy,
            };

            if (access.mode === "request") {
                const diffSummary = computeTemplateSemesterDiff(
                    currentSem,
                    cleanProposedSemester,
                    existingTemplate.branches,
                    proposedBranches
                );

                const req = await createGovernanceRequest({
                    actor: ctx,
                    type: "template_change",
                    scope: {
                        academicYear: existingTemplate.academicYear,
                        cursus: existingTemplate.cursus,
                        filiere: existingTemplate.filiere,
                        groupe: existingTemplate.groupe,
                    },
                    reason: reason || "Proposition de modification sur un semestre verrouillé",
                    templateChangePayload: {
                        templateId: existingTemplate._id,
                        templateCode: existingTemplate.code,
                        templateName: existingTemplate.name,
                        semester,
                        proposedSemester: cleanProposedSemester,
                        proposedBranches: proposedBranches ?? existingTemplate.branches,
                        diffSummary,
                    },
                });

                return NextResponse.json({
                    success: true,
                    mode: "request",
                    request: req,
                    message:
                        "Ce semestre est verrouillé : votre proposition a été transmise aux administrateurs pour validation.",
                });
            }

            // Direct edit allowed
            const updatedSemesters = existingTemplate.semesters.some((s) => s.semester === semester)
                ? existingTemplate.semesters.map((s) =>
                      s.semester === semester ? cleanProposedSemester : s
                  )
                : [...existingTemplate.semesters, cleanProposedSemester].sort(
                      (a, b) => a.semester - b.semester
                  );

            const templateToSave: AcademicYearTemplateDB = {
                ...existingTemplate,
                _id: new ObjectId(existingTemplate._id),
                branches: proposedBranches ?? existingTemplate.branches,
                semesters: updatedSemesters,
                createdAt: new Date(existingTemplate.createdAt),
                updatedAt: new Date(),
            };

            const updated = await updateYearTemplate(existingTemplate._id, templateToSave);
            if (!updated) {
                return NextResponse.json({ error: "Échec de la mise à jour" }, { status: 500 });
            }

            let syncedCount = 0;
            if (autoSync) {
                syncedCount = await syncUserSemestersWithYearTemplate(existingTemplate._id);
                const fakeSem: UserSemester = {
                    semester,
                    academicYear: updated.academicYear,
                    ues: [],
                    filiere: updated.filiere,
                    groupe: "",
                    branch: "",
                    _id: "",
                    average: 0,
                    cursus: updated.cursus,
                    templateId: updated._id,
                    templateVersion: updated.version,
                    name: updated.name,
                    code: updated.code,
                    createdAt: updated.createdAt,
                    userId: "",
                    locked: false,
                    updatedAt: updated.updatedAt,
                    ectsObtained: 0,
                    totalECTS: 0,
                    userEmail: "",
                };
                void updateSemesterGlobalStats(fakeSem, fakeSem.filiere, false);
                void updateSemesterGlobalStats(fakeSem, fakeSem.cursus, true);
            }

            await logGovernanceAction({
                actorId: ctx.userId,
                actorEmail: ctx.userEmail,
                action: "template_updated_direct",
                scope: {
                    academicYear: existingTemplate.academicYear,
                    cursus: existingTemplate.cursus,
                    filiere: existingTemplate.filiere,
                    groupe: existingTemplate.groupe,
                },
                targetId: existingTemplate._id,
                summary: `Template ${existingTemplate.name} (S${semester}) mis à jour directement (v${updated.version})${autoSync ? ` · ${syncedCount} semestre(s) synchronisé(s)` : ""}`,
                metadata: { semester, autoSync: Boolean(autoSync), syncedCount },
            });

            return NextResponse.json({
                success: true,
                mode: "direct",
                syncedCount,
                template: {
                    ...updated,
                    semesterLockStatus: {
                        1: isTemplateSemesterLocked(updated, 1),
                        2: isTemplateSemesterLocked(updated, 2),
                    },
                },
                message: autoSync
                    ? `Maquette enregistrée (v${updated.version}) et ${syncedCount} semestre(s) étudiant synchronisé(s)`
                    : `Template mis à jour (v${updated.version})`,
            });
        } catch (error) {
            console.error("Error in governance/templates PUT:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/templates/PUT" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function POST(request: NextRequest) {
    return instrumentApiRoute("governance/templates/POST", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const body = await request.json();
            const { action, templateId } = body as { action?: string; templateId?: string };

            if (action !== "sync" || !templateId) {
                return NextResponse.json({ error: "Action invalide" }, { status: 400 });
            }

            const template = await getYearTemplateById(templateId);
            if (!template) {
                return NextResponse.json({ error: "Template introuvable" }, { status: 404 });
            }

            if (
                !canAccessGroupTemplate(ctx, {
                    academicYear: template.academicYear,
                    cursus: template.cursus,
                    filiere: template.filiere,
                    groupe: template.groupe,
                })
            ) {
                return NextResponse.json({ error: "Accès refusé à ce template" }, { status: 403 });
            }

            const updatedCount = await syncUserSemestersWithYearTemplate(templateId);

            for (const sem of template.semesters) {
                const fakeSem: UserSemester = {
                    semester: sem.semester,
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
                    userEmail: "",
                };
                void updateSemesterGlobalStats(fakeSem, fakeSem.filiere, false);
                void updateSemesterGlobalStats(fakeSem, fakeSem.cursus, true);
            }

            return NextResponse.json({
                success: true,
                updatedCount,
                message: `${updatedCount} semestre(s) étudiant synchronisé(s)`,
            });
        } catch (error) {
            console.error("Error syncing template from governance:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/templates/POST" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
