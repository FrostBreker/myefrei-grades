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
    | "path_request"
    | "delegate_application";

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

export interface DelegateApplicationPayload {
    role: DelegateRoleType;
    motivation?: string;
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
    delegateApplicationPayload?: DelegateApplicationPayload;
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
    delegateApplicationPayload?: DelegateApplicationPayload;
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
    | "request_withdrawn"
    | "ranking_moderated"
    | "feedback_resolved"
    | "announcement_created"
    | "announcement_deleted"
    | "magic_link_generated";

export type TemplateFeedbackCategory =
    | "missing_eval"
    | "wrong_coef"
    | "wrong_module"
    | "other";

export type TemplateFeedbackStatus = "open" | "resolved" | "dismissed";

export interface TemplateFeedbackTicketDB {
    _id: ObjectId;
    scope: GroupScope;
    semester?: number;
    category: TemplateFeedbackCategory;
    targetLabel?: string;
    message: string;
    status: TemplateFeedbackStatus;
    reporterId: ObjectId;
    reporterName: string;
    reporterEmail: string;
    resolvedBy?: ObjectId;
    resolvedByEmail?: string;
    resolutionNote?: string;
    resolvedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

export interface TemplateFeedbackTicket {
    _id: string;
    scope: GroupScope;
    semester?: number;
    category: TemplateFeedbackCategory;
    targetLabel?: string;
    message: string;
    status: TemplateFeedbackStatus;
    reporterId: string;
    reporterName: string;
    reporterEmail: string;
    resolvedBy?: string;
    resolvedByEmail?: string;
    resolutionNote?: string;
    resolvedAt?: string;
    createdAt: string;
    updatedAt: string;
}

export type AnnouncementTargetType = "group" | "promo";

export interface DelegateAnnouncementDB {
    _id: ObjectId;
    targetType: AnnouncementTargetType;
    scope: {
        academicYear: string;
        cursus: Cursus;
        filiere: Filiere;
        groupe?: Groupe;
    };
    title: string;
    message: string;
    authorId: ObjectId;
    authorName: string;
    authorEmail: string;
    expiresAt: Date;
    createdAt: Date;
}

export interface DelegateAnnouncement {
    _id: string;
    targetType: AnnouncementTargetType;
    scope: {
        academicYear: string;
        cursus: Cursus;
        filiere: Filiere;
        groupe?: Groupe;
    };
    title: string;
    message: string;
    authorId: string;
    authorName: string;
    authorEmail: string;
    expiresAt: string;
    createdAt: string;
}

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
