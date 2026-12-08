import {ObjectId} from "mongodb";

export type MobilityOrientation = "CLASSIQUE" | "APPRENTISSAGE" | "UNDECIDED";
export type MobilityMajorTrack = "APPRENTISSAGE" | "CLASSIQUE";
export type MobilityEntryTrack = "P1" | "P1D" | "P2_NEW";
export type MobilityRegion = "Amérique du Nord" | "Europe" | "Asie" | "Afrique";
export type MobilitySelectivity = "tres_haute" | "haute" | "moyenne" | "accessible";
export type MobilityProbabilityLevel = "elevee" | "moyenne" | "faible" | "ineligible";
export type MobilityEligibilityStatus = "eligible" | "warning" | "ineligible";

export interface MobilityDestination {
    _id?: string;
    slug: string;
    country: string;
    city: string;
    universityName: string;
    region: MobilityRegion;
    flag: string;
    isEU: boolean;
    isOpen: boolean;
    quotaMin: number;
    quotaMax: number;
    additionalCostEur: number;
    minPassportExpiry: string; // YYYY-MM-DD
    financialProofEur: number;
    financialProofNote: string;
    medicalExamRequired: boolean;
    englishRequirement: string;
    selectivity: MobilitySelectivity;
    refAverage2029: number;
    refRankMin: number;
    refRankMax: number;
    refMaxAvg2029?: number;
    refMinAvg2029?: number;
    placed2029?: number;
    remaining2029?: number;
    quotaReached2029?: boolean;
    rankBands2029?: {
        r1_100: number;
        r101_200: number;
        r201_300: number;
        r301_plus: number;
    };
    refNotes: string;
    updatedAt?: string;
}

export interface MobilityDestinationDB extends Omit<MobilityDestination, "_id" | "updatedAt"> {
    _id?: ObjectId;
    updatedAt: Date;
}

export interface MobilityMajor {
    _id?: string;
    slug: string;
    name: string;
    shortName: string;
    track: MobilityMajorTrack;
    startLevel: "I1" | "I2";
    isEnglish?: boolean;
    description: string;
    isOpen: boolean;
    updatedAt?: string;
}

export interface MobilityMinor {
    slug: string;
    name: string;
}

export interface MinorBreakdownItem {
    slug: string;
    name: string;
    count: number;
}

export interface MobilityMajorDB extends Omit<MobilityMajor, "_id" | "updatedAt"> {
    _id?: ObjectId;
    updatedAt: Date;
}

export interface MajorBreakdownItem {
    slug: string;
    name: string;
    shortName: string;
    track: MobilityMajorTrack;
    count: number;
}

export interface MobilityProfile {
    userId: string;
    orientation: MobilityOrientation;
    majorSlug: string | null;
    minorSlug: string | null;
    entryTrack: MobilityEntryTrack;
    isP2Pool: boolean;
    customAverages: {
        s1: number | null;
        s2: number | null;
        s3: number | null;
    };
    hasValidPassport: boolean;
    passportExpiry: string | null; // YYYY-MM-DD
    financialCapacityEur: number | null;
    medicalOk: boolean;
    englishTest: "NONE" | "TOEIC" | "TOEFL" | "IELTS";
    englishScore: number | null;
    unexcusedAbsences: number;
    wishes: string[]; // ordered destination slugs
    updatedAt?: string;
}

export interface MobilityProfileDB extends Omit<MobilityProfile, "userId" | "updatedAt"> {
    _id?: ObjectId;
    userId: ObjectId;
    updatedAt: Date;
}

export interface AutoDetectedAverages {
    s1: number | null;
    s2: number | null;
    s3: number | null;
    isP2: boolean;
    latestLevel: string | null;
}

export interface DestinationEligibilityResult {
    status: MobilityEligibilityStatus;
    reasons: string[];
}

export interface DestinationEvaluation {
    slug: string;
    eligibility: DestinationEligibilityResult;
    probability: {
        level: MobilityProbabilityLevel;
        percent: number;
        explanation: string;
    };
    wishIndex: number | null; // 0-based index if in wishes, else null
}

export interface DestinationLiveStats {
    slug: string;
    firstChoiceCount: number;
    top3Count: number;
    totalWishCount: number;
    avgApplicantScore: number | null;
    cutoffScore: number | null;
    filledSeats: number;
    userQueueRank: number | null;
}

export interface MobilityUserEvaluation {
    academicScore: number | null;
    usedSemesters: ("S1" | "S2" | "S3")[];
    effectiveAverages: {
        s1: number | null;
        s2: number | null;
        s3: number | null;
    };
    estimatedPromoRank: number | null;
    estimatedPromoSize: number;
    estimatedTopPercent: number | null;
    predictedBestSlug: string | null;
    predictedBestWishIndex: number | null;
    livePoolRank: number | null;
    livePoolSize: number;
    liveAssignedSlug: string | null;
    liveAssignedWishIndex: number | null;
    destinations: Record<string, DestinationEvaluation>;
}

export interface OrientationBreakdown {
    classique: number;
    apprentissage: number;
    undecided: number;
    total: number;
    p2PoolCount: number;
}

export interface MobilityOverviewResponse {
    profile: MobilityProfile;
    autoAverages: AutoDetectedAverages;
    destinations: MobilityDestination[];
    majors: MobilityMajor[];
    minors: MobilityMinor[];
    evaluation: MobilityUserEvaluation;
    liveStats: Record<string, DestinationLiveStats>;
    orientationBreakdown: OrientationBreakdown;
    majorBreakdown: MajorBreakdownItem[];
    minorBreakdown: MinorBreakdownItem[];
}
