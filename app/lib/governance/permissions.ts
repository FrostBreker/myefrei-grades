import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";
import { authOptions } from "@api/auth/[...nextauth]/route";
import clientPromise from "@lib/mongodb";
import {
    AcademicProfileDB,
    AcademicYearTemplate,
} from "@lib/grades/types";
import { computeTemplateSemesterDiff } from "./templateDiff";
export { computeTemplateSemesterDiff };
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

/**
 * STRICT Cohort Isolation:
 * Only Admins or delegates directly assigned to THAT exact group can edit/sync its template.
 * Promo leads of another cohort (e.g. P2-CLASSIQUE) MUST NEVER be able to edit P2-PLUS or P2-INT.
 */
export function canAccessGroupTemplate(ctx: GovernanceContext, scope: GroupScope): boolean {
    if (ctx.isAdmin) return true;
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
