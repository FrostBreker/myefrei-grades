import {ObjectId} from "mongodb";

export type UserRankingStatus = "normal" | "verified" | "excluded";

export interface User {
    _id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    emailEfrei: string;
    verificationCode?: number | null;
    verificationCodeExpiry?: Date | null;
    verificationAttempts?: number | null;
    lastVerificationSent?: Date | null;
    image: string;
    clientIP?: string; // legacy, no longer stored
    createdAt: Date;
    lastLogin?: Date;
    firstName?: string;
    lastName?: string;
    studentNumber?: string;
    nameInStats?: boolean;
    rankingStatus?: UserRankingStatus;
    rankingModerationNote?: string;
    rankingModeratedAt?: Date;
    lastSeenChangelogVersion?: string;
    emailMarketingUnsubscribed?: boolean;
    emailUnsubscribedAt?: Date;
}

export interface UserDB {
    _id: ObjectId;
    name: string;
    email: string;
    emailVerified: boolean;
    emailEfrei: string;
    verificationCode?: number | null;
    verificationCodeExpiry?: Date | null;
    verificationAttempts?: number | null;
    lastVerificationSent?: Date | null;
    image: string;
    clientIP?: string; // legacy, no longer stored
    createdAt: Date;
    lastLogin?: Date;
    firstName?: string;
    lastName?: string;
    studentNumber?: string;
    nameInStats?: boolean;
    rankingStatus?: UserRankingStatus;
    rankingModerationNote?: string;
    rankingModeratedAt?: Date;
    lastSeenChangelogVersion?: string;
    emailMarketingUnsubscribed?: boolean;
    emailUnsubscribedAt?: Date;
}