import { ObjectId } from "mongodb";

export type EmailCampaignType = "year_transition" | "missing_path" | "semester_reminder";

export type EmailCampaignStatus = "running" | "paused" | "completed" | "cancelled";

export type EmailRecipientStatus = "pending" | "sent" | "failed" | "skipped";

export interface EmailCampaignDB {
    _id: ObjectId;
    name: string;
    type: EmailCampaignType;
    status: EmailCampaignStatus;
    academicYear: string;
    semester?: number; // 1 or 2 (used for semester_reminder)
    customMessage?: string;
    dailyLimit: number;
    totalRecipients: number;
    sentCount: number;
    failedCount: number;
    skippedCount: number;
    createdByEmail: string;
    createdAt: Date;
    updatedAt: Date;
    lastProcessedAt?: Date;
    completedAt?: Date;
    lastError?: string;
}

export interface EmailCampaignRecipientDB {
    _id: ObjectId;
    campaignId: ObjectId;
    userId: ObjectId;
    email: string;
    firstName: string;
    studentNumber?: string;
    previousPath?: {
        cursus: string;
        filiere: string;
        groupe: string;
        branch?: string;
        academicYear: string;
    };
    activePath?: {
        cursus: string;
        filiere: string;
        groupe: string;
        branch?: string;
        academicYear: string;
    };
    status: EmailRecipientStatus;
    skipReason?: string;
    errorMessage?: string;
    resendId?: string;
    sentAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

export interface EmailLogDB {
    _id: ObjectId;
    userId?: ObjectId;
    campaignId?: ObjectId;
    to: string;
    type: EmailCampaignType | "verification";
    subject: string;
    academicYear?: string;
    isTest: boolean;
    status: "sent" | "failed";
    resendId?: string;
    errorMessage?: string;
    sentAt: Date;
}

export interface MagicLoginTokenDB {
    _id: ObjectId;
    tokenHash: string;
    userId: ObjectId;
    email: string;
    redirectTo: string;
    campaignId?: ObjectId;
    createdBy?: ObjectId;
    createdAt: Date;
    expiresAt: Date;
    useCount: number;
    lastUsedAt?: Date;
}

export const NEXT_FILIERE_MAP: Record<string, string> = {
    P1: "P2",
    P2: "I1",
    I1: "I2",
    I2: "I3",
    ING1: "ING2",
    ING2: "ING3",
    L1: "L2",
    L2: "L3",
    B1: "B2",
    B2: "B3",
    M1: "M2",
};

export function getSuggestedNextFiliere(filiere: string | undefined | null): string | null {
    if (!filiere) return null;
    const key = filiere.trim().toUpperCase();
    return NEXT_FILIERE_MAP[key] ?? null;
}

export function getAppBaseUrl(): string {
    const raw =
        process.env.NEXTAUTH_URL ||
        process.env.NEXT_PUBLIC_APP_URL ||
        "https://grades.genivo.fr";
    return raw.replace(/\/+$/, "");
}
