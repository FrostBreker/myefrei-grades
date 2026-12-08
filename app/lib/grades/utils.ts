import { GradeEntry, SubGradeEntry, Module, UE, CalculMoyenne } from "./types";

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
        if (sg.grade !== null && !Number.isNaN(sg.grade) && sg.maxGrade > 0 && sg.coefficient > 0) {
            const normalized = (sg.grade / sg.maxGrade) * targetMaxGrade;
            totalPoints += normalized * sg.coefficient;
            totalCoefficients += sg.coefficient;
        }
    }

    if (totalCoefficients === 0) return null;

    return Math.round((totalPoints / totalCoefficients) * 100) / 100;
}

/**
 * Resolve effective grade of a GradeEntry (from subGrades if present, otherwise grade)
 */
export function resolveGradeEntryValue(gradeEntry: GradeEntry): number | null {
    if (gradeEntry.subGrades && gradeEntry.subGrades.length > 0) {
        return calculateSubGradesAverage(gradeEntry.subGrades, gradeEntry.maxGrade);
    }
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
                    return {
                        ...g,
                        grade: calculateSubGradesAverage(g.subGrades, g.maxGrade)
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
            // Count missing grades
            for (const mod of ue.modules) {
                missingGrades += mod.grades.filter(g => resolveGradeEntryValue(g) === null).length;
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
            if (moduleItem.grades.some(g => g.grade === null)) {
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
 * Format readable semester name
 */
export function formatSemesterName(
    cursus: string,
    filiere: string,
    groupe: string,
    semester: number
): string {
    return `Semestre ${semester} - ${cursus} ${filiere} ${groupe}`;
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
 * Determine whether a semester is locked (either manually or because its academic year has ended)
 */
export function isSemesterLocked(
    semester: { locked?: boolean; academicYear: string },
    referenceDate: Date = new Date()
): boolean {
    return Boolean(semester.locked) || isAcademicYearLocked(semester.academicYear, referenceDate);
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
        DE: "Devoir à la Maison",
        CC: "Contrôle Continu",
        CO: "Contrôle",
        CE: "Contrôle Final",
        TOEIC: "TOEIC",
        AUTRE: "Autre"
    };
    return labels[type] || type;
}

