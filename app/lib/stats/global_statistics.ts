import {PlottingData, RankingDB, UserGraphData, UserGroupGraphData, UserStats} from "@lib/stats/types";
import clientPromise from "@lib/mongodb";
import {Document, ObjectId, WithId} from "mongodb";
import {UserSemesterDB} from "@lib/grades/types";
import {GetUserSemesterByUserId, GetUsersSemester} from "@lib/userSemesters/users";
import {FetchStatisticsOPTS, FetchStatisticsUserOPTS} from "@lib/types";
import {calculateAverage, calculateMedian, getAveragesArray} from "@lib/stats/utils";
import {calculateGroupRankings} from "@lib/stats/group_rankings";
import {calculateStudentRankings} from "@lib/stats/user_ranking";
import {calculateUEStats} from "@lib/stats/ue_ranking";
import {calculateModuleStats} from "@lib/stats/module_ranking";
import {CalculateUserGroupGraphStats, CalculateUserGroupStats} from "@lib/stats/group_stats";
import {computeUEAndModuleStats} from "@lib/stats/subject_stats";
import {
    estimateRankFromAverages,
    evaluateCohortReliability,
    getUserModerationMap,
    toUserReliabilityInfo
} from "@lib/stats/reliability";

const GRADES_STATS_COLLECTION = 'gradesStats';

interface rankingData {
    lastRanking: RankingDB | null;
    previousRanking: RankingDB | null;
}

// Get the last global statistics for the given name. If there are no statistics, return null.
async function getLastGlobalStatistics(fetchOpts: FetchStatisticsOPTS): Promise<rankingData | null> {
    const client = await clientPromise;
    const db = client.db();

    const documents = db.collection(GRADES_STATS_COLLECTION).find({
        name: fetchOpts.name,
        semester: fetchOpts.semester,
        academicYear: fetchOpts.academicYear,
    }, {
        sort: {date: -1}, // Sort by date descending to get the latest entry
        limit: 2 // Limit to 2 document
    });

    if (!documents) {
        return null
    }

    const s = await documents.toArray();
    const lastRanking = s[0] as WithId<Document> | undefined;
    const previousRanking = s[1] as WithId<Document> | undefined;
    const rankingData: rankingData = {
        lastRanking: null,
        previousRanking: null,
    }

    if (lastRanking) {
        lastRanking.date = new Date(lastRanking.date);
        rankingData.lastRanking = lastRanking as RankingDB | null;
    }

    if (previousRanking) {
        previousRanking.date = new Date(previousRanking.date);
        rankingData.previousRanking = previousRanking as RankingDB | null;
    }


    return rankingData;
}

// Get all global statistics for the given name, semester and academic year. If there are no statistics, return null.
export async function getAllGlobalStatistics(fetchOpts: FetchStatisticsOPTS): Promise<RankingDB[] | null> {
    const client = await clientPromise;
    const db = client.db();

    const documents = db.collection(GRADES_STATS_COLLECTION).find(
        {
            name: fetchOpts.name,
            semester: fetchOpts.semester,
            academicYear: fetchOpts.academicYear,
        },
        {
            projection: { ue: 0, modules: 0 },
            sort: { date: 1 },
        }
    );

    if (!documents) {
        return null
    }

    const rankings = await documents.toArray() as WithId<Document>[];
    if (rankings.length === 0) {
        return null;
    }

    return rankings.map(ranking => {
        ranking.date = new Date(ranking.date);
        return ranking as RankingDB;
    });
}

// Update the global statistics for the given name. If there are existing statistics for the same day, update them. Otherwise, insert a new document.
export async function UpdateLastGlobalStatistics(fetchOpts: FetchStatisticsOPTS, ranking: RankingDB): Promise<void> {
    const existingStats = await getLastGlobalStatistics(fetchOpts);
    const lastStats = existingStats?.lastRanking;
    // Only update if the date is in the same day or if there are no existing stats
    if (lastStats) {
        const existingDate = new Date(lastStats.date);
        const now = new Date();

        if (
            existingDate.getFullYear() === now.getFullYear() &&
            existingDate.getMonth() === now.getMonth() &&
            existingDate.getDate() === now.getDate()
        ) {
            // Same day, update the existing document
            await updateGlobalStatistics(lastStats._id, fetchOpts, ranking);
            return;
        }
    }

    // Different day or no existing stats, insert a new document
    await insertGlobalStatistics(ranking);
}

// Update the existing document for the given name
async function updateGlobalStatistics(_id: ObjectId, fetchOpts: FetchStatisticsOPTS, ranking: RankingDB): Promise<void> {
    const client = await clientPromise;
    const db = client.db();

    // Exclude _id from the update to avoid modifying the immutable field
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const {_id: _, ...rankingWithoutId} = ranking;

    await db.collection(GRADES_STATS_COLLECTION).updateOne(
        {
            _id: _id,
            name: fetchOpts.name,
            semester: fetchOpts.semester,
            academicYear: fetchOpts.academicYear,
        },
        {$set: {...rankingWithoutId, date: new Date()}}
    );
}

// Insert a new document for the given ranking
async function insertGlobalStatistics(ranking: RankingDB): Promise<void> {
    const client = await clientPromise;
    const db = client.db();

    await db.collection(GRADES_STATS_COLLECTION).insertOne({
        ...ranking,
        date: new Date(),
    });
}

// Construct the global statistics document for the given name, semester and academic year
export async function ConstructGlobalStatisticsDocument(fetchOpts: FetchStatisticsOPTS): Promise<RankingDB | null> {
    const {name, semester, academicYear, isCursus} = fetchOpts;
    if (!name || !semester || !academicYear) {
        return null;
    }

    // Retrieve all users semester matching the criteria
    const usersSemester: UserSemesterDB[] | null = await GetUsersSemester(fetchOpts);
    if (!usersSemester || usersSemester.length === 0) {
        return null;
    }

    // Filter out semesters without averages
    const validSemesters = usersSemester.filter(sem => sem.average !== null && sem.average !== undefined);
    if (validSemesters.length === 0) {
        return null;
    }

    // Apply reliability filtering (active grade completion + anomaly detection + admin moderation)
    const moderationMap = await getUserModerationMap(validSemesters.map(sem => sem.userId));
    const reliabilityResult = evaluateCohortReliability(validSemesters, moderationMap);
    const rankedSemesters = reliabilityResult.eligibleSemesters;
    if (rankedSemesters.length === 0) {
        return null;
    }

    // Get averages for all eligible semesters
    const averages: number[] = getAveragesArray(rankedSemesters);
    if (averages.length === 0) {
        return null;
    }

    // Calculate all statistics
    const average = calculateAverage(averages);
    const median = calculateMedian(averages);
    const min = Math.min(...averages);
    const max = Math.max(...averages);
    const numberOfStudents = averages.length;

    // Calculate group, student, UE, and module rankings in parallel
    const [groupRankings, studentRankings, ueStats, moduleStats] = await Promise.all([
        calculateGroupRankings(rankedSemesters, isCursus),
        calculateStudentRankings(rankedSemesters, isCursus),
        !isCursus ? calculateUEStats(rankedSemesters) : Promise.resolve(null),
        !isCursus ? calculateModuleStats(rankedSemesters) : Promise.resolve(null),
    ]);

    if (groupRankings === null || studentRankings === null) {
        return null;
    }

    if (!isCursus && (ueStats === null || moduleStats === null)) {
        return null;
    }

    // Construct the ranking document
    return {
        _id: new ObjectId(),
        date: new Date(),
        semester,
        academicYear,
        name,
        average,
        median: median,
        min: min,
        max: max,
        numberOfStudents: numberOfStudents,
        groupRankings: groupRankings,
        studentRankings: studentRankings,
        ue: ueStats ?? [],
        modules: moduleStats ?? [],
        reliabilitySummary: reliabilityResult.summary,
    };
}

// Get the global statistics for a given name, semester and academic year. If there are no statistics, return null.
export async function GetGlobalStatistics(fetchOpts: FetchStatisticsUserOPTS): Promise<UserStats | null> {
    const {semester, academicYear, userId, includeLeaderboards = true} = fetchOpts;
    if (!userId || !semester || !academicYear) {
        return null;
    }

    const userSemester: UserSemesterDB | null = await GetUserSemesterByUserId(fetchOpts);
    if (!userSemester) {
        return null;
    }

    const [overallGlobalStats, speGlobalStats, filiereSemesters] = await Promise.all([
        getLastGlobalStatistics({
            name: userSemester.cursus,
            semester,
            academicYear,
            isCursus: true,
        }),
        getLastGlobalStatistics({
            name: userSemester.filiere,
            semester,
            academicYear,
            isCursus: false,
        }),
        GetUsersSemester({
            name: userSemester.filiere,
            semester,
            academicYear,
            isCursus: false,
        }),
    ]);

    if (!overallGlobalStats || !overallGlobalStats.lastRanking) {
        return null;
    }

    if (!speGlobalStats || !speGlobalStats.lastRanking) {
        return null;
    }

    const hasBranch = userSemester.branch !== "" && userSemester.branch !== null && userSemester.branch !== undefined;
    const branchGroupName = hasBranch ? userSemester.branch : userSemester.groupe;
    const branchType = hasBranch ? 'branch' : 'groupe';

    const validFiliereSemesters = (filiereSemesters ?? []).filter(
        (s) => s.average !== null && s.average !== undefined
    );
    const cohortForEval = validFiliereSemesters.some(
        (s) => s.userId.toString() === userId.toString()
    )
        ? validFiliereSemesters
        : [...validFiliereSemesters, userSemester];

    const [branchStats, groupStats, speStats, cursusStats, moderationMap] = await Promise.all([
        CalculateUserGroupStats({
            groupName: branchGroupName,
            type: branchType,
            previousRankings: speGlobalStats.previousRanking,
            currentRankings: speGlobalStats.lastRanking,
            userId: userId,
            hasBranch: true,
            includeLeaderboards,
        }),
        CalculateUserGroupStats({
            groupName: userSemester.groupe ?? null,
            type: 'groupe',
            previousRankings: speGlobalStats.previousRanking,
            currentRankings: speGlobalStats.lastRanking,
            userId: userId,
            hasBranch,
            includeLeaderboards,
        }),
        CalculateUserGroupStats({
            groupName: userSemester.filiere,
            type: 'filiere',
            previousRankings: speGlobalStats.previousRanking,
            currentRankings: speGlobalStats.lastRanking,
            userId: userId,
            hasBranch,
            includeLeaderboards,
        }),
        CalculateUserGroupStats({
            groupName: userSemester.cursus,
            type: 'cursus',
            previousRankings: overallGlobalStats.previousRanking,
            currentRankings: overallGlobalStats.lastRanking,
            userId: userId,
            hasBranch,
            includeLeaderboards,
        }),
        getUserModerationMap(cohortForEval.map((s) => s.userId)),
    ]);

    if (branchStats) {
        branchStats.ueStats = computeUEAndModuleStats({
            ues: userSemester.ues,
            currentRankings: speGlobalStats.lastRanking,
            previousRankings: speGlobalStats.previousRanking,
            userId,
            groupName: branchGroupName ?? null,
            type: branchType,
            hasBranch: true,
        });
    }

    if (groupStats) {
        groupStats.ueStats = computeUEAndModuleStats({
            ues: userSemester.ues,
            currentRankings: speGlobalStats.lastRanking,
            previousRankings: speGlobalStats.previousRanking,
            userId,
            groupName: userSemester.groupe ?? null,
            type: 'groupe',
            hasBranch,
        });
    }

    if (speStats) {
        speStats.ueStats = computeUEAndModuleStats({
            ues: userSemester.ues,
            currentRankings: speGlobalStats.lastRanking,
            previousRankings: speGlobalStats.previousRanking,
            userId,
            groupName: userSemester.filiere,
            type: 'filiere',
            hasBranch,
        });
    }

    const cohortEval = evaluateCohortReliability(cohortForEval, moderationMap);
    const userEval = cohortEval.evaluations.get(userId.toString());

    let userReliability = undefined;
    if (userEval) {
        let estimatedRankIfIncluded = undefined;
        if (!userEval.isEligibleForRanking && userSemester.average !== null && userSemester.average !== undefined) {
            const speRanks = speGlobalStats.lastRanking.studentRankings;
            const branchAverages = hasBranch
                ? speRanks.filter((r) => r.group === branchGroupName).map((r) => r.average)
                : [];
            const groupAverages = speRanks
                .filter((r) => r.spe === userSemester.groupe)
                .map((r) => r.average);
            const speAverages = speRanks.map((r) => r.average);
            const overallAverages = overallGlobalStats.lastRanking.studentRankings.map((r) => r.average);

            estimatedRankIfIncluded = {
                branch: hasBranch ? estimateRankFromAverages(userSemester.average, branchAverages) : null,
                group: estimateRankFromAverages(userSemester.average, groupAverages),
                spe: estimateRankFromAverages(userSemester.average, speAverages),
                overall: estimateRankFromAverages(userSemester.average, overallAverages),
            };
        }
        userReliability = toUserReliabilityInfo(userEval, estimatedRankIfIncluded);
    }

    return {
        userId: userId.toString(),
        semester,
        userAverageDirect: userSemester.average ?? null,
        branch: branchStats,
        group: groupStats,
        spe: speStats,
        overall: cursusStats,
        reliability: userReliability,
        cohortReliability: speGlobalStats.lastRanking.reliabilitySummary ?? cohortEval.summary,
    }
}

// Get the global statistics for plotting the evolution of a user's average over time. If there are no statistics, return null.
export async function GetGlobalStatisticsEvolution(fetchOpts: FetchStatisticsUserOPTS): Promise<UserGraphData | null> {
    const {semester, academicYear, userId} = fetchOpts;
    if (!userId || !semester || !academicYear) {
        return null;
    }

    const userSemester: UserSemesterDB | null = await GetUserSemesterByUserId(fetchOpts);
    if (!userSemester) {
        return null;
    }

    const [globalStatsFiliere, globalStatsCursus] = await Promise.all([
        getAllGlobalStatistics({
            name: userSemester.filiere,
            semester,
            academicYear,
            isCursus: false,
        }),
        getAllGlobalStatistics({
            name: userSemester.cursus,
            semester,
            academicYear,
            isCursus: true,
        }),
    ]);

    const xAxisTime: Date[] = globalStatsFiliere ? globalStatsFiliere.map(stats => stats.date) : [];
    const userAverage: PlottingData = constructUserAverageEvolutionData(globalStatsFiliere, userId.toString());

    const branchGraphData: UserGroupGraphData | null = CalculateUserGroupGraphStats({
        groupName: userSemester.branch !== "" && userSemester.branch !== null && userSemester.branch !== undefined ? userSemester.branch : userSemester.groupe,
        type: userSemester.branch !== "" && userSemester.branch !== null && userSemester.branch !== undefined ? 'branch' : 'groupe',
        rankings: globalStatsFiliere ?? [],
        userId: userId,
        hasBranch: true
    });

    const groupGraphData: UserGroupGraphData | null = CalculateUserGroupGraphStats({
        groupName: userSemester.groupe ?? null,
        type: 'groupe',
        rankings: globalStatsFiliere ?? [],
        userId: userId,
        hasBranch: userSemester.branch !== "" && userSemester.branch !== null && userSemester.branch !== undefined
    });

    const speGraphData: UserGroupGraphData | null = CalculateUserGroupGraphStats({
        groupName: userSemester.filiere,
        type: 'filiere',
        rankings: globalStatsFiliere ?? [],
        userId: userId,
        hasBranch: userSemester.branch !== "" && userSemester.branch !== null && userSemester.branch !== undefined
    });

    const cursusGraphData: UserGroupGraphData | null = CalculateUserGroupGraphStats({
        groupName: userSemester.cursus,
        type: 'cursus',
        rankings: globalStatsCursus ?? [],
        userId: userId,
        hasBranch: userSemester.branch !== "" && userSemester.branch !== null && userSemester.branch !== undefined
    });

    return {
        userId: userId.toString(),
        semester,
        xAxis: xAxisTime,
        userAverage,
        branch: branchGraphData,
        group: groupGraphData,
        spe: speGraphData,
        overall: cursusGraphData,
    }
}

// Construct the plotting data for the user's average evolution over time
function constructUserAverageEvolutionData(globalStats: RankingDB[] | null, userId: string): PlottingData {
    if (!globalStats) {
        return {
            label: '',
            data: [],
        }
    }

    const data = globalStats.map((stats): number => {
        const userRank = stats.studentRankings.find(ranking => ranking.userId.toString() === userId.toString());
        return userRank ? userRank.average : 0;
    });

    const label = globalStats.length > 0 ? globalStats[0].date.toISOString() : '';

    return {
        label,
        data,
    }
}