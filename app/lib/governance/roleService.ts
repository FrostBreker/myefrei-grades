import { ObjectId, UpdateFilter } from "mongodb";
import clientPromise from "@lib/mongodb";
import {
    DelegateRole,
    DelegateRoleDB,
    DelegateRoleType,
    GroupScope,
    PromoScope,
} from "./types";
import {
    GovernanceContext,
    isPrimaryDelegateForGroup,
    isPromoLeadFor,
    serializeDelegateRole,
} from "./permissions";
import { logGovernanceAction } from "./auditService";

const ROLES_COLLECTION = "delegateRoles";

async function enrichRolesWithUsers(docs: DelegateRoleDB[]): Promise<DelegateRole[]> {
    if (docs.length === 0) return [];
    const client = await clientPromise;
    const db = client.db();

    const userIds = Array.from(new Set(docs.map((d) => d.userId.toString()))).map(
        (id) => new ObjectId(id)
    );
    const users = await db
        .collection("users")
        .find(
            { _id: { $in: userIds } },
            { projection: { _id: 1, firstName: 1, lastName: 1, name: 1, studentNumber: 1, email: 1 } }
        )
        .toArray();

    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    return docs.map((doc) => {
        const u = userMap.get(doc.userId.toString());
        const fullName =
            u?.firstName && u?.lastName
                ? `${u.firstName} ${u.lastName}`
                : u?.name || doc.userName || doc.userEmail.split("@")[0];
        return serializeDelegateRole(doc, {
            userName: fullName,
            studentNumber: u?.studentNumber,
        });
    });
}

export async function getAllActiveDelegateRoles(filters?: {
    academicYear?: string;
    cursus?: string;
    filiere?: string;
}): Promise<DelegateRole[]> {
    const client = await clientPromise;
    const db = client.db();

    const query: Record<string, unknown> = { active: true };
    if (filters?.academicYear) query["scope.academicYear"] = filters.academicYear;
    if (filters?.cursus) query["scope.cursus"] = filters.cursus;
    if (filters?.filiere) query["scope.filiere"] = filters.filiere;

    const docs = await db
        .collection<DelegateRoleDB>(ROLES_COLLECTION)
        .find(query)
        .sort({ "scope.academicYear": -1, "scope.cursus": 1, "scope.filiere": 1, "scope.groupe": 1, role: 1 })
        .toArray();

    return enrichRolesWithUsers(docs);
}

export async function getActiveRolesForPromo(scope: PromoScope): Promise<DelegateRole[]> {
    return getAllActiveDelegateRoles({
        academicYear: scope.academicYear,
        cursus: scope.cursus,
        filiere: scope.filiere,
    });
}

/**
 * Assign a delegate role (`group_delegate` or `group_deputy`) to a user.
 * - Admin can assign anywhere.
 * - A Promo Lead (any `group_delegate` or co-delegated `group_deputy`) can assign within their promo.
 */
export async function assignDelegateRole(params: {
    actor: GovernanceContext;
    targetUserId: string;
    role: DelegateRoleType;
    scope: GroupScope;
}): Promise<DelegateRole> {
    const { actor, targetUserId, role, scope } = params;

    if (!isPromoLeadFor(actor, scope)) {
        throw new Error("Permissions insuffisantes pour assigner un rôle sur cette promo");
    }

    if (!ObjectId.isValid(targetUserId)) {
        throw new Error("Utilisateur introuvable");
    }

    const client = await clientPromise;
    const db = client.db();

    const targetUser = await db.collection("users").findOne(
        { _id: new ObjectId(targetUserId) },
        { projection: { _id: 1, email: 1, firstName: 1, lastName: 1, name: 1, studentNumber: 1 } }
    );

    if (!targetUser) {
        throw new Error("Utilisateur introuvable");
    }

    const targetObjId = targetUser._id as ObjectId;

    // Non-admins can only appoint students actually enrolled in that promo
    if (!actor.isAdmin) {
        const enrolled = await db.collection("academicProfiles").findOne(
            {
                userId: targetObjId,
                paths: {
                    $elemMatch: {
                        academicYear: scope.academicYear,
                        cursus: scope.cursus,
                        filiere: scope.filiere,
                    },
                },
            },
            { projection: { _id: 1 } }
        );
        if (!enrolled) {
            throw new Error("Cet étudiant n'est pas inscrit dans cette promo");
        }
    }

    const targetName =
        targetUser.firstName && targetUser.lastName
            ? `${targetUser.firstName} ${targetUser.lastName}`
            : targetUser.name || targetUser.email.split("@")[0];

    // Check if user already holds this exact role on this exact group
    const existingExact = await db.collection<DelegateRoleDB>(ROLES_COLLECTION).findOne({
        userId: targetObjId,
        role,
        "scope.academicYear": scope.academicYear,
        "scope.cursus": scope.cursus,
        "scope.filiere": scope.filiere,
        "scope.groupe": scope.groupe,
        active: true,
    });

    if (existingExact) {
        return serializeDelegateRole(existingExact, {
            userName: targetName,
            studentNumber: targetUser.studentNumber,
        });
    }

    // If user held the opposite role in the same group (e.g. deputy -> delegate), deactivate old one
    const oppositeRole: DelegateRoleType = role === "group_delegate" ? "group_deputy" : "group_delegate";
    await db.collection<DelegateRoleDB>(ROLES_COLLECTION).updateMany(
        {
            userId: targetObjId,
            role: oppositeRole,
            "scope.academicYear": scope.academicYear,
            "scope.cursus": scope.cursus,
            "scope.filiere": scope.filiere,
            "scope.groupe": scope.groupe,
            active: true,
        },
        {
            $set: {
                active: false,
                revokedAt: new Date(),
                revokedBy: new ObjectId(actor.userId),
            },
        }
    );

    const doc: Omit<DelegateRoleDB, "_id"> = {
        userId: targetObjId,
        userEmail: targetUser.email,
        userName: targetName,
        role,
        scope,
        assignedBy: new ObjectId(actor.userId),
        assignedByEmail: actor.userEmail,
        hasPromoLeadDelegation: false,
        active: true,
        createdAt: new Date(),
    };

    const result = await db
        .collection<Omit<DelegateRoleDB, "_id">>(ROLES_COLLECTION)
        .insertOne(doc);

    await logGovernanceAction({
        actorId: actor.userId,
        actorEmail: actor.userEmail,
        action: "role_assigned",
        scope,
        targetId: result.insertedId.toString(),
        summary: `${targetName} nommé ${role === "group_delegate" ? "Délégué titulaire (Chef de promo)" : "Délégué suppléant"} sur ${scope.filiere} ${scope.groupe} (${scope.academicYear})`,
        metadata: { targetUserId, targetEmail: targetUser.email, role },
    });

    return serializeDelegateRole(
        { ...doc, _id: result.insertedId },
        { userName: targetName, studentNumber: targetUser.studentNumber }
    );
}

/**
 * Revoke a delegate role.
 * Automatically cascades revocation of any Promo Lead co-delegation granted by this role.
 */
export async function revokeDelegateRole(params: {
    actor: GovernanceContext;
    roleId: string;
}): Promise<boolean> {
    const { actor, roleId } = params;
    const client = await clientPromise;
    const db = client.db();

    const existing = await db
        .collection<DelegateRoleDB>(ROLES_COLLECTION)
        .findOne({ _id: new ObjectId(roleId), active: true });

    if (!existing) {
        throw new Error("Rôle introuvable ou déjà révoqué");
    }

    if (!isPromoLeadFor(actor, existing.scope)) {
        throw new Error("Permissions insuffisantes pour révoquer ce rôle");
    }

    // Prevent non-admin from removing the last primary delegate of a promo
    if (!actor.isAdmin && existing.role === "group_delegate") {
        const remainingPrimaryCount = await db
            .collection<DelegateRoleDB>(ROLES_COLLECTION)
            .countDocuments({
                _id: { $ne: existing._id },
                role: "group_delegate",
                "scope.academicYear": existing.scope.academicYear,
                "scope.cursus": existing.scope.cursus,
                "scope.filiere": existing.scope.filiere,
                active: true,
            });
        if (remainingPrimaryCount === 0) {
            throw new Error(
                "Impossible de révoquer le dernier délégué titulaire (Chef de promo) de cette promotion. Contactez un administrateur."
            );
        }
    }

    const now = new Date();
    const actorObjId = new ObjectId(actor.userId);

    await db.collection<DelegateRoleDB>(ROLES_COLLECTION).updateOne(
        { _id: existing._id },
        {
            $set: {
                active: false,
                revokedAt: now,
                revokedBy: actorObjId,
            },
        }
    );

    // Cascade: if this was a primary delegate who co-delegated Promo Lead powers to a deputy, revoke that co-delegation
    if (existing.role === "group_delegate") {
        await db.collection<DelegateRoleDB>(ROLES_COLLECTION).updateMany(
            {
                delegatedByRoleId: existing._id,
                active: true,
                hasPromoLeadDelegation: true,
            },
            {
                $set: { hasPromoLeadDelegation: false },
                $unset: { delegatedByRoleId: "", delegatedAt: "" },
            }
        );
    }

    await logGovernanceAction({
        actorId: actor.userId,
        actorEmail: actor.userEmail,
        action: "role_revoked",
        scope: existing.scope,
        targetId: roleId,
        summary: `Rôle ${existing.role === "group_delegate" ? "Délégué titulaire" : "Délégué suppléant"} révoqué pour ${existing.userName || existing.userEmail} (${existing.scope.filiere} ${existing.scope.groupe})`,
    });

    return true;
}

/**
 * Enable or revoke Promo Lead co-delegation on a `group_deputy`.
 * Only the primary delegate (`group_delegate`) of the same group (or an Admin) can toggle this.
 */
export async function setDeputyPromoLeadDelegation(params: {
    actor: GovernanceContext;
    deputyRoleId: string;
    enabled: boolean;
}): Promise<DelegateRole> {
    const { actor, deputyRoleId, enabled } = params;
    const client = await clientPromise;
    const db = client.db();

    const deputyRole = await db
        .collection<DelegateRoleDB>(ROLES_COLLECTION)
        .findOne({ _id: new ObjectId(deputyRoleId), active: true });

    if (!deputyRole) {
        throw new Error("Rôle suppléant introuvable");
    }

    if (deputyRole.role !== "group_deputy") {
        throw new Error("La co-délégation ne s'applique qu'à un délégué suppléant");
    }

    if (!isPrimaryDelegateForGroup(actor, deputyRole.scope)) {
        throw new Error(
            "Seul le délégué titulaire de ce groupe (ou un administrateur) peut co-déléguer ses pouvoirs de Chef de promo au suppléant"
        );
    }

    const grantorRole = actor.roles.find(
        (r) =>
            r.active &&
            r.role === "group_delegate" &&
            r.scope.academicYear === deputyRole.scope.academicYear &&
            r.scope.cursus === deputyRole.scope.cursus &&
            r.scope.filiere === deputyRole.scope.filiere &&
            r.scope.groupe === deputyRole.scope.groupe
    );

    const updateOp: UpdateFilter<DelegateRoleDB> = enabled
        ? {
              $set: {
                  hasPromoLeadDelegation: true,
                  delegatedByRoleId: grantorRole ? new ObjectId(grantorRole._id) : undefined,
                  delegatedAt: new Date(),
              },
          }
        : {
              $set: { hasPromoLeadDelegation: false },
              $unset: { delegatedByRoleId: "", delegatedAt: "" },
          };

    await db.collection<DelegateRoleDB>(ROLES_COLLECTION).updateOne({ _id: deputyRole._id }, updateOp);

    const updated = await db
        .collection<DelegateRoleDB>(ROLES_COLLECTION)
        .findOne({ _id: deputyRole._id });

    await logGovernanceAction({
        actorId: actor.userId,
        actorEmail: actor.userEmail,
        action: enabled ? "promo_lead_delegated" : "promo_lead_delegation_revoked",
        scope: deputyRole.scope,
        targetId: deputyRoleId,
        summary: enabled
            ? `Co-délégation Chef de promo activée pour ${deputyRole.userName || deputyRole.userEmail} (${deputyRole.scope.filiere} ${deputyRole.scope.groupe})`
            : `Co-délégation Chef de promo révoquée pour ${deputyRole.userName || deputyRole.userEmail} (${deputyRole.scope.filiere} ${deputyRole.scope.groupe})`,
    });

    const [enriched] = await enrichRolesWithUsers([updated!]);
    return enriched;
}
