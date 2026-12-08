import {ObjectId} from "mongodb";
import {UE} from "@lib/grades/types";
import {
    ObjectStatsDB,
    RankingDB,
    SubjectStatSummary,
    UEWithModulesStats,
    UserRankDB,
} from "@lib/stats/types";
import {calculateAverage, calculateMedian} from "@lib/stats/utils";
import {normalizeUECode} from "@lib/stats/ue_ranking";
import {normalizeModuleCode} from "@lib/stats/module_ranking";

type SubjectStatsLevel = "branch" | "groupe" | "filiere";

interface ComputeSubjectStatsOpts {
    ues: UE[];
    currentRankings: RankingDB | null;
    previousRankings: RankingDB | null;
    userId: ObjectId;
    groupName: string | null;
    type: SubjectStatsLevel;
    hasBranch: boolean;
}

function filterRankingsForLevel(
    rankings: UserRankDB[],
    groupName: string | null,
    type: SubjectStatsLevel,
    hasBranch: boolean
): UserRankDB[] {
    if (type === "filiere") {
        return rankings;
    }
    if (!groupName) {
        return [];
    }

    if (type === "branch") {
        return rankings.filter((r) => r.group === groupName);
    }

    // type === "groupe" (Spécialité)
    const dismissal = new Set<string>();
    for (const rank of rankings) {
        if (rank.group !== rank.spe) {
            dismissal.add(rank.spe);
        }
    }

    return rankings.filter((r) => {
        if (hasBranch || dismissal.has(r.spe)) {
            return r.spe === groupName;
        }
        return r.spe === r.group;
    });
}

function rankByAverage(students: UserRankDB[]): UserRankDB[] {
    return [...students]
        .sort((a, b) => b.average - a.average)
        .map((student, index) => ({
            ...student,
            rank: index + 1,
        }));
}

function buildSummaryFromObjectStats(
    meta: {
        id: string;
        code: string;
        name: string;
        ects?: number;
        coefficient?: number;
        userAverage: number | null;
    },
    currentObj: ObjectStatsDB | undefined,
    previousObj: ObjectStatsDB | undefined,
    userIdStr: string,
    groupName: string | null,
    type: SubjectStatsLevel,
    hasBranch: boolean
): SubjectStatSummary {
    if (!currentObj || !currentObj.studentRankings || currentObj.studentRankings.length === 0) {
        return {
            ...meta,
            groupAverage: null,
            median: null,
            min: null,
            max: null,
            userRank: null,
            userRankDelta: 0,
            numberOfStudents: 0,
            deltaFromAverage: null,
        };
    }

    const filteredCurrent = rankByAverage(
        filterRankingsForLevel(currentObj.studentRankings, groupName, type, hasBranch)
    );

    if (filteredCurrent.length === 0) {
        return {
            ...meta,
            groupAverage: null,
            median: null,
            min: null,
            max: null,
            userRank: null,
            userRankDelta: 0,
            numberOfStudents: 0,
            deltaFromAverage: null,
        };
    }

    const filteredPrevious = previousObj?.studentRankings
        ? rankByAverage(
            filterRankingsForLevel(previousObj.studentRankings, groupName, type, hasBranch)
        )
        : [];

    const averages = filteredCurrent.map((r) => r.average);
    const groupAverage = calculateAverage(averages);
    const median = calculateMedian(averages);
    const min = Math.min(...averages);
    const max = Math.max(...averages);

    const currentUserEntry = filteredCurrent.find((r) => r.userId.toString() === userIdStr);
    const previousUserEntry = filteredPrevious.find((r) => r.userId.toString() === userIdStr);

    const effectiveUserAvg =
        meta.userAverage !== null && meta.userAverage !== undefined
            ? meta.userAverage
            : currentUserEntry?.average ?? null;

    const userRank = currentUserEntry?.rank ?? null;
    const userRankDelta =
        userRank !== null && previousUserEntry ? previousUserEntry.rank - userRank : 0;

    const deltaFromAverage =
        effectiveUserAvg !== null && groupAverage !== null
            ? effectiveUserAvg - groupAverage
            : null;

    return {
        ...meta,
        userAverage: effectiveUserAvg,
        groupAverage,
        median,
        min,
        max,
        userRank,
        userRankDelta,
        numberOfStudents: filteredCurrent.length,
        deltaFromAverage,
    };
}

export function computeUEAndModuleStats(opts: ComputeSubjectStatsOpts): UEWithModulesStats[] {
    const {ues, currentRankings, previousRankings, userId, groupName, type, hasBranch} = opts;
    if (!ues || ues.length === 0) {
        return [];
    }

    const userIdStr = userId.toString();
    const currentUeMap = new Map<string, ObjectStatsDB>();
    const previousUeMap = new Map<string, ObjectStatsDB>();
    const currentModMap = new Map<string, ObjectStatsDB>();
    const previousModMap = new Map<string, ObjectStatsDB>();

    for (const item of currentRankings?.ue ?? []) {
        currentUeMap.set(item.code, item);
    }
    for (const item of previousRankings?.ue ?? []) {
        previousUeMap.set(item.code, item);
    }
    for (const item of currentRankings?.modules ?? []) {
        currentModMap.set(item.code, item);
    }
    for (const item of previousRankings?.modules ?? []) {
        previousModMap.set(item.code, item);
    }

    return ues.map((ue) => {
        const normUeCode = normalizeUECode(ue.code);
        const ueSummary = buildSummaryFromObjectStats(
            {
                id: ue.id,
                code: ue.code,
                name: ue.name,
                ects: ue.ects,
                coefficient: ue.coefficient,
                userAverage: ue.average ?? null,
            },
            currentUeMap.get(normUeCode),
            previousUeMap.get(normUeCode),
            userIdStr,
            groupName,
            type,
            hasBranch
        );

        const modules: SubjectStatSummary[] = ue.modules.map((mod) => {
            const normModKey = `${normUeCode}/-/${normalizeModuleCode(mod.code)}`;
            return buildSummaryFromObjectStats(
                {
                    id: mod.id,
                    code: mod.code,
                    name: mod.name,
                    coefficient: mod.coefficient,
                    userAverage: mod.average ?? null,
                },
                currentModMap.get(normModKey),
                previousModMap.get(normModKey),
                userIdStr,
                groupName,
                type,
                hasBranch
            );
        });

        return {
            ...ueSummary,
            modules,
        };
    });
}
