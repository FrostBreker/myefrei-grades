import { ObjectId } from "mongodb";
import {
    Branch,
    Cursus,
    Filiere,
    Groupe,
    OfficialRankingCohortStats,
    OfficialRankingEntry,
    SemesterData,
} from "@lib/grades/types";

/**
 * Governance role types:
 * - "group_delegate": Primary delegate of a group (e.g. SC1, PLUS1).
 *   Automatically holds Promo Lead powers for their promo (academicYear + cursus + filiere),
 *   and can co-delegate those Promo Lead powers to their group's deputy (revocable).
 * - "group_deputy": Deputy delegate of a group.
 *   Can edit their group's template; also holds Promo Lead powers when `hasPromoLeadDelegation` is true.
 */
export type DelegateRoleType = "group_delegate" | "group_deputy";

export interface PromoScope {
    academicYear: string;
    cursus: Cursus;
    filiere: Filiere;
}

export interface GroupScope extends PromoScope {
    groupe: Groupe;
}

export interface DelegateRoleDB {
    _id: ObjectId;
    userId: ObjectId;
    userEmail: string;
    userName?: string;
    role: DelegateRoleType;
    scope: GroupScope;
    assignedBy: ObjectId;
    assignedByEmail?: string;
    /**
     * Only meaningful on `group_deputy`: when true, the deputy inherits
     * Promo Lead powers from their group's primary delegate.
     */
    hasPromoLeadDelegation?: boolean;
    delegatedByRoleId?: ObjectId;
    delegatedAt?: Date;
    active: boolean;
    createdAt: Date;
    revokedAt?: Date;
    revokedBy?: ObjectId;
}

export interface DelegateRole {
    _id: string;
    userId: string;
    userEmail: string;
    userName?: string;
    studentNumber?: string;
    role: DelegateRoleType;
    scope: GroupScope;
    assignedBy: string;
    assignedByEmail?: string;
    hasPromoLeadDelegation?: boolean;
    delegatedByRoleId?: string;
    delegatedAt?: string;
    active: boolean;
    createdAt: string;
    revokedAt?: string;
    revokedBy?: string;
}

export type GovernanceRequestType =
    | "template_change"
    | "official_ranking_submission"
    | "path_request";

export type GovernanceRequestStatus = "pending" | "approved" | "rejected";

export interface TemplateChangePayload {
    templateId: string;
    templateCode: string;
    templateName: string;
    semester: number; // 1 or 2
    proposedSemester: SemesterData;
    proposedBranches?: Branch[];
    diffSummary: string[];
}

export interface OfficialRankingSubmissionPayload {
    label: string;
    source?: string;
    entries: OfficialRankingEntry[];
    stats: OfficialRankingCohortStats;
}

export interface PathRequestPayload {
    branches?: Branch[];
    syllabusNotes?: string;
    volunteerAsDelegate?: boolean;
}

export interface GovernanceRequestDB {
    _id: ObjectId;
    type: GovernanceRequestType;
    status: GovernanceRequestStatus;
    scope: {
        academicYear: string;
        cursus: Cursus;
        filiere: Filiere;
        groupe?: Groupe;
    };
    requesterId: ObjectId;
    requesterEmail: string;
    requesterName: string;
    reason?: string;
    templateChangePayload?: TemplateChangePayload;
    officialRankingPayload?: OfficialRankingSubmissionPayload;
    pathRequestPayload?: PathRequestPayload;
    reviewedBy?: ObjectId;
    reviewedByEmail?: string;
    reviewedAt?: Date;
    reviewNote?: string;
    createdAt: Date;
    updatedAt: Date;
}

export interface GovernanceRequest {
    _id: string;
    type: GovernanceRequestType;
    status: GovernanceRequestStatus;
    scope: {
        academicYear: string;
        cursus: Cursus;
        filiere: Filiere;
        groupe?: Groupe;
    };
    requesterId: string;
    requesterEmail: string;
    requesterName: string;
    reason?: string;
    templateChangePayload?: TemplateChangePayload;
    officialRankingPayload?: Omit<OfficialRankingSubmissionPayload, "entries"> & {
        entriesCount: number;
    };
    pathRequestPayload?: PathRequestPayload;
    reviewedBy?: string;
    reviewedByEmail?: string;
    reviewedAt?: string;
    reviewNote?: string;
    createdAt: string;
    updatedAt: string;
}

export type GovernanceAuditAction =
    | "role_assigned"
    | "role_revoked"
    | "promo_lead_delegated"
    | "promo_lead_delegation_revoked"
    | "template_updated_direct"
    | "template_semester_lock_toggled"
    | "request_created"
    | "request_approved"
    | "request_rejected"
    | "ranking_moderated";

export interface GovernanceAuditLogDB {
    _id: ObjectId;
    actorId: ObjectId;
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
    createdAt: Date;
}

export interface GovernanceAuditLog {
    _id: string;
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
    createdAt: string;
}
