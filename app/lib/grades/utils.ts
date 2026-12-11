import { GradeEntry, GradeStatus, SubGradeEntry, Module, UE, CalculMoyenne } from "./types";

/**
 * Parse a special grade status token ("ABS" or "ABSEXC"), case-insensitive.
 */
export function parseGradeStatus(value: unknown): GradeStatus | undefined {
    if (typeof value !== "string") return undefined;
    const upper = value.trim().toUpperCase();
    if (upper === "ABS" || upper === "ABSEXC") {
        return upper;
    }
    return undefined;
}

/**
 * Check if a sub-grade has been filled by the student (numeric grade, ABS, or ABSEXC).
 */
export function isSubGradeFilled(sg: SubGradeEntry): boolean {
    if (sg.status === "ABS" || sg.status === "ABSEXC") return true;
    return sg.grade !== null && !Number.isNaN(sg.grade);
}

/**
 * Resolve effective numeric value of a sub-grade for average calculations:
 * - ABSEXC -> null (excluded, coefficient removed)
 * - ABS -> 0 (counted as 0 with its coefficient)
 * - numeric -> sg.grade
 */
export function resolveSubGradeValue(sg: SubGradeEntry): number | null {
    if (sg.status === "ABSEXC") return null;
    if (sg.status === "ABS") return 0;
    return sg.grade !== null && !Number.isNaN(sg.grade) ? sg.grade : null;
}

/**
 * Calculate average for sub-grades normalized to targetMaxGrade (e.g. 20)
 */
export function calculateSubGradesAverage(
    subGrades: SubGradeEntry[] | undefined,
    targetMaxGrade: number = 20
): number | null {
    if (!subGrades || subGrades.length === 0) return null;

    let totalPoints = 0;
    let totalCoefficients = 0;

    for (const sg of subGrades) {
        const effectiveValue = resolveSubGradeValue(sg);
        if (effectiveValue !== null && !Number.isNaN(effectiveValue) && sg.maxGrade > 0 && sg.coefficient > 0) {
            const normalized = (effectiveValue / sg.maxGrade) * targetMaxGrade;
            totalPoints += normalized * sg.coefficient;
            totalCoefficients += sg.coefficient;
        }
    }

    if (totalCoefficients === 0) return null;

    return Math.round((totalPoints / totalCoefficients) * 100) / 100;
}

/**
 * Check if a GradeEntry has been filled by the student (numeric grade, ABS, or ABSEXC).
 * Used for completion counts, What-If missing detection, and ranking eligibility.
 */
export function isGradeEntryFilled(gradeEntry: GradeEntry): boolean {
    if (gradeEntry.subGrades && gradeEntry.subGrades.length > 0) {
        return gradeEntry.subGrades.some(isSubGradeFilled);
    }
    if (gradeEntry.status === "ABS" || gradeEntry.status === "ABSEXC") {
        return true;
    }
    return gradeEntry.grade !== null && !Number.isNaN(gradeEntry.grade);
}

/**
 * Check if a GradeEntry is effectively excused (ABSEXC), meaning it is filled
 * but excluded from average calculations (coefficient removed).
 */
export function isGradeEntryExcused(gradeEntry: GradeEntry): boolean {
    if (gradeEntry.subGrades && gradeEntry.subGrades.length > 0) {
        return (
            gradeEntry.subGrades.some(isSubGradeFilled) &&
            calculateSubGradesAverage(gradeEntry.subGrades, gradeEntry.maxGrade) === null
        );
    }
    return gradeEntry.status === "ABSEXC";
}

/**
 * Format a GradeEntry's display value ("ABS", "ABSEXC", numeric string, or "").
 */
export function formatGradeEntryInput(gradeEntry: { grade: number | null; status?: GradeStatus }): string {
    if (gradeEntry.status === "ABS" || gradeEntry.status === "ABSEXC") {
        return gradeEntry.status;
    }
    return gradeEntry.grade !== null ? String(gradeEntry.grade) : "";
}

/**
 * Resolve effective numeric grade of a GradeEntry for average calculations:
 * - subGrades -> weighted average of sub-grades
 * - ABSEXC -> null (excluded, coefficient removed)
 * - ABS -> 0 (counted as 0 with its coefficient)
 * - otherwise -> gradeEntry.grade
 */
export function resolveGradeEntryValue(gradeEntry: GradeEntry): number | null {
    if (gradeEntry.subGrades && gradeEntry.subGrades.length > 0) {
        return calculateSubGradesAverage(gradeEntry.subGrades, gradeEntry.maxGrade);
    }
    if (gradeEntry.status === "ABSEXC") return null;
    if (gradeEntry.status === "ABS") return 0;
    return gradeEntry.grade;
}

/**
 * Calculate average for a list of grade entries
 */
export function calculateGradeEntriesAverage(grades: GradeEntry[]): number | null {
    let totalPoints = 0;
    let totalCoefficients = 0;

    for (const gradeEntry of grades) {
        const effectiveGrade = resolveGradeEntryValue(gradeEntry);
        if (effectiveGrade !== null && gradeEntry.maxGrade > 0 && gradeEntry.coefficient > 0) {
            // Normalize to /20 if needed
            const normalizedGrade = (effectiveGrade / gradeEntry.maxGrade) * 20;
            totalPoints += normalizedGrade * gradeEntry.coefficient;
            totalCoefficients += gradeEntry.coefficient;
        }
    }

    if (totalCoefficients === 0) return null;

    return Math.round((totalPoints / totalCoefficients) * 100) / 100;
}

/**
 * Calculate average for a module (based on its grade entries)
 */
export function calculateModuleAverage(module: Module): number | null {
    return calculateGradeEntriesAverage(module.grades);
}

/**
 * Calculate average for a UE (based on its modules)
 */
export function calculateUEAverage(ue: UE): number | null {
    let totalPoints = 0;
    let totalCoefficients = 0;

    for (const mod of ue.modules) {
        const moduleAvg = calculateModuleAverage(mod);
        if (moduleAvg !== null) {
            totalPoints += moduleAvg * mod.coefficient;
            totalCoefficients += mod.coefficient;
        }
    }

    if (totalCoefficients === 0) return null;

    return Math.round((totalPoints / totalCoefficients) * 100) / 100;
}

/**
 * Normalize UEs by syncing any composed grade's main value and module/UE averages
 */
export function normalizeUEsWithSubGrades(ues: UE[]): UE[] {
    return ues.map(ue => {
        const normalizedModules = ue.modules.map(mod => {
            const normalizedGrades = mod.grades.map(g => {
                if (g.subGrades && g.subGrades.length > 0) {
                    const computed = calculateSubGradesAverage(g.subGrades, g.maxGrade);
                    const { status: _ignoredStatus, ...rest } = g;
                    void _ignoredStatus;
                    return {
                        ...rest,
                        grade: computed
                    };
                }
                if (g.status === "ABS" || g.status === "ABSEXC") {
                    return {
                        ...g,
                        grade: null
                    };
                }
                return g;
            });
            const tempMod: Module = { ...mod, grades: normalizedGrades };
            return {
                ...tempMod,
                average: calculateModuleAverage(tempMod)
            };
        });
        const tempUE: UE = { ...ue, modules: normalizedModules };
        return {
            ...tempUE,
            average: calculateUEAverage(tempUE)
        };
    });
}

/**
 * Calculate semester average (based on UEs)
 */
export function calculateSemesterAverage(ues: UE[]): CalculMoyenne {
    let totalPoints = 0;
    let totalCoefficients = 0;
    let totalECTS = 0;
    let missingGrades = 0;

    for (const ue of ues) {
        // Skip "Hors UE" (0 ECTS and 0 coefficient) so they don't affect semester average
        if (ue.ects <= 0 && ue.coefficient <= 0) {
            continue;
        }
        const ueAvg = calculateUEAverage(ue);
        if (ueAvg !== null) {
            totalPoints += ueAvg * ue.coefficient;
            totalCoefficients += ue.coefficient;
            totalECTS += ue.ects;
        } else {
            // Count missing grades (ABS and ABSEXC count as filled)
            for (const mod of ue.modules) {
                missingGrades += mod.grades.filter(g => !isGradeEntryFilled(g)).length;
            }
        }
    }

    const average = totalCoefficients > 0
        ? Math.round((totalPoints / totalCoefficients) * 100) / 100
        : null;

    return {
        average,
        totalCoefficients,
        totalECTS,
        missingGrades
    };
}

/**
 * Calculate ECTS obtained for a semester
 * Returns total ECTS if average >= 10, 0 otherwise
 */
export function calculateECTSObtained(ues: UE[]): number {
    const { average } = calculateSemesterAverage(ues);

    if (average === null) return 0;

    if (average >= 10) {
        // Semester validated, all ECTS obtained
        return ues.reduce((sum, ue) => sum + ue.ects, 0);
    }

    // Alternative: validate UE by UE
    let ectsObtained = 0;
    for (const ue of ues) {
        const ueAvg = calculateUEAverage(ue);
        if (ueAvg !== null && ueAvg >= 10) {
            ectsObtained += ue.ects;
        }
    }

    return ectsObtained;
}

/**
 * Check if all grades are entered
 */
export function isSemesterComplete(ues: UE[]): boolean {
    for (const ue of ues) {
        for (const moduleItem of ue.modules) {
            if (moduleItem.grades.some(g => !isGradeEntryFilled(g))) {
                return false;
            }
        }
    }
    return true;
}

/**
 * Count validated UEs (>= 10/20)
 */
export function countValidatedUEs(ues: UE[]): number {
    return ues.filter(ue => {
        const avg = calculateUEAverage(ue);
        return avg !== null && avg >= 10;
    }).length;
}

/**
 * Determine if semester is validated (average >= 10/20)
 */
export function isSemesterValidated(ues: UE[]): boolean {
    const { average } = calculateSemesterAverage(ues);
    return average !== null && average >= 10;
}

/**
 * Generate unique code for a semester
 */
export function generateSemesterCode(
    cursus: string,
    filiere: string,
    groupe: string,
    semester: number
): string {
    return `S${semester}_${cursus}_${filiere}_${groupe}`.toUpperCase();
}

/**
 * Map a filiere to its starting semester offset (0-based):
 * - Year 1 (P1, L1, B1) -> offset 0 -> S1 / S2
 * - Year 2 (P2, L2, B2) -> offset 2 -> S3 / S4
 * - Year 3 (I1, ING1, L3, B3) -> offset 4 -> S5 / S6
 * - Year 4 (I2, ING2, M1) -> offset 6 -> S7 / S8
 * - Year 5 (I3, ING3, M2) -> offset 8 -> S9 / S10
 */
const FILIERE_SEMESTER_OFFSET: Record<string, number> = {
    P1: 0,
    L1: 0,
    B1: 0,
    P2: 2,
    L2: 2,
    B2: 2,
    I1: 4,
    ING1: 4,
    L3: 4,
    B3: 4,
    I2: 6,
    ING2: 6,
    M1: 6,
    I3: 8,
    ING3: 8,
    M2: 8,
};

/**
 * Get the display semester number for a given filiere and in-year semester (1 or 2).
 * Example: ("P2", 1) -> 3, ("P2", 2) -> 4.
 */
export function getDisplaySemesterNumber(
    filiere: string | undefined | null,
    semester: number
): number {
    const normalized = (filiere || "").trim().toUpperCase();
    const offset = FILIERE_SEMESTER_OFFSET[normalized] ?? 0;
    return offset + semester;
}

/**
 * Get the short display label for a semester (e.g. "S3", "S4" for P2).
 */
export function getDisplaySemesterShortLabel(
    filiere: string | undefined | null,
    semester: number
): string {
    return `S${getDisplaySemesterNumber(filiere, semester)}`;
}

/**
 * Get the full display label for a semester (e.g. "Semestre 3", "Semestre 4" for P2).
 */
export function getDisplaySemesterLabel(
    filiere: string | undefined | null,
    semester: number
): string {
    return `Semestre ${getDisplaySemesterNumber(filiere, semester)}`;
}

/**
 * Approximate start date of a semester within an academic year "YYYY-ZZZZ".
 * In-year semester 1 starts on September 1st of startYear; semester 2 starts on February 1st of endYear.
 */
export function getSemesterStartDate(academicYear: string, semester: number): Date {
    const [startYear, endYear] = academicYear.split("-").map(Number);
    if (Number.isNaN(startYear) || Number.isNaN(endYear)) {
        return new Date(0);
    }
    return semester === 1 ? new Date(startYear, 8, 1) : new Date(endYear, 1, 1);
}

/**
 * Sort semesters from most recent to oldest (academicYear desc, then in-year semester desc).
 * Does not mutate the input array.
 */
export function sortSemestersMostRecentFirst<T extends { academicYear: string; semester: number }>(
    semesters: T[]
): T[] {
    return [...semesters].sort((a, b) => {
        const yearCmp = b.academicYear.localeCompare(a.academicYear);
        if (yearCmp !== 0) return yearCmp;
        return b.semester - a.semester;
    });
}

/**
 * Pick the most recent semester that has already started (startDate <= referenceDate),
 * falling back to the most recent semester overall if all are in the future.
 */
export function getLatestActiveSemester<T extends { academicYear: string; semester: number }>(
    semesters: T[],
    referenceDate: Date = new Date()
): T | undefined {
    if (semesters.length === 0) return undefined;
    const sorted = sortSemestersMostRecentFirst(semesters);
    const pastOrCurrent = sorted.filter(
        (sem) => getSemesterStartDate(sem.academicYear, sem.semester) <= referenceDate
    );
    return pastOrCurrent[0] ?? sorted[0];
}

/**
 * Format readable semester name
 */
export function formatSemesterName(
    cursus: string,
    filiere: string,
    groupe: string,
    semester: number
): string {
    return `${getDisplaySemesterLabel(filiere, semester)} - ${cursus} ${filiere} ${groupe}`;
}

/**
 * Get the automatic lock date for an academic year "YYYY-ZZZZ" -> September 1st of ZZZZ
 */
export function getAcademicYearLockDate(academicYear: string): Date | null {
    if (!academicYear) return null;
    const match = academicYear.trim().match(/^(\d{4})-(\d{4})$/);
    if (!match) return null;
    const endYear = parseInt(match[2], 10);
    if (Number.isNaN(endYear)) return null;
    // Month 8 = September (0-indexed)
    return new Date(endYear, 8, 1, 0, 0, 0, 0);
}

/**
 * Determine whether an academic year is automatically locked.
 * An academic year "YYYY-ZZZZ" locks automatically on September 1st of ZZZZ (start of next school year).
 */
export function isAcademicYearLocked(academicYear: string, referenceDate: Date = new Date()): boolean {
    const lockDate = getAcademicYearLockDate(academicYear);
    if (!lockDate) return false;
    return referenceDate.getTime() >= lockDate.getTime();
}

/**
 * Determine whether a semester is explicitly locked.
 * Past academic years remain editable so new students (e.g. a P2 student adding their P1 year)
 * can still enter/import their historical grades while official jury rankings remain admin-verified.
 */
export function isSemesterLocked(
    semester: { locked?: boolean; academicYear?: string }
): boolean {
    return Boolean(semester.locked);
}

/**
 * Determine whether a template semester is locked for direct delegate edits.
 * Locked if the admin explicitly locked that semester OR if the academic year has ended.
 */
export function isTemplateSemesterLocked(
    template: { academicYear: string; semesters: { semester: number; locked?: boolean }[] },
    semesterNumber: number,
    referenceDate: Date = new Date()
): boolean {
    if (isAcademicYearLocked(template.academicYear, referenceDate)) {
        return true;
    }
    const sem = template.semesters.find((s) => s.semester === semesterNumber);
    return Boolean(sem?.locked);
}

/**
 * Get current academic year
 */
export function getCurrentAcademicYear(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;

    // Academic year starts in September
    if (month >= 9) {
        return `${year}-${year + 1}`;
    } else {
        return `${year - 1}-${year}`;
    }
}

/**
 * Get label for grade type
 */
export function getGradeTypeLabel(type: string): string {
    const labels: Record<string, string> = {
        TP: "Travaux Pratiques",
        TD: "Travaux Dirigés",
        PRJ: "Projet",
        DE: "Devoir Écrit",
        CC: "Contrôle Continu",
        CO: "Contrôle Oral",
        CE: "Contrôle Écrit",
        TOEIC: "TOEIC",
        AUTRE: "Autre"
    };
    return labels[type] || type;
}

