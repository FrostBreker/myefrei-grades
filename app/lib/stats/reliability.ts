import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { UserSemesterDB } from "@lib/grades/types";
import { calculateModuleAverage, isGradeEntryFilled, resolveGradeEntryValue } from "@lib/grades/utils";
import { UserRankingStatus } from "@lib/user/types";
import {
    CohortReliabilitySummary,
    MissingActiveGrade,
    ReliabilityStatus,
    UserReliabilityInfo
} from "@lib/stats/types";

export const ACTIVE_GRADE_MIN_RATIO = 0.25;
export const COMPLETION_MIN_RATIO = 0.7;
export const ANOMALY_FLAG_THRESHOLD = 50;

interface ActiveGradeMeta {
    key: string;
    ueCode: string;
    ueName: string;
    moduleCode: string;
    moduleName: string;
    gradeId: string;
    gradeName: string;
    filledCount: number;
    filledRatio: number;
}

export interface EvaluatedSemesterReliability {
    semester: UserSemesterDB;
    userId: string;
    status: ReliabilityStatus;
    isEligibleForRanking: boolean;
    completionRate: number;
    filledActiveGrades: number;
    totalActiveGrades: number;
    filledTotalGrades: number;
    totalTemplateGrades: number;
    minRequiredGrades: number;
    anomalyScore: number;
    reasons: string[];
    missingActiveGrades: MissingActiveGrade[];
}

export interface CohortReliabilityResult {
    eligibleSemesters: UserSemesterDB[];
    evaluations: Map<string, EvaluatedSemesterReliability>; // keyed by userId string
    summary: CohortReliabilitySummary;
}

/**
 * Build a stable key for a grade entry within a semester template.
 */
function buildGradeKey(ueCode: string, moduleCode: string, gradeId: string, gradeName: string): string {
    return `${ueCode}::${moduleCode}::${gradeId || gradeName}`;
}

/**
 * Extract all non-Hors-UE grade entries from a semester with their resolved values.
 */
function extractSemesterGrades(sem: UserSemesterDB) {
    const entries: {
        key: string;
        ueCode: string;
        ueName: string;
        moduleCode: string;
        moduleName: string;
        gradeId: string;
        gradeName: string;
        value: number | null;
        isFilled: boolean;
        maxGrade: number;
    }[] = [];

    for (const ue of sem.ues || []) {
        // Ignore "Hors UE" (0 ECTS and 0 coefficient)
        if (ue.ects <= 0 && ue.coefficient <= 0) continue;

        for (const mod of ue.modules || []) {
            for (const g of mod.grades || []) {
                const value = resolveGradeEntryValue(g);
                const isFilled = isGradeEntryFilled(g);
                entries.push({
                    key: buildGradeKey(ue.code, mod.code, g.id, g.name),
                    ueCode: ue.code,
                    ueName: ue.name,
                    moduleCode: mod.code,
                    moduleName: mod.name,
                    gradeId: g.id,
                    gradeName: g.name,
                    value,
                    isFilled,
                    maxGrade: g.maxGrade || 20,
                });
            }
        }
    }

    return entries;
}

/**
 * Compute mean and standard deviation for a numeric array.
 */
function computeMeanStd(values: number[]): { mean: number; std: number } {
    if (values.length === 0) return { mean: 0, std: 0 };
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
    return { mean, std: Math.sqrt(variance) };
}

/**
 * Fetch rankingStatus for a batch of userIds in a single DB query.
 */
export async function getUserModerationMap(
    userIds: (ObjectId | string)[]
): Promise<Map<string, UserRankingStatus>> {
    const map = new Map<string, UserRankingStatus>();
    if (userIds.length === 0) return map;

    const uniqueObjectIds = Array.from(
        new Set(userIds.map((id) => id.toString()))
    ).map((id) => new ObjectId(id));

    const client = await clientPromise;
    const db = client.db();

    const users = await db
        .collection("users")
        .find(
            { _id: { $in: uniqueObjectIds } },
            { projection: { _id: 1, rankingStatus: 1 } }
        )
        .toArray();

    for (const u of users) {
        const status = (u.rankingStatus as UserRankingStatus | undefined) ?? "normal";
        map.set(u._id.toString(), status);
    }

    return map;
}

/**
 * Evaluate reliability (completion + anti-cheat anomaly detection + admin moderation)
 * across a list of user semesters belonging to a filiere or cursus.
 */
export function evaluateCohortReliability(
    semesters: UserSemesterDB[],
    moderationMap: Map<string, UserRankingStatus>
): CohortReliabilityResult {
    const evaluations = new Map<string, EvaluatedSemesterReliability>();

    // Group by filiere + groupe so active grades are detected within the same curriculum template
    const groups = new Map<string, UserSemesterDB[]>();
    for (const sem of semesters) {
        const groupKey = `${sem.filiere}::${sem.groupe}`;
        const list = groups.get(groupKey) ?? [];
        list.push(sem);
        groups.set(groupKey, list);
    }

    let totalActiveGradesSum = 0;
    let totalMinRequiredSum = 0;
    let groupCount = 0;

    for (const [, groupSemesters] of groups) {
        groupCount++;
        const n = groupSemesters.length;

        // 1. Count how many students filled each grade entry
        const gradeStats = new Map<string, ActiveGradeMeta>();
        const extractedByUser = new Map<string, ReturnType<typeof extractSemesterGrades>>();

        for (const sem of groupSemesters) {
            const uid = sem.userId.toString();
            const entries = extractSemesterGrades(sem);
            extractedByUser.set(uid, entries);

            for (const entry of entries) {
                let meta = gradeStats.get(entry.key);
                if (!meta) {
                    meta = {
                        key: entry.key,
                        ueCode: entry.ueCode,
                        ueName: entry.ueName,
                        moduleCode: entry.moduleCode,
                        moduleName: entry.moduleName,
                        gradeId: entry.gradeId,
                        gradeName: entry.gradeName,
                        filledCount: 0,
                        filledRatio: 0,
                    };
                    gradeStats.set(entry.key, meta);
                }
                if (entry.isFilled) {
                    meta.filledCount++;
                }
            }
        }

        // Determine active (published) grades for this group
        const activeGrades: ActiveGradeMeta[] = [];
        for (const meta of gradeStats.values()) {
            meta.filledRatio = n > 0 ? meta.filledCount / n : 0;
            const isActive =
                n >= 3
                    ? meta.filledRatio >= ACTIVE_GRADE_MIN_RATIO && meta.filledCount >= 2
                    : meta.filledCount >= 1;
            if (isActive) {
                activeGrades.push(meta);
            }
        }
        activeGrades.sort((a, b) => b.filledRatio - a.filledRatio);

        const totalActiveGrades = activeGrades.length;
        const minRequiredGrades =
            totalActiveGrades === 0
                ? 0
                : totalActiveGrades <= 2
                    ? totalActiveGrades
                    : Math.max(2, Math.ceil(totalActiveGrades * COMPLETION_MIN_RATIO));

        totalActiveGradesSum += totalActiveGrades;
        totalMinRequiredSum += minRequiredGrades;

        // 2. Compute cohort distribution stats for anomaly detection (excluding admin-excluded users)
        const nonExcludedAverages: number[] = [];
        const moduleValues = new Map<string, number[]>();

        for (const sem of groupSemesters) {
            const uid = sem.userId.toString();
            if (moderationMap.get(uid) === "excluded") continue;
            if (sem.average !== null && sem.average !== undefined) {
                nonExcludedAverages.push(sem.average);
            }
            for (const ue of sem.ues || []) {
                if (ue.ects <= 0 && ue.coefficient <= 0) continue;
                for (const mod of ue.modules || []) {
                    const modAvg = calculateModuleAverage(mod);
                    if (modAvg !== null) {
                        const arr = moduleValues.get(mod.code) ?? [];
                        arr.push(modAvg);
                        moduleValues.set(mod.code, arr);
                    }
                }
            }
        }

        const cohortAvgStats = computeMeanStd(nonExcludedAverages);
        const moduleDistStats = new Map<string, { mean: number; std: number; count: number }>();
        for (const [code, vals] of moduleValues) {
            const { mean, std } = computeMeanStd(vals);
            moduleDistStats.set(code, { mean, std, count: vals.length });
        }

        // 3. Evaluate each student in the group
        for (const sem of groupSemesters) {
            const uid = sem.userId.toString();
            const adminStatus = moderationMap.get(uid) ?? "normal";
            const entries = extractedByUser.get(uid) ?? [];

            const filledEntries = entries.filter((e) => e.isFilled);
            const numericEntries = entries.filter((e) => e.value !== null);
            const filledKeys = new Set(filledEntries.map((e) => e.key));

            let filledActiveGrades = 0;
            const missingActiveGrades: MissingActiveGrade[] = [];
            for (const ag of activeGrades) {
                if (filledKeys.has(ag.key)) {
                    filledActiveGrades++;
                } else {
                    missingActiveGrades.push({
                        ueCode: ag.ueCode,
                        ueName: ag.ueName,
                        moduleCode: ag.moduleCode,
                        moduleName: ag.moduleName,
                        gradeId: ag.gradeId,
                        gradeName: ag.gradeName,
                        filledRatio: Math.round(ag.filledRatio * 100) / 100,
                    });
                }
            }

            const completionRate =
                totalActiveGrades > 0
                    ? Math.round((filledActiveGrades / totalActiveGrades) * 100)
                    : 100;

            // Compute anomaly score (0..100)
            let anomalyScore = 0;
            const anomalyReasons: string[] = [];

            // Rule 1: Out-of-range grades
            const hasImpossibleGrade = numericEntries.some(
                (e) => e.value !== null && (e.value < 0 || e.value > e.maxGrade)
            );
            if (hasImpossibleGrade) {
                anomalyScore += 100;
                anomalyReasons.push("Note hors bornes détectée");
            }

            // Rule 2: Near-perfect overall average across multiple evaluations
            if (
                numericEntries.length >= 4 &&
                sem.average !== null &&
                sem.average !== undefined &&
                sem.average >= 19.8
            ) {
                anomalyScore += 60;
                anomalyReasons.push(
                    `Moyenne anormalement parfaite (${sem.average.toFixed(2)}/20 sur ${numericEntries.length} notes)`
                );
            }

            // Rule 3: High ratio of exact 20/20 grades
            if (numericEntries.length >= 6) {
                const perfectCount = numericEntries.filter(
                    (e) => e.value !== null && e.maxGrade > 0 && e.value / e.maxGrade >= 0.999
                ).length;
                const perfectRatio = perfectCount / numericEntries.length;
                if (perfectRatio >= 0.75) {
                    anomalyScore += 45;
                    anomalyReasons.push(
                        `${perfectCount}/${numericEntries.length} notes exactement à 20/20`
                    );
                }
            }

            // Rule 4: Statistical outlier vs cohort (>= 6 peers)
            if (
                nonExcludedAverages.length >= 6 &&
                sem.average !== null &&
                sem.average !== undefined &&
                sem.average >= 18.0
            ) {
                const effectiveStd = Math.max(cohortAvgStats.std, 0.5);
                const zScore = (sem.average - cohortAvgStats.mean) / effectiveStd;
                if (zScore >= 3.2) {
                    anomalyScore += 40;
                    anomalyReasons.push(
                        `Écart extrême par rapport à la promo (+${zScore.toFixed(1)}σ)`
                    );
                }
            }

            // Rule 5: Per-module extreme outliers (>= 4 modules above +3.0σ)
            let outlierModulesCount = 0;
            for (const ue of sem.ues || []) {
                if (ue.ects <= 0 && ue.coefficient <= 0) continue;
                for (const mod of ue.modules || []) {
                    const modAvg = calculateModuleAverage(mod);
                    const dist = moduleDistStats.get(mod.code);
                    if (modAvg !== null && dist && dist.count >= 6 && modAvg >= 18.5) {
                        const effectiveStd = Math.max(dist.std, 0.5);
                        if ((modAvg - dist.mean) / effectiveStd >= 3.0) {
                            outlierModulesCount++;
                        }
                    }
                }
            }
            if (outlierModulesCount >= 4) {
                anomalyScore += 35;
                anomalyReasons.push(
                    `Moyennes extrêmes sur ${outlierModulesCount} matières différentes`
                );
            }

            anomalyScore = Math.min(100, anomalyScore);

            // Determine final status
            const reasons: string[] = [];
            let status: ReliabilityStatus = "eligible";
            let isEligibleForRanking = true;

            if (adminStatus === "excluded") {
                status = "excluded";
                isEligibleForRanking = false;
                reasons.push("Exclu du classement par un administrateur.");
            } else if (adminStatus !== "verified" && anomalyScore >= ANOMALY_FLAG_THRESHOLD) {
                status = "flagged";
                isEligibleForRanking = false;
                reasons.push(...anomalyReasons);
            } else if (filledActiveGrades < minRequiredGrades) {
                status = "incomplete";
                isEligibleForRanking = false;
                reasons.push(
                    `Tu as saisi ${filledActiveGrades}/${totalActiveGrades} notes publiées dans ta promo (minimum requis : ${minRequiredGrades}).`
                );
            } else if (adminStatus === "verified") {
                status = "verified";
                isEligibleForRanking = true;
            } else {
                status = "eligible";
                isEligibleForRanking = true;
            }

            // Keep anomalyReasons visible even if incomplete so admins can see them
            if (status === "incomplete" && anomalyReasons.length > 0) {
                reasons.push(...anomalyReasons);
            }

            evaluations.set(uid, {
                semester: sem,
                userId: uid,
                status,
                isEligibleForRanking,
                completionRate,
                filledActiveGrades,
                totalActiveGrades,
                filledTotalGrades: filledEntries.length,
                totalTemplateGrades: entries.length,
                minRequiredGrades,
                anomalyScore,
                reasons,
                missingActiveGrades,
            });
        }
    }

    let eligibleSemesters: UserSemesterDB[] = [];
    let excludedIncompleteCount = 0;
    let excludedSuspiciousCount = 0;
    let excludedAdminCount = 0;

    for (const ev of evaluations.values()) {
        if (ev.isEligibleForRanking) {
            eligibleSemesters.push(ev.semester);
        } else if (ev.status === "incomplete") {
            excludedIncompleteCount++;
        } else if (ev.status === "flagged") {
            excludedSuspiciousCount++;
        } else if (ev.status === "excluded") {
            excludedAdminCount++;
        }
    }

    // Safety fallback: if nobody met completion threshold (very rare edge case),
    // include non-excluded & non-flagged semesters so the leaderboard never breaks completely.
    if (eligibleSemesters.length === 0) {
        eligibleSemesters = Array.from(evaluations.values())
            .filter((ev) => ev.status !== "excluded" && ev.status !== "flagged")
            .map((ev) => ev.semester);
    }

    const summary: CohortReliabilitySummary = {
        eligibleCount: eligibleSemesters.length,
        excludedIncompleteCount,
        excludedSuspiciousCount,
        excludedAdminCount,
        totalWithGradesCount: semesters.length,
        activeGradesCount: groupCount > 0 ? Math.round(totalActiveGradesSum / groupCount) : 0,
        minRequiredGrades: groupCount > 0 ? Math.round(totalMinRequiredSum / groupCount) : 0,
    };

    return {
        eligibleSemesters,
        evaluations,
        summary,
    };
}

/**
 * Helper to estimate what rank a user would get if they were included in a list of ranked averages.
 */
export function estimateRankFromAverages(
    userAverage: number | null | undefined,
    eligibleAverages: number[]
): { rank: number; total: number } | null {
    if (userAverage === null || userAverage === undefined) return null;
    const higherCount = eligibleAverages.filter((avg) => avg > userAverage).length;
    return {
        rank: higherCount + 1,
        total: eligibleAverages.length + 1,
    };
}

/**
 * Build a UserReliabilityInfo payload for the frontend from an EvaluatedSemesterReliability.
 */
export function toUserReliabilityInfo(
    ev: EvaluatedSemesterReliability,
    estimatedRankIfIncluded?: UserReliabilityInfo["estimatedRankIfIncluded"]
): UserReliabilityInfo {
    return {
        status: ev.status,
        completionRate: ev.completionRate,
        filledActiveGrades: ev.filledActiveGrades,
        totalActiveGrades: ev.totalActiveGrades,
        filledTotalGrades: ev.filledTotalGrades,
        totalTemplateGrades: ev.totalTemplateGrades,
        minRequiredGrades: ev.minRequiredGrades,
        anomalyScore: ev.anomalyScore,
        reasons: ev.reasons,
        missingActiveGrades: ev.missingActiveGrades,
        estimatedRankIfIncluded,
    };
}
