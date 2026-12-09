import {ObjectId} from "mongodb";

export interface UserRankDB {
    rank: number;
    average: number;
    userId: ObjectId; // Store userId instead of name for privacy (we can fetch names separately to create the top 10 with names if needed)
    spe: string;
    group: string;
}

export interface GroupRankDB {
    rank: number;
    average: number;
    groupName: string;
    spe: string;
}

export type ReliabilityStatus = "eligible" | "incomplete" | "flagged" | "excluded" | "verified";

export interface MissingActiveGrade {
    ueCode: string;
    ueName: string;
    moduleCode: string;
    moduleName: string;
    gradeId: string;
    gradeName: string;
    filledRatio: number; // 0..1
}

export interface CohortReliabilitySummary {
    eligibleCount: number;
    excludedIncompleteCount: number;
    excludedSuspiciousCount: number;
    excludedAdminCount: number;
    totalWithGradesCount: number;
    activeGradesCount: number;
    minRequiredGrades: number;
}

export interface UserReliabilityInfo {
    status: ReliabilityStatus;
    completionRate: number; // 0..100
    filledActiveGrades: number;
    totalActiveGrades: number;
    filledTotalGrades: number;
    totalTemplateGrades: number;
    minRequiredGrades: number;
    anomalyScore: number; // 0..100
    reasons: string[];
    missingActiveGrades: MissingActiveGrade[];
    estimatedRankIfIncluded?: {
        branch: { rank: number; total: number } | null;
        group: { rank: number; total: number } | null;
        spe: { rank: number; total: number } | null;
        overall: { rank: number; total: number } | null;
    };
}

export interface RankingDB {
    _id: ObjectId;
    date: Date;
    semester: number; // 1, 2, 3, 4, 5, 6
    academicYear: string; // "2023-2024"
    name: string; // "P1", "PGE"
    average: number;
    min: number | null;
    max: number | null;
    median: number | null;
    numberOfStudents: number;
    groupRankings: GroupRankDB[];
    studentRankings: UserRankDB[];
    ue: ObjectStatsDB[];
    modules: ObjectStatsDB[];
    reliabilitySummary?: CohortReliabilitySummary;
}

export interface ObjectStatsDB {
    code: string;
    average: number | null;
    min: number | null;
    max: number | null;
    median: number | null;
    numberOfStudents: number;
    groupRankings: GroupRankDB[];
    studentRankings: UserRankDB[];
}

// Use in frontend to represent the stats for a user, with the different levels (branch, group, spe, overall)
export interface UserStats {
    userId: string;
    semester: number;
    userAverageDirect?: number | null;
    branch: UserGroupStats | null;
    group: UserGroupStats | null;
    spe: UserGroupStats | null;
    overall: UserGroupStats | null;
    reliability?: UserReliabilityInfo;
    cohortReliability?: CohortReliabilitySummary;
}

export interface SubjectStatSummary {
    id: string;
    code: string;
    name: string;
    ects?: number;
    coefficient?: number;
    userAverage: number | null;
    groupAverage: number | null;
    median: number | null;
    min: number | null;
    max: number | null;
    userRank: number | null;
    userRankDelta: number;
    numberOfStudents: number;
    deltaFromAverage: number | null;
}

export interface UEWithModulesStats extends SubjectStatSummary {
    modules: SubjectStatSummary[];
}

export interface DistributionBucket {
    label: string;
    min: number;
    max: number;
    count: number;
    percent: number;
}

export interface CohortDistributionStats {
    buckets: DistributionBucket[];
    q1: number;
    median: number;
    q3: number;
    p90: number;
    min: number;
    max: number;
    betterThanPercent: number | null;
}

export interface UserGroupStats {
    groupName: string;
    semester: number;
    userAverage: NumberDeviations | null; // Profit & Loss Average for the student compared to the group average
    groupAverage: NumberDeviations | null; // Average for the group
    max: NumberDeviations | null;
    numberOfStudents: number;
    studentRank: NumberDeviations | null; // Rank of the student within the group
    studentRankings: Rank[] | []; // Top 10 students in the group
    groupRankings: Rank[] | []; // Top 10 groups in the same branch or group
    ueStats?: UEWithModulesStats[]; // Per-UE and per-module stats for this level
    distribution?: CohortDistributionStats | null;
}

export interface Rank {
    rank: NumberDeviations;
    average: NumberDeviations;
    name: string; // Can be user name or group name depending on context
    userId?: string; // Present on student rankings for reporting/highlighting
}

// Will represent the user average for example, how much he loose or gain compare to last calculation
export interface NumberDeviations {
    current: number;
    raw: number;
}


// Use in frontend to represent plotting data for a graph, with the different levels (branch, group, spe, overall)
export interface UserGraphData {
    userId: string;
    semester: number;
    xAxis: Date[];
    userAverage: PlottingData; // Average for the student
    branch: UserGroupGraphData | null;
    group: UserGroupGraphData | null;
    spe: UserGroupGraphData | null;
    overall: UserGroupGraphData | null;
}

export interface UserGroupGraphData {
    groupAverages: PlottingData[]; // Average for the groups
    userRanking: PlottingData; // Ranking of the student within the group
    max: PlottingData; // Max for the group
}

export interface PlottingData {
    label: string;
    data: (number | null)[];
}