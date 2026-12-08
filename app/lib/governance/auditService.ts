import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import {
    GovernanceAuditAction,
    GovernanceAuditLog,
    GovernanceAuditLogDB,
} from "./types";
import { Cursus, Filiere, Groupe } from "@lib/grades/types";

const AUDIT_COLLECTION = "governanceAuditLogs";

export interface LogGovernanceActionParams {
    actorId: string;
    actorEmail: string;
    action: GovernanceAuditAction;
    scope?: {
        academicYear?: string;
        cursus?: Cursus;
        filiere?: Filiere;
        groupe?: Groupe;
    };
    targetId?: string;
    summary: string;
    metadata?: Record<string, unknown>;
}

export async function logGovernanceAction(params: LogGovernanceActionParams): Promise<void> {
    try {
        const client = await clientPromise;
        const db = client.db();

        const doc: Omit<GovernanceAuditLogDB, "_id"> = {
            actorId: new ObjectId(params.actorId),
            actorEmail: params.actorEmail,
            action: params.action,
            scope: params.scope,
            targetId: params.targetId,
            summary: params.summary,
            metadata: params.metadata,
            createdAt: new Date(),
        };

        await db.collection<Omit<GovernanceAuditLogDB, "_id">>(AUDIT_COLLECTION).insertOne(doc);
    } catch (error) {
        console.error("[GovernanceAudit] Failed to log action:", error);
    }
}

export async function getGovernanceAuditLogs(options?: {
    limit?: number;
    academicYear?: string;
    cursus?: Cursus;
    filiere?: Filiere;
}): Promise<GovernanceAuditLog[]> {
    const client = await clientPromise;
    const db = client.db();

    const query: Record<string, unknown> = {};
    if (options?.academicYear) query["scope.academicYear"] = options.academicYear;
    if (options?.cursus) query["scope.cursus"] = options.cursus;
    if (options?.filiere) query["scope.filiere"] = options.filiere;

    const docs = await db
        .collection<GovernanceAuditLogDB>(AUDIT_COLLECTION)
        .find(query)
        .sort({ createdAt: -1 })
        .limit(options?.limit ?? 50)
        .toArray();

    return docs.map((d) => ({
        _id: d._id.toString(),
        actorId: d.actorId.toString(),
        actorEmail: d.actorEmail,
        action: d.action,
        scope: d.scope,
        targetId: d.targetId,
        summary: d.summary,
        metadata: d.metadata,
        createdAt: d.createdAt.toISOString(),
    }));
}
