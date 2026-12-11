import { ObjectId } from "mongodb";

// Available cursus types
export type Cursus = "PGE" | "PEX";

// Filieres - accepts any string to support hundreds of different filieres
export type Filiere = string;

// Group types - accepts any string to support custom groups
export type Groupe = string;

// Branch - accepts any string to support custom branches
export type Branch = string;

// Grade types for different evaluations
export type GradeType = "TP" | "TD" | "PRJ" | "DE" | "CC" | "CO" | "CE" | "TOEIC" | "AUTRE";

// Special non-numeric grade statuses
// - "ABS": Absent (counted as 0 with its coefficient)
// - "ABSEXC": Absent excused (not counted, coefficient removed)
export type GradeStatus = "ABS" | "ABSEXC";

// Sub-grade entry for composed evaluations (e.g., TD composed of TD1, TD2, TD3...)
export interface SubGradeEntry {
    id: string;
    name: string;
    grade: number | null;
    status?: GradeStatus;
    maxGrade: number;
    coefficient: number;
}

// Individual grade entry (e.g., TP1, CC1, etc.)
export interface GradeEntry {
    id: string;
    type: GradeType;
    name: string;
    coefficient: number;
    grade: number | null;
    status?: GradeStatus;
    maxGrade: number;
    date?: Date;
    subGrades?: SubGradeEntry[];
}

// Module within a UE (contains multiple grades)
export interface Module {
    id: string;
    name: string;
    code: string;
    coefficient: number;
    description?: string;
    grades: GradeEntry[];
    average?: number | null;
}

// UE (Unité d'Enseignement) - Teaching Unit
export interface UE {
    id: string;
    name: string;
    code: string;
    ects: number;
    coefficient: number;
    modules: Module[];
    average?: number | null;
}

// Semester data within an academic year template
export interface SemesterData {
    semester: number; // 1 or 2
    name: string;
    ues: UE[];
    totalECTS: number;
    locked?: boolean;
    lockedAt?: Date | string;
    lockedBy?: string;
}

// Academic Year Template - Main template type
export interface AcademicYearTemplateDB {
    _id: ObjectId;
    name: string;
    code: string;
    cursus: Cursus;
    filiere: Filiere;
    groupe: Groupe;
    branches: Branch[];
    academicYear: string;
    semesters: SemesterData[];
    version: number;
    createdAt: Date;
    updatedAt: Date;
}

export interface AcademicYearTemplate extends Omit<AcademicYearTemplateDB, '_id'> {
    _id: string;
}

// User semester (instance based on year template)
export interface UserSemesterDB {
    _id: ObjectId;
    userId: ObjectId;
    userEmail: string;
    templateId: ObjectId;
    templateVersion: number;
    name: string;
    code: string;
    cursus: Cursus;
    filiere: Filiere;
    groupe: Groupe;
    branch: Branch;
    semester: number;
    academicYear: string;
    ues: UE[];
    totalECTS: number;
    average: number | null;
    ectsObtained: number | null;
    locked: boolean;
    createdAt: Date;
    updatedAt: Date;
}

export interface UserSemester extends Omit<UserSemesterDB, '_id' | 'userId' | 'templateId'> {
    _id: string;
    userId: string;
    templateId: string;
}

// Manual official ranking entered by a student for a path
export interface ManualOfficialRanking {
    annualAverage: number | null;
    officialRank: number | null;
    realPosition?: number | null;
    totalRanked?: number | null;
    juryDecision?: string;
    nextProgram?: string;
    updatedAt?: Date;
}

// Academic path - represents one year/filiere/groupe combination
export interface AcademicPath {
    id: string;
    cursus: Cursus;
    filiere: Filiere;
    groupe: Groupe;
    branch?: Branch;
    academicYear: string;
    isActive: boolean;
    createdAt: Date;
    manualOfficialRanking?: ManualOfficialRanking;
}

// Official jury ranking entry for one student (matched via studentNumber)
export interface OfficialRankingEntry {
    studentNumber: string;
    annualAverage: number | null;
    officialRank: number | null;
    juryDecision: string;
    nextProgram: string;
}

export interface OfficialRankingCohortStats {
    totalStudentsCount: number;
    rankedStudentsCount: number;
    passedStudentsCount: number;
    medianAverage: number | null;
    maxAverage: number | null;
    minAverage: number | null;
    top15Threshold: number | null;
    top40Threshold: number | null;
    top75Threshold: number | null;
}

export interface OfficialRankingCohortDB {
    _id: ObjectId;
    cursus: Cursus;
    filiere: Filiere;
    academicYear: string;
    label: string;
    source?: string;
    entries: OfficialRankingEntry[];
    stats: OfficialRankingCohortStats;
    createdAt: Date;
    updatedAt: Date;
}

export interface StudentOfficialRankingView {
    source: "official" | "manual";
    cursus: Cursus;
    filiere: Filiere;
    academicYear: string;
    label?: string;
    sourceDocument?: string;
    annualAverage: number | null;
    officialRank: number | null;
    realPosition: number | null;
    tiedCount: number | null;
    totalRanked: number | null;
    totalStudents: number | null;
    topPercent: number | null;
    juryDecision: string;
    nextProgram: string;
    cohortStats?: OfficialRankingCohortStats;
}

// User profile with multiple academic paths
export interface AcademicProfileDB {
    _id: ObjectId;
    userId: ObjectId;
    userEmail: string;
    paths: AcademicPath[];
    entryYear: string;
    createdAt: Date;
    updatedAt: Date;
}

export interface AcademicProfile extends Omit<AcademicProfileDB, '_id' | 'userId'> {
    _id: string;
    userId: string;
}

// Helper for average calculation
export interface CalculMoyenne {
    average: number | null;
    totalCoefficients: number;
    totalECTS: number;
    missingGrades: number;
}
