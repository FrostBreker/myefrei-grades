import { GradeEntry, UE } from "./types";
import {
    calculateSemesterAverage,
    calculateUEAverage,
    isGradeEntryFilled,
    isSubGradeFilled,
    normalizeUEsWithSubGrades,
    resolveGradeEntryValue,
} from "./utils";

export interface TargetAverageResult {
    targetAverage: number;
    currentAverage: number | null;
    minPossibleAverage: number | null;
    maxPossibleAverage: number | null;
    missingGradesCount: number;
    status: "no_missing" | "already_guaranteed" | "achievable" | "impossible";
    requiredGradeOn20: number | null;
}

export interface UERecoveryTarget {
    ueId: string;
    ueCode: string;
    ueName: string;
    ects: number;
    currentAverage: number | null;
    missingGradesCount: number;
    requiredGradeOn20: number | null;
    status: "achievable" | "impossible" | "no_missing";
}

export interface CohortDistribution {
    name: string;
    otherAverages: number[];
    totalIncludingSelf: number;
    cohortAverage: number | null;
}

export interface CohortDistributionPayload {
    filiere: CohortDistribution | null;
    groupe: CohortDistribution | null;
}

export interface EstimatedRank {
    rank: number;
    total: number;
    topPercent: number;
}

export interface RankTargetPreset {
    id: string;
    label: string;
    targetRank: number;
    requiredAverage: number;
    requiredGradeOn20: number | null;
    status: "already_achieved" | "achievable" | "impossible" | "no_missing";
}

function isCountedUE(ue: UE): boolean {
    return !(ue.ects <= 0 && ue.coefficient <= 0);
}

function isGradeMissing(grade: GradeEntry): boolean {
    if (grade.maxGrade <= 0 || grade.coefficient <= 0) return false;
    return !isGradeEntryFilled(grade);
}

/**
 * Count missing grade entries in counted UEs (non-Hors UE).
 */
export function countMissingGrades(ues: UE[]): number {
    let count = 0;
    for (const ue of ues) {
        if (!isCountedUE(ue)) continue;
        for (const mod of ue.modules) {
            if (mod.coefficient <= 0) continue;
            for (const g of mod.grades) {
                if (isGradeMissing(g)) count++;
            }
        }
    }
    return count;
}

/**
 * Return a cloned UEs array where every missing grade (in counted UEs) is filled
 * with `gradeOn20` scaled to each evaluation's `maxGrade`.
 */
export function fillMissingGrades(ues: UE[], gradeOn20: number): UE[] {
    const clamped = Math.max(0, Math.min(20, gradeOn20));
    const draft: UE[] = structuredClone(ues);

    for (const ue of draft) {
        if (!isCountedUE(ue)) continue;
        for (const mod of ue.modules) {
            if (mod.coefficient <= 0) continue;
            for (const g of mod.grades) {
                if (!isGradeMissing(g)) continue;
                const scaled = Math.round(((clamped / 20) * g.maxGrade) * 100) / 100;
                if (g.subGrades && g.subGrades.length > 0) {
                    for (const sg of g.subGrades) {
                        if (!isSubGradeFilled(sg) && sg.maxGrade > 0 && sg.coefficient > 0) {
                            sg.grade = Math.round(((clamped / 20) * sg.maxGrade) * 100) / 100;
                        }
                    }
                } else {
                    g.grade = scaled;
                    delete g.status;
                }
            }
        }
    }

    return normalizeUEsWithSubGrades(draft);
}

/**
 * Compute the uniform grade (/20) required across all remaining empty evaluations
 * to reach `targetAverage` for the semester.
 */
export function computeRequiredGradeForTarget(
    ues: UE[],
    targetAverage: number
): TargetAverageResult {
    const clampedTarget = Math.max(0, Math.min(20, targetAverage));
    const { average: currentAverage } = calculateSemesterAverage(ues);
    const missingGradesCount = countMissingGrades(ues);

    if (missingGradesCount === 0) {
        return {
            targetAverage: clampedTarget,
            currentAverage,
            minPossibleAverage: currentAverage,
            maxPossibleAverage: currentAverage,
            missingGradesCount: 0,
            status: "no_missing",
            requiredGradeOn20: null,
        };
    }

    const minPossibleAverage = calculateSemesterAverage(fillMissingGrades(ues, 0)).average;
    const maxPossibleAverage = calculateSemesterAverage(fillMissingGrades(ues, 20)).average;

    if (minPossibleAverage === null || maxPossibleAverage === null) {
        return {
            targetAverage: clampedTarget,
            currentAverage,
            minPossibleAverage,
            maxPossibleAverage,
            missingGradesCount,
            status: "no_missing",
            requiredGradeOn20: null,
        };
    }

    if (minPossibleAverage >= clampedTarget) {
        return {
            targetAverage: clampedTarget,
            currentAverage,
            minPossibleAverage,
            maxPossibleAverage,
            missingGradesCount,
            status: "already_guaranteed",
            requiredGradeOn20: 0,
        };
    }

    if (maxPossibleAverage < clampedTarget) {
        return {
            targetAverage: clampedTarget,
            currentAverage,
            minPossibleAverage,
            maxPossibleAverage,
            missingGradesCount,
            status: "impossible",
            requiredGradeOn20: null,
        };
    }

    // Binary search on [0, 20] at 0.01 precision so rounding at module/UE/semester levels is exact
    let low = 0;
    let high = 2000; // hundredths of a point
    while (low < high) {
        const mid = Math.floor((low + high) / 2);
        const avg = calculateSemesterAverage(fillMissingGrades(ues, mid / 100)).average ?? 0;
        if (avg >= clampedTarget) {
            high = mid;
        } else {
            low = mid + 1;
        }
    }

    return {
        targetAverage: clampedTarget,
        currentAverage,
        minPossibleAverage,
        maxPossibleAverage,
        missingGradesCount,
        status: "achievable",
        requiredGradeOn20: Math.min(20, low / 100),
    };
}

/**
 * For each non-validated UE (< 10/20) that still has missing grades, compute
 * the uniform grade (/20) needed in that UE to reach 10/20 and unlock its ECTS.
 */
export function computeUERecoveryTargets(ues: UE[], target: number = 10): UERecoveryTarget[] {
    const results: UERecoveryTarget[] = [];

    for (const ue of ues) {
        if (!isCountedUE(ue)) continue;
        const currentAverage = calculateUEAverage(ue);
        if (currentAverage !== null && currentAverage >= target) continue;

        let missingGradesCount = 0;
        for (const mod of ue.modules) {
            if (mod.coefficient <= 0) continue;
            for (const g of mod.grades) {
                if (isGradeMissing(g)) missingGradesCount++;
            }
        }

        if (missingGradesCount === 0) {
            if (currentAverage !== null) {
                results.push({
                    ueId: ue.id,
                    ueCode: ue.code,
                    ueName: ue.name,
                    ects: ue.ects,
                    currentAverage,
                    missingGradesCount: 0,
                    requiredGradeOn20: null,
                    status: "no_missing",
                });
            }
            continue;
        }

        const evalWith = (gradeOn20: number): number => {
            const filled = fillMissingGrades([ue], gradeOn20)[0];
            return calculateUEAverage(filled) ?? 0;
        };

        const maxAvg = evalWith(20);
        if (maxAvg < target) {
            results.push({
                ueId: ue.id,
                ueCode: ue.code,
                ueName: ue.name,
                ects: ue.ects,
                currentAverage,
                missingGradesCount,
                requiredGradeOn20: null,
                status: "impossible",
            });
            continue;
        }

        let low = 0;
        let high = 2000;
        while (low < high) {
            const mid = Math.floor((low + high) / 2);
            if (evalWith(mid / 100) >= target) {
                high = mid;
            } else {
                low = mid + 1;
            }
        }

        results.push({
            ueId: ue.id,
            ueCode: ue.code,
            ueName: ue.name,
            ects: ue.ects,
            currentAverage,
            missingGradesCount,
            requiredGradeOn20: Math.min(20, low / 100),
            status: "achievable",
        });
    }

    return results;
}

/**
 * Estimate a student's rank given their simulated average and the sorted (desc)
 * averages of all OTHER eligible students in the cohort.
 */
export function estimateRankInCohort(
    simulatedAverage: number | null,
    distribution: CohortDistribution | null
): EstimatedRank | null {
    if (simulatedAverage === null || !distribution) return null;
    const higherCount = distribution.otherAverages.filter((avg) => avg > simulatedAverage).length;
    const total = distribution.otherAverages.length + 1;
    const rank = higherCount + 1;
    const topPercent = Math.max(1, Math.min(100, Math.round((rank / total) * 100)));
    return { rank, total, topPercent };
}

/**
 * Build clickable rank-target presets (Top 50%, Top 25%, Top 15%, Top 10 / Top 10%, Top 3)
 * with the required average and uniform grade on missing evaluations.
 */
export function computeRankTargetPresets(
    ues: UE[],
    distribution: CohortDistribution | null
): RankTargetPreset[] {
    if (!distribution || distribution.otherAverages.length < 3) return [];

    const total = distribution.otherAverages.length + 1;
    const { average: currentAverage } = calculateSemesterAverage(ues);

    const rawTargets: { id: string; label: string; targetRank: number }[] = [
        { id: "top50", label: "Top 50%", targetRank: Math.max(1, Math.floor(total * 0.5)) },
        { id: "top25", label: "Top 25%", targetRank: Math.max(1, Math.floor(total * 0.25)) },
        { id: "top15", label: "Top 15%", targetRank: Math.max(1, Math.floor(total * 0.15)) },
    ];

    if (total >= 20) {
        rawTargets.push({ id: "top10", label: "Top 10", targetRank: 10 });
    } else if (total >= 10) {
        rawTargets.push({ id: "top10p", label: "Top 10%", targetRank: Math.max(1, Math.floor(total * 0.1)) });
    }

    if (total >= 6) {
        rawTargets.push({ id: "top3", label: "Top 3", targetRank: 3 });
    }

    // Deduplicate identical targetRanks (for small cohorts)
    const seen = new Set<number>();
    const uniqueTargets = rawTargets.filter((t) => {
        if (seen.has(t.targetRank)) return false;
        seen.add(t.targetRank);
        return true;
    });

    return uniqueTargets.map((t) => {
        // To be at rank `targetRank`, we need at most `targetRank - 1` other students strictly above us
        const thresholdIndex = Math.min(distribution.otherAverages.length - 1, Math.max(0, t.targetRank - 1));
        const thresholdAverage = distribution.otherAverages[thresholdIndex] ?? 10;
        const requiredAverage = Math.min(20, Math.round(thresholdAverage * 100) / 100);

        const currentRank = estimateRankInCohort(currentAverage, distribution);
        if (currentRank && currentRank.rank <= t.targetRank) {
            return {
                ...t,
                requiredAverage,
                requiredGradeOn20: null,
                status: "already_achieved" as const,
            };
        }

        const calc = computeRequiredGradeForTarget(ues, requiredAverage);
        if (calc.status === "no_missing") {
            return {
                ...t,
                requiredAverage,
                requiredGradeOn20: null,
                status: "no_missing" as const,
            };
        }
        if (calc.status === "impossible") {
            return {
                ...t,
                requiredAverage,
                requiredGradeOn20: null,
                status: "impossible" as const,
            };
        }
        return {
            ...t,
            requiredAverage,
            requiredGradeOn20: calc.requiredGradeOn20 ?? 0,
            status: "achievable" as const,
        };
    });
}

/**
 * Count how many individual grades differ between two UE arrays (real vs simulated).
 */
export function countSimulatedDiffs(realUes: UE[], simulatedUes: UE[]): number {
    let diffs = 0;
    for (let u = 0; u < simulatedUes.length; u++) {
        const rUe = realUes[u];
        const sUe = simulatedUes[u];
        if (!rUe || !sUe) continue;
        for (let m = 0; m < sUe.modules.length; m++) {
            const rMod = rUe.modules[m];
            const sMod = sUe.modules[m];
            if (!rMod || !sMod) continue;
            for (let g = 0; g < sMod.grades.length; g++) {
                const rGrade = rMod.grades[g];
                const sGrade = sMod.grades[g];
                if (!rGrade || !sGrade) continue;
                if (
                    resolveGradeEntryValue(rGrade) !== resolveGradeEntryValue(sGrade) ||
                    (rGrade.status ?? null) !== (sGrade.status ?? null)
                ) {
                    diffs++;
                }
            }
        }
    }
    return diffs;
}
