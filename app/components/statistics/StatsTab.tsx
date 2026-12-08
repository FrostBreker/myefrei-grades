import React from 'react';
import {UserGraphData, UserGroupStats} from "@lib/stats/types";
import {UE} from "@lib/grades/types";
import {UEList} from "@components/statistics/ModulesList";
import {SubjectComparisonChart} from "@components/statistics/SubjectComparisonChart";
import StatsLeaderboard from "@components/statistics/StatsLeaderboard";
import UserStatsHeader from "@components/statistics/UserStatsHeader";
import StatsGraph from "@components/statistics/StatsGraph";

interface StatsTabProps {
    stats: UserGroupStats | null
    level: 'branch' | 'spe' | 'filiere' | 'cursus'
    semesterId: string
    ues: UE[]
    graph: UserGraphData | null
    currentUserId?: string
    semester?: number
    academicYear?: string
    userAverageDirect?: number | null
}

function StatsTab({stats, level, semesterId, ues, graph, currentUserId, semester, academicYear, userAverageDirect}: StatsTabProps) {
    let type: "branch" | "group" | "spe" | "overall";
    switch (level) {
        case "branch":
            type = "branch";
            break;
        case "spe":
            type = "group";
            break;
        case "filiere":
            type = "spe";
            break;
        case "cursus":
            type = "overall";
            break;
    }
    return (
        <div className="space-y-4">
            <UserStatsHeader stats={stats} level={level} userAverageDirect={userAverageDirect} />
            <StatsGraph graphData={graph} type={type} />
            {level !== "cursus" && stats?.ueStats && stats.ueStats.length > 0 && (
                <SubjectComparisonChart ueStats={stats.ueStats}/>
            )}
            <StatsLeaderboard
                stats={stats}
                currentUserId={currentUserId}
                semester={semester}
                academicYear={academicYear}
            />
            {level !== "cursus" && <UEList ues={ues} ueStats={stats?.ueStats} semesterId={semesterId}/>}
        </div>
    );
}

export default StatsTab;