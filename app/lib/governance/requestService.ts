import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import {
    AcademicYearTemplateDB,
    Cursus,
    Filiere,
    Groupe,
    SemesterData,
    UserSemester,
} from "@lib/grades/types";
import { createYearTemplate, getYearTemplateById, updateYearTemplate } from "@lib/grades/yearTemplateService";
import { syncUserSemestersWithYearTemplate } from "@lib/grades/semesterService";
import { upsertOfficialRankingCohort } from "@lib/grades/officialRankingService";
import { updateSemesterGlobalStats } from "@api/grades/semesters/route";
import {
    DelegateApplicationPayload,
    GovernanceRequest,
    GovernanceRequestDB,
    GovernanceRequestStatus,
    GovernanceRequestType,
    OfficialRankingSubmissionPayload,
    PathRequestPayload,
    PromoScope,
    TemplateChangePayload,
} from "./types";
import { GovernanceContext, isPromoLeadFor } from "./permissions";
import { assignDelegateRole } from "./roleService";
import { logGovernanceAction } from "./auditService";

const REQUESTS_COLLECTION = "governanceRequests";

export function serializeGovernanceRequest(doc: GovernanceRequestDB): GovernanceRequest {
    return {
        _id: doc._id.toString(),
        type: doc.type,
        status: doc.status,
        scope: doc.scope,
        requesterId: doc.requesterId.toString(),
        requesterEmail: doc.requesterEmail,
        requesterName: doc.requesterName,
        reason: doc.reason,
        templateChangePayload: doc.templateChangePayload,
        officialRankingPayload: doc.officialRankingPayload
            ? {
                  label: doc.officialRankingPayload.label,
                  source: doc.officialRankingPayload.source,
                  stats: doc.officialRankingPayload.stats,
                  entriesCount: doc.officialRankingPayload.entries.length,
              }
            : undefined,
        pathRequestPayload: doc.pathRequestPayload,
        delegateApplicationPayload: doc.delegateApplicationPayload,
        reviewedBy: doc.reviewedBy?.toString(),
        reviewedByEmail: doc.reviewedByEmail,
        reviewedAt: doc.reviewedAt?.toISOString(),
        reviewNote: doc.reviewNote,
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
    };
}

export async function createGovernanceRequest(params: {
    actor: GovernanceContext;
    type: GovernanceRequestType;
    scope: {
        academicYear: string;
        cursus: Cursus;
        filiere: Filiere;
        groupe?: Groupe;
    };
    reason?: string;
    templateChangePayload?: TemplateChangePayload;
    officialRankingPayload?: OfficialRankingSubmissionPayload;
    pathRequestPayload?: PathRequestPayload;
    delegateApplicationPayload?: DelegateApplicationPayload;
}): Promise<GovernanceRequest> {
    const client = await clientPromise;
    const db = client.db();
    const now = new Date();

    const doc: Omit<GovernanceRequestDB, "_id"> = {
        type: params.type,
        status: "pending",
        scope: params.scope,
        requesterId: new ObjectId(params.actor.userId),
        requesterEmail: params.actor.userEmail,
        requesterName: params.actor.userName,
        reason: params.reason?.trim() || undefined,
        templateChangePayload: params.templateChangePayload,
        officialRankingPayload: params.officialRankingPayload,
        pathRequestPayload: params.pathRequestPayload,
        delegateApplicationPayload: params.delegateApplicationPayload,
        createdAt: now,
        updatedAt: now,
    };

    const result = await db
        .collection<Omit<GovernanceRequestDB, "_id">>(REQUESTS_COLLECTION)
        .insertOne(doc);

    await logGovernanceAction({
        actorId: params.actor.userId,
        actorEmail: params.actor.userEmail,
        action: "request_created",
        scope: params.scope,
        targetId: result.insertedId.toString(),
        summary: `Requête (${params.type}) créée pour ${params.scope.filiere}${params.scope.groupe ? ` ${params.scope.groupe}` : ""} (${params.scope.academicYear})`,
    });

    return serializeGovernanceRequest({ ...doc, _id: result.insertedId });
}

export async function listGovernanceRequests(filters?: {
    status?: GovernanceRequestStatus | "all";
    type?: GovernanceRequestType | "all";
    requesterId?: string;
    promoScopes?: PromoScope[];
    limit?: number;
}): Promise<GovernanceRequest[]> {
    const client = await clientPromise;
    const db = client.db();

    const query: Record<string, unknown> = {};
    if (filters?.status && filters.status !== "all") query.status = filters.status;
    if (filters?.type && filters.type !== "all") query.type = filters.type;
    if (filters?.requesterId) query.requesterId = new ObjectId(filters.requesterId);
    if (filters?.promoScopes && filters.promoScopes.length > 0) {
        query.$or = filters.promoScopes.map((p) => ({
            "scope.academicYear": p.academicYear,
            "scope.cursus": p.cursus,
            "scope.filiere": p.filiere,
        }));
    }

    const docs = await db
        .collection<GovernanceRequestDB>(REQUESTS_COLLECTION)
        .find(query)
        .sort({ createdAt: -1 })
        .limit(filters?.limit ?? 100)
        .toArray();

    return docs.map(serializeGovernanceRequest);
}

export async function getPendingRequestsCounts(): Promise<{
    total: number;
    template_change: number;
    official_ranking_submission: number;
    path_request: number;
    delegate_application: number;
}> {
    const client = await clientPromise;
    const db = client.db();

    const agg = await db
        .collection<GovernanceRequestDB>(REQUESTS_COLLECTION)
        .aggregate<{ _id: GovernanceRequestType; count: number }>([
            { $match: { status: "pending" } },
            { $group: { _id: "$type", count: { $sum: 1 } } },
        ])
        .toArray();

    const counts = {
        total: 0,
        template_change: 0,
        official_ranking_submission: 0,
        path_request: 0,
        delegate_application: 0,
    };

    for (const row of agg) {
        if (row._id in counts) {
            counts[row._id] = row.count;
        }
        counts.total += row.count;
    }

    return counts;
}

/**
 * Withdraw (delete) a user's own pending governance request.
 */
export async function withdrawGovernanceRequest(params: {
    actor: GovernanceContext;
    requestId: string;
}): Promise<void> {
    const { actor, requestId } = params;
    if (!ObjectId.isValid(requestId)) {
        throw new Error("Identifiant de requête invalide");
    }

    const client = await clientPromise;
    const db = client.db();

    const reqDoc = await db
        .collection<GovernanceRequestDB>(REQUESTS_COLLECTION)
        .findOne({ _id: new ObjectId(requestId) });

    if (!reqDoc) {
        throw new Error("Requête introuvable");
    }

    if (reqDoc.requesterId.toString() !== actor.userId && !actor.isAdmin) {
        throw new Error("Vous ne pouvez annuler que vos propres requêtes");
    }

    if (reqDoc.status !== "pending") {
        throw new Error("Seules les requêtes en attente peuvent être annulées");
    }

    await db.collection<GovernanceRequestDB>(REQUESTS_COLLECTION).deleteOne({ _id: reqDoc._id });

    await logGovernanceAction({
        actorId: actor.userId,
        actorEmail: actor.userEmail,
        action: "request_withdrawn",
        scope: reqDoc.scope,
        targetId: requestId,
        summary: `Requête (${reqDoc.type}) annulée par ${actor.userEmail}`,
    });
}

/**
 * Review of a governance request (approve or reject).
 * - Admin can review any request.
 * - Promo Leads can review `delegate_application` requests for their own promo.
 * Approving executes the corresponding domain action automatically.
 */
export async function reviewGovernanceRequest(params: {
    admin: GovernanceContext;
    requestId: string;
    decision: "approved" | "rejected";
    reviewNote?: string;
    syncUsersOnTemplateChange?: boolean;
}): Promise<{ request: GovernanceRequest; detail?: string }> {
    const { admin, requestId, decision, reviewNote, syncUsersOnTemplateChange } = params;

    if (!ObjectId.isValid(requestId)) {
        throw new Error("Identifiant de requête invalide");
    }

    const client = await clientPromise;
    const db = client.db();

    const reqDoc = await db
        .collection<GovernanceRequestDB>(REQUESTS_COLLECTION)
        .findOne({ _id: new ObjectId(requestId) });

    if (!reqDoc) {
        throw new Error("Requête introuvable");
    }

    const canReviewAsPromoLead =
        reqDoc.type === "delegate_application" &&
        isPromoLeadFor(admin, {
            academicYear: reqDoc.scope.academicYear,
            cursus: reqDoc.scope.cursus,
            filiere: reqDoc.scope.filiere,
        });

    if (!admin.isAdmin && !canReviewAsPromoLead) {
        throw new Error("Permissions insuffisantes pour valider ou refuser cette requête");
    }

    if (reqDoc.status !== "pending") {
        throw new Error("Cette requête a déjà été traitée");
    }

    let detail: string | undefined;

    if (decision === "approved") {
        if (reqDoc.type === "template_change" && reqDoc.templateChangePayload) {
            const payload = reqDoc.templateChangePayload;
            const existingTemplate = await getYearTemplateById(payload.templateId);
            if (!existingTemplate) {
                throw new Error("Template cible introuvable");
            }

            const updatedSemesters: SemesterData[] = existingTemplate.semesters.map((s) =>
                s.semester === payload.semester
                    ? {
                          ...payload.proposedSemester,
                          // Preserve current lock metadata on the semester
                          locked: s.locked,
                          lockedAt: s.lockedAt,
                          lockedBy: s.lockedBy,
                      }
                    : s
            );

            const templateToSave: AcademicYearTemplateDB = {
                ...existingTemplate,
                _id: new ObjectId(existingTemplate._id),
                branches: payload.proposedBranches ?? existingTemplate.branches,
                semesters: updatedSemesters,
                createdAt: new Date(existingTemplate.createdAt),
                updatedAt: new Date(),
            };

            const updatedTemplate = await updateYearTemplate(existingTemplate._id, templateToSave);
            if (!updatedTemplate) {
                throw new Error("Échec de la mise à jour du template");
            }

            if (syncUsersOnTemplateChange !== false) {
                const syncedCount = await syncUserSemestersWithYearTemplate(existingTemplate._id);
                // Trigger background stats refresh
                const fakeSem: UserSemester = {
                    semester: payload.semester,
                    academicYear: updatedTemplate.academicYear,
                    ues: [],
                    filiere: updatedTemplate.filiere,
                    groupe: "",
                    branch: "",
                    _id: "",
                    average: 0,
                    cursus: updatedTemplate.cursus,
                    templateId: updatedTemplate._id,
                    templateVersion: updatedTemplate.version,
                    name: updatedTemplate.name,
                    code: updatedTemplate.code,
                    createdAt: updatedTemplate.createdAt,
                    userId: "",
                    locked: false,
                    updatedAt: updatedTemplate.updatedAt,
                    ectsObtained: 0,
                    totalECTS: 0,
                    userEmail: "",
                };
                void updateSemesterGlobalStats(fakeSem, fakeSem.filiere, false);
                void updateSemesterGlobalStats(fakeSem, fakeSem.cursus, true);
                detail = `Template mis à jour (v${updatedTemplate.version}) et ${syncedCount} semestre(s) synchronisé(s).`;
            } else {
                detail = `Template mis à jour (v${updatedTemplate.version}).`;
            }
        } else if (reqDoc.type === "official_ranking_submission" && reqDoc.officialRankingPayload) {
            const payload = reqDoc.officialRankingPayload;
            await upsertOfficialRankingCohort({
                cursus: reqDoc.scope.cursus,
                filiere: reqDoc.scope.filiere,
                academicYear: reqDoc.scope.academicYear,
                label: payload.label,
                source: payload.source,
                entries: payload.entries,
            });
            detail = `Classement officiel publié (${payload.entries.length} étudiants).`;
        } else if (reqDoc.type === "path_request") {
            const { cursus, filiere, groupe, academicYear } = reqDoc.scope;
            if (!groupe) {
                throw new Error("Le groupe est requis pour créer le parcours");
            }
            const branches = reqDoc.pathRequestPayload?.branches?.length
                ? reqDoc.pathRequestPayload.branches
                : ["A"];

            const defaultSemesters: SemesterData[] = [
                { semester: 1, name: "Semestre 1", ues: [], totalECTS: 30, locked: false },
                { semester: 2, name: "Semestre 2", ues: [], totalECTS: 30, locked: false },
            ];

            await createYearTemplate(cursus, filiere, groupe, branches, academicYear, defaultSemesters);

            let roleMsg = "";
            if (reqDoc.pathRequestPayload?.volunteerAsDelegate) {
                await assignDelegateRole({
                    actor: admin,
                    targetUserId: reqDoc.requesterId.toString(),
                    role: "group_delegate",
                    scope: { academicYear, cursus, filiere, groupe },
                });
                roleMsg = ` et ${reqDoc.requesterName} a été nommé Délégué titulaire (Chef de promo).`;
            }
            detail = `Parcours ${filiere} ${groupe} (${academicYear}) créé${roleMsg}`;
        } else if (reqDoc.type === "delegate_application") {
            const { cursus, filiere, groupe, academicYear } = reqDoc.scope;
            if (!groupe) {
                throw new Error("Le groupe est requis pour nommer le délégué");
            }
            const targetRole = reqDoc.delegateApplicationPayload?.role || "group_delegate";
            await assignDelegateRole({
                actor: admin,
                targetUserId: reqDoc.requesterId.toString(),
                role: targetRole,
                scope: { academicYear, cursus, filiere, groupe },
            });
            detail = `${reqDoc.requesterName} a été nommé ${targetRole === "group_delegate" ? "Délégué titulaire" : "Délégué suppléant"} sur ${filiere} ${groupe}.`;
        }
    }

    const now = new Date();
    await db.collection<GovernanceRequestDB>(REQUESTS_COLLECTION).updateOne(
        { _id: reqDoc._id },
        {
            $set: {
                status: decision,
                reviewedBy: new ObjectId(admin.userId),
                reviewedByEmail: admin.userEmail,
                reviewedAt: now,
                reviewNote: reviewNote?.trim() || undefined,
                updatedAt: now,
            },
        }
    );

    await logGovernanceAction({
        actorId: admin.userId,
        actorEmail: admin.userEmail,
        action: decision === "approved" ? "request_approved" : "request_rejected",
        scope: reqDoc.scope,
        targetId: requestId,
        summary: `Requête (${reqDoc.type}) ${decision === "approved" ? "approuvée" : "refusée"} pour ${reqDoc.scope.filiere}${reqDoc.scope.groupe ? ` ${reqDoc.scope.groupe}` : ""} (${reqDoc.scope.academicYear})`,
        metadata: { reviewNote, detail },
    });

    const updated = await db
        .collection<GovernanceRequestDB>(REQUESTS_COLLECTION)
        .findOne({ _id: reqDoc._id });

    return {
        request: serializeGovernanceRequest(updated!),
        detail,
    };
}
