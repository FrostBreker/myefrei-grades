import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";
import { authOptions } from "@api/auth/[...nextauth]/route";
import clientPromise from "@lib/mongodb";
import {
    AcademicProfileDB,
    AcademicYearTemplate,
    Branch,
    SemesterData,
} from "@lib/grades/types";
import {
    getCurrentAcademicYear,
    isAcademicYearLocked,
    isTemplateSemesterLocked,
} from "@lib/grades/utils";
import {
    DelegateRole,
    DelegateRoleDB,
    GroupScope,
    PromoScope,
} from "./types";

const ROLES_COLLECTION = "delegateRoles";

export interface GovernanceContext {
    userId: string;
    userEmail: string;
    userName: string;
    isAdmin: boolean;
    roles: DelegateRole[];
    hasAnyGovernanceRole: boolean;
    isPromoLeadAny: boolean;
    promoScopes: PromoScope[];
    groupScopes: GroupScope[];
    personalPromoScope: PromoScope | null;
}

export function serializeDelegateRole(
    doc: DelegateRoleDB,
    extra?: { userName?: string; studentNumber?: string }
): DelegateRole {
    return {
        _id: doc._id.toString(),
        userId: doc.userId.toString(),
        userEmail: doc.userEmail,
        userName: extra?.userName ?? doc.userName,
        studentNumber: extra?.studentNumber,
        role: doc.role,
        scope: doc.scope,
        assignedBy: doc.assignedBy.toString(),
        assignedByEmail: doc.assignedByEmail,
        hasPromoLeadDelegation: Boolean(doc.hasPromoLeadDelegation),
        delegatedByRoleId: doc.delegatedByRoleId?.toString(),
        delegatedAt: doc.delegatedAt?.toISOString(),
        active: doc.active,
        createdAt: doc.createdAt.toISOString(),
        revokedAt: doc.revokedAt?.toISOString(),
        revokedBy: doc.revokedBy?.toString(),
    };
}

export function matchesPromoScope(a: PromoScope, b: PromoScope): boolean {
    return (
        a.academicYear === b.academicYear &&
        a.cursus === b.cursus &&
        a.filiere === b.filiere
    );
}

export function matchesGroupScope(a: GroupScope, b: GroupScope): boolean {
    return matchesPromoScope(a, b) && a.groupe === b.groupe;
}

/**
 * Promo scopes shown to an admin inside the Delegate Hub (/delegates),
 * scoped to their own active promo (like a regular delegate) rather than all promos globally.
 */
export function getDelegateHubPromoScopes(ctx: GovernanceContext): PromoScope[] {
    if (!ctx.isAdmin) {
        return ctx.promoScopes;
    }

    const activeMap = new Map<string, PromoScope>();

    if (ctx.personalPromoScope) {
        const p = ctx.personalPromoScope;
        activeMap.set(`${p.academicYear}::${p.cursus}::${p.filiere}`, p);
    }

    for (const p of ctx.promoScopes) {
        if (!isAcademicYearLocked(p.academicYear)) {
            activeMap.set(`${p.academicYear}::${p.cursus}::${p.filiere}`, p);
        }
    }

    return Array.from(activeMap.values());
}

/**
 * Does a role grant Promo Lead powers?
 * - Every primary group delegate (`group_delegate`) is automatically a Promo Lead.
 * - A deputy (`group_deputy`) has Promo Lead powers when co-delegated (`hasPromoLeadDelegation === true`).
 */
export function roleGrantsPromoLead(role: Pick<DelegateRole, "role" | "hasPromoLeadDelegation" | "active">): boolean {
    if (!role.active) return false;
    if (role.role === "group_delegate") return true;
    return role.role === "group_deputy" && Boolean(role.hasPromoLeadDelegation);
}

export function isPromoLeadFor(ctx: GovernanceContext, scope: PromoScope): boolean {
    if (ctx.isAdmin) return true;
    return ctx.roles.some((r) => roleGrantsPromoLead(r) && matchesPromoScope(r.scope, scope));
}

export function isPrimaryDelegateForGroup(ctx: GovernanceContext, scope: GroupScope): boolean {
    if (ctx.isAdmin) return true;
    return ctx.roles.some(
        (r) => r.active && r.role === "group_delegate" && matchesGroupScope(r.scope, scope)
    );
}

export function canAccessGroupTemplate(ctx: GovernanceContext, scope: GroupScope): boolean {
    if (ctx.isAdmin) return true;
    // Promo leads can manage templates across their promo; deputies can manage their own group
    if (isPromoLeadFor(ctx, scope)) return true;
    return ctx.roles.some((r) => r.active && matchesGroupScope(r.scope, scope));
}

/**
 * Determines whether the actor can directly edit a specific semester of a template,
 * or must submit a `template_change` request to Admin instead.
 */
export function canDirectEditTemplateSemester(
    ctx: GovernanceContext,
    template: Pick<AcademicYearTemplate, "academicYear" | "cursus" | "filiere" | "groupe" | "semesters">,
    semesterNumber: number
): { allowed: boolean; mode: "direct" | "request" | "forbidden" } {
    if (ctx.isAdmin) {
        return { allowed: true, mode: "direct" };
    }

    const scope: GroupScope = {
        academicYear: template.academicYear,
        cursus: template.cursus,
        filiere: template.filiere,
        groupe: template.groupe,
    };

    if (!canAccessGroupTemplate(ctx, scope)) {
        return { allowed: false, mode: "forbidden" };
    }

    if (isTemplateSemesterLocked(template, semesterNumber)) {
        return { allowed: true, mode: "request" };
    }

    return { allowed: true, mode: "direct" };
}

export function canModeratePromo(ctx: GovernanceContext, scope: PromoScope): boolean {
    return isPromoLeadFor(ctx, scope);
}

export function canSubmitOfficialRanking(ctx: GovernanceContext, scope: PromoScope): boolean {
    return isPromoLeadFor(ctx, scope);
}

/**
 * Load full governance context for the currently authenticated user.
 */
export async function getGovernanceContext(): Promise<GovernanceContext | null> {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
        return null;
    }

    const client = await clientPromise;
    const db = client.db();

    const user = await db.collection("users").findOne(
        { email: session.user.email },
        {
            projection: {
                _id: 1,
                email: 1,
                name: 1,
                firstName: 1,
                lastName: 1,
                role: 1,
            },
        }
    );

    if (!user) return null;

    const userIdObj = user._id as ObjectId;
    const isAdmin = user.role === "admin";

    const [roleDocs, academicProfile] = await Promise.all([
        db
            .collection<DelegateRoleDB>(ROLES_COLLECTION)
            .find({ userId: userIdObj, active: true })
            .sort({ "scope.academicYear": -1, createdAt: -1 })
            .toArray(),
        db
            .collection<AcademicProfileDB>("academicProfiles")
            .findOne({ userId: userIdObj }, { projection: { paths: 1 } }),
    ]);

    let personalPromoScope: PromoScope | null = null;
    if (academicProfile?.paths && academicProfile.paths.length > 0) {
        const currentYear = getCurrentAcademicYear();
        const currentYearPaths = academicProfile.paths.filter(
            (p) => p.academicYear === currentYear
        );
        const preferred =
            currentYearPaths.find((p) => p.isActive) ??
            currentYearPaths[0] ??
            [...academicProfile.paths].sort((a, b) => {
                const cmp = b.academicYear.localeCompare(a.academicYear);
                if (cmp !== 0) return cmp;
                return Number(Boolean(b.isActive)) - Number(Boolean(a.isActive));
            })[0];

        if (preferred) {
            personalPromoScope = {
                academicYear: preferred.academicYear,
                cursus: preferred.cursus,
                filiere: preferred.filiere,
            };
        }
    }

    const roles = roleDocs.map((doc) => serializeDelegateRole(doc));

    const promoMap = new Map<string, PromoScope>();
    const groupMap = new Map<string, GroupScope>();

    for (const r of roles) {
        const gKey = `${r.scope.academicYear}::${r.scope.cursus}::${r.scope.filiere}::${r.scope.groupe}`;
        groupMap.set(gKey, r.scope);
        if (roleGrantsPromoLead(r)) {
            const pKey = `${r.scope.academicYear}::${r.scope.cursus}::${r.scope.filiere}`;
            promoMap.set(pKey, {
                academicYear: r.scope.academicYear,
                cursus: r.scope.cursus,
                filiere: r.scope.filiere,
            });
        }
    }

    const fullName =
        user.firstName && user.lastName
            ? `${user.firstName} ${user.lastName}`
            : user.name || user.email.split("@")[0];

    return {
        userId: userIdObj.toString(),
        userEmail: user.email,
        userName: fullName,
        isAdmin,
        roles,
        hasAnyGovernanceRole: isAdmin || roles.length > 0,
        isPromoLeadAny: isAdmin || promoMap.size > 0,
        promoScopes: Array.from(promoMap.values()),
        groupScopes: Array.from(groupMap.values()),
        personalPromoScope,
    };
}

/**
 * Compute a concise human-readable diff summary between an existing template semester
 * and a proposed semester (used in `template_change` requests).
 */
export function computeTemplateSemesterDiff(
    currentSemester: SemesterData | undefined,
    proposedSemester: SemesterData,
    currentBranches?: Branch[],
    proposedBranches?: Branch[]
): string[] {
    const diffs: string[] = [];

    if (currentBranches && proposedBranches) {
        const a = [...currentBranches].sort().join(", ");
        const b = [...proposedBranches].sort().join(", ");
        if (a !== b) {
            diffs.push(`Branches : [${a || "aucune"}] → [${b || "aucune"}]`);
        }
    }

    if (!currentSemester) {
        diffs.push(`Ajout du semestre S${proposedSemester.semester} (${proposedSemester.ues.length} UE)`);
        return diffs;
    }

    if (currentSemester.totalECTS !== proposedSemester.totalECTS) {
        diffs.push(`Total ECTS : ${currentSemester.totalECTS} → ${proposedSemester.totalECTS}`);
    }

    const oldUEById = new Map(currentSemester.ues.map((u) => [u.id, u]));
    const newUEById = new Map(proposedSemester.ues.map((u) => [u.id, u]));

    for (const [id, ue] of newUEById) {
        const prev = oldUEById.get(id);
        if (!prev) {
            diffs.push(`+ UE ajoutée : ${ue.code || ue.name} (${ue.ects} ECTS)`);
            continue;
        }
        if (prev.name !== ue.name || prev.code !== ue.code) {
            diffs.push(`UE modifiée : ${prev.code} (${prev.name}) → ${ue.code} (${ue.name})`);
        }
        if (prev.ects !== ue.ects || prev.coefficient !== ue.coefficient) {
            diffs.push(
                `UE ${ue.code || ue.name} : ECTS ${prev.ects}→${ue.ects}, coef ${prev.coefficient}→${ue.coefficient}`
            );
        }

        const oldModById = new Map(prev.modules.map((m) => [m.id, m]));
        const newModById = new Map(ue.modules.map((m) => [m.id, m]));

        for (const [mId, mod] of newModById) {
            const prevMod = oldModById.get(mId);
            if (!prevMod) {
                diffs.push(`+ Module ajouté (${ue.code}) : ${mod.code || mod.name} (coef ${mod.coefficient})`);
                continue;
            }
            if (prevMod.name !== mod.name || prevMod.code !== mod.code || prevMod.coefficient !== mod.coefficient) {
                diffs.push(
                    `Module ${mod.code || mod.name} : coef ${prevMod.coefficient}→${mod.coefficient}`
                );
            }

            const oldGradeById = new Map(prevMod.grades.map((g) => [g.id, g]));
            const newGradeById = new Map(mod.grades.map((g) => [g.id, g]));

            for (const [gId, grade] of newGradeById) {
                const prevGrade = oldGradeById.get(gId);
                if (!prevGrade) {
                    diffs.push(
                        `+ Éval ajoutée (${mod.code || mod.name}) : ${grade.name} [${grade.type}] coef ${grade.coefficient}`
                    );
                } else if (
                    prevGrade.name !== grade.name ||
                    prevGrade.type !== grade.type ||
                    prevGrade.coefficient !== grade.coefficient ||
                    prevGrade.maxGrade !== grade.maxGrade
                ) {
                    diffs.push(
                        `Éval ${grade.name} (${mod.code || mod.name}) : coef ${prevGrade.coefficient}→${grade.coefficient}, /${prevGrade.maxGrade}→/${grade.maxGrade}`
                    );
                }
            }
            for (const [gId, prevGrade] of oldGradeById) {
                if (!newGradeById.has(gId)) {
                    diffs.push(`- Éval supprimée (${mod.code || mod.name}) : ${prevGrade.name}`);
                }
            }
        }

        for (const [mId, prevMod] of oldModById) {
            if (!newModById.has(mId)) {
                diffs.push(`- Module supprimé (${ue.code}) : ${prevMod.code || prevMod.name}`);
            }
        }
    }

    for (const [id, prevUE] of oldUEById) {
        if (!newUEById.has(id)) {
            diffs.push(`- UE supprimée : ${prevUE.code || prevUE.name}`);
        }
    }

    if (diffs.length === 0) {
        diffs.push("Mise à jour mineure du semestre");
    }

    return diffs.slice(0, 30);
}
