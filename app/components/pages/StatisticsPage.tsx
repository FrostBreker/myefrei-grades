import {Fragment, Suspense} from "react";
import {BarChart3, Target} from "lucide-react";
import {StatisticsSemesterSelector, StatisticsSemesterSelectorFallbackSkeleton} from "@components/statistics/SemesterSelector";
import {redirect} from "next/navigation";
import {UserGraphData, UserStats} from "@lib/stats/types";
import {UserDB} from "@lib/user/types";
import {GetGlobalStatistics, GetGlobalStatisticsEvolution} from "@lib/stats/global_statistics";
import {getUserSemesters} from "@lib/grades/semesterService";
import {UE, UserSemester} from "@lib/grades/types";
import {getDisplaySemesterLabel, getDisplaySemesterShortLabel, getLatestActiveSemester} from "@lib/grades/utils";
import {Card, CardContent} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import Link from "next/link";
import {Tabs, TabsContent, TabsList, TabsTrigger} from "@/components/ui/tabs";
import {Badge} from "@/components/ui/badge";
import {TrendIndicator} from "@components/statistics/ComparisonIndicator";
import StatsTab from "@components/statistics/StatsTab";
import {ObjectId} from "mongodb";
import {SkeletonUserStatsHeader} from "@components/statistics/UserStatsHeader";
import {SkeletonStatsGraph} from "@components/statistics/StatsGraph";
import {SkeletonLeaderboardStats} from "@components/statistics/StatsLeaderboard";
import {SkeletonUEList} from "@components/statistics/ModulesList";
import {ReliabilityBanner} from "@components/statistics/ReliabilityBanner";
import {MultiSemesterEvolutionChart, SemesterTimelinePoint} from "@components/statistics/MultiSemesterEvolutionChart";

export type UserSemestersFormated = {
    _id: string;
    name: string;
    semester: number;
    academicYear: string;
}
// Format semesters for dropdown selector with readable names (e.g. "Semestre 3 - P2 PMP (2026-2027)")
const formattedSemesters = (semesters: UserSemester[]): UserSemestersFormated[] => {
    return semesters.map(sem => ({
        _id: sem._id.toString(),
        name: `${getDisplaySemesterLabel(sem.filiere, sem.semester)} - ${sem.filiere} ${sem.groupe} (${sem.academicYear})`,
        semester: sem.semester,
        academicYear: sem.academicYear,
    }));
}

// Retrieve UEs for a given semester
function getUEs(semester: UserSemester): { ues: UE[] } {
    return {
        ues: semester.ues,
    }
}

// Content to show when stats are unavailable (e.g. semester not supported or error loading stats)
function UnAvailableStatsContent() {
    return (
        <Card>
            <CardContent className="p-8 text-center">
                <BarChart3 className="h-12 w-12 mx-auto mb-4 text-muted-foreground"/>
                <h3 className="text-lg font-bold mb-2">Statistiques indisponibles</h3>
                <p className="text-muted-foreground mb-4">Ce semestre n&apos;est pas encore pris en charge ou il y a eu une erreur lors du chargement des statistiques.</p>
                <Link href={"/grades"} className={"cursor-pointer"}>
                    <Button className={"cursor-pointer"} variant="outline">Retour à mes notes</Button>
                </Link>
            </CardContent>
        </Card>
    );
}

interface StatisticsPageProps {
    semesterId: string;
    user: UserDB;
}

// Main page component for statistics, server-side rendered to fetch user semesters and stats before rendering
export default async function StatisticsPage({semesterId, user}: StatisticsPageProps) {
    // Get semesters server-side
    const userSemesters: UserSemester[] = await getUserSemesters(user._id.toString());
    const semesters: UserSemestersFormated[] = formattedSemesters(userSemesters);
    // If no semesters, redirect to setup/grades
    if (semesters.length === 0) {
        redirect("/grades");
    }

    // Determine which semester to show stats for based on query param, or default to most recent semester
    let currentSemester: UserSemestersFormated;
    if (semesterId) {
        const foundSemester = semesters.find(sem => sem._id.toString() === semesterId);
        if (foundSemester) {
            currentSemester = foundSemester;
        } else {
            redirect("/grades");
        }
    } else {
        currentSemester = getLatestActiveSemester(semesters) ?? semesters[0];
    }

    const originalSemester = userSemesters.find(sem => sem._id.toString() === currentSemester._id);
    const ues: UE[] = originalSemester ? getUEs(originalSemester).ues : [];

    const timelinePoints: SemesterTimelinePoint[] = [...userSemesters]
        .filter((sem): sem is UserSemester & { average: number } => sem.average !== null && !Number.isNaN(sem.average))
        .sort((a, b) => {
            const yearCmp = a.academicYear.localeCompare(b.academicYear);
            if (yearCmp !== 0) return yearCmp;
            return a.semester - b.semester;
        })
        .map((sem) => ({
            id: sem._id.toString(),
            shortLabel: `${getDisplaySemesterShortLabel(sem.filiere, sem.semester)} (${sem.filiere})`,
            fullLabel: getDisplaySemesterLabel(sem.filiere, sem.semester),
            filiere: `${sem.filiere} ${sem.groupe}`,
            academicYear: sem.academicYear,
            average: Number(sem.average.toFixed(2)),
            ectsObtained: sem.ectsObtained ?? 0,
            totalECTS: sem.totalECTS ?? 0,
            isCurrent: sem._id.toString() === currentSemester._id,
        }));


    return (
        <div className="min-h-screen bg-background py-4 md:py-8">
            <div className="px-3 md:px-4 max-w-7xl mx-auto space-y-6">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl md:text-4xl font-bold flex items-center gap-3">
                            <BarChart3 className="h-6 w-6 md:h-8 md:w-8 text-primary"/>
                            Statistiques
                        </h1>
                        <p className="text-sm md:text-base text-muted-foreground mt-1">
                            Compare tes résultats avec les autres étudiants
                        </p>
                    </div>

                    {/* Semester selector */}
                    <Suspense key={currentSemester._id} fallback={<StatisticsSemesterSelectorFallbackSkeleton/>}>
                        <StatisticsSemesterSelector semesters={semesters} selectedSemester={currentSemester}/>
                    </Suspense>
                </div>

                {/* Stats content */}
                <Suspense key={currentSemester._id} fallback={<SkeletonStatsContent/>}>
                    <StatsContent userId={user._id} semester={currentSemester.semester} academicYear={currentSemester.academicYear} semesterId={currentSemester._id} ues={ues}/>
                </Suspense>

                {/* Multi-semester progression timeline */}
                {timelinePoints.length >= 2 && (
                    <MultiSemesterEvolutionChart points={timelinePoints} />
                )}
            </div>
        </div>
    )
}

// Component to display the main stats content with summary card and tabs for each level (group, specialty, branch, overall)
async function StatsContent({userId, academicYear, semester, semesterId, ues}: { userId: ObjectId, academicYear: string, semester: number, semesterId: string, ues: UE[] }) {
    // Fetch stats and evolution graph in parallel
    const [stats, graphStats]: [UserStats | null, UserGraphData | null] = await Promise.all([
        GetGlobalStatistics({
            userId,
            semester,
            academicYear,
        }),
        GetGlobalStatisticsEvolution({
            userId,
            semester,
            academicYear,
        }),
    ]);

    if (!stats || !stats.semester) {
        return <UnAvailableStatsContent/>;
    }

    const currentUserAverage =
        (stats.overall?.userAverage?.current && stats.overall.userAverage.current > 0
            ? stats.overall.userAverage.current
            : stats.userAverageDirect) ?? null;
    const {branch, group, spe, overall} = stats;
    const formatRankCell = (rank?: number, total?: number) => {
        if (!rank || rank <= 0) return "Non classé";
        return `#${rank}/${total ?? "-"}`;
    };
    const branchRankVal = branch?.studentRank?.current || group?.studentRank?.current;
    const branchTotalVal = branch?.numberOfStudents ?? group?.numberOfStudents;

    return (
        <Fragment>
            {/* Reliability status banner */}
            <ReliabilityBanner
                reliability={stats.reliability}
                cohortReliability={stats.cohortReliability}
            />

            {/* Summary card */}
            <Card className="bg-linear-to-r from-primary/10 to-primary/5">
                <CardContent className="p-4 md:p-6">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        {/*User Average*/}
                        <div className="flex items-center gap-4">
                            <div className="p-3 bg-primary/20 rounded-full">
                                <Target className="h-6 w-6 md:h-8 md:w-8 text-primary"/>
                            </div>
                            <div>
                                <div className="text-xs md:text-sm text-muted-foreground">Ta moyenne</div>
                                <div className="text-2xl md:text-3xl font-bold">
                                    {currentUserAverage !== null ? `${currentUserAverage.toFixed(2)}/20` : "-/20"}
                                    <TrendIndicator value={stats.overall?.userAverage?.raw ?? 0}/>
                                </div>
                            </div>
                        </div>
                        {/*User Ranks in different groups*/}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 md:gap-4 text-center">
                            <div className="p-2 md:p-3 bg-background/50 rounded-lg">
                                <div className="text-xs text-muted-foreground">Groupe</div>
                                <div className="font-bold text-green-500 text-sm md:text-base">
                                    {formatRankCell(branchRankVal, branchTotalVal)}
                                </div>
                            </div>
                            <div className="p-2 md:p-3 bg-background/50 rounded-lg">
                                <div className="text-xs text-muted-foreground">Spécialité</div>
                                <div className="font-bold text-blue-500 text-sm md:text-base">
                                    {formatRankCell(group?.studentRank?.current, group?.numberOfStudents)}
                                </div>
                            </div>
                            <div className="p-2 md:p-3 bg-background/50 rounded-lg">
                                <div className="text-xs text-muted-foreground">Filière</div>
                                <div className="font-bold text-purple-500 text-sm md:text-base">
                                    {formatRankCell(spe?.studentRank?.current, spe?.numberOfStudents)}
                                </div>
                            </div>
                            <div className="p-2 md:p-3 bg-background/50 rounded-lg">
                                <div className="text-xs text-muted-foreground">Cursus</div>
                                <div className="font-bold text-orange-500 text-sm md:text-base">
                                    {formatRankCell(overall?.studentRank?.current, overall?.numberOfStudents)}
                                </div>
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Tabs for each level */}
            <Tabs defaultValue={branch?.numberOfStudents ? "branch" : "spe"} className="space-y-4">
                <TabsList className={`grid w-full ${branch?.numberOfStudents ? "min-h-24 grid-cols-2" : "min-h-10 grid-cols-3"} sm:min-h-10 ${branch?.numberOfStudents ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
                    {branch?.numberOfStudents && (
                        <TabsTrigger value="branch" className="text-xs md:text-sm cursor-pointer">
                            <span className="hidden sm:inline">Groupe</span>
                            <span className="sm:hidden">Grp</span>
                            <Badge variant="secondary" className="ml-1 md:ml-2 text-xs">{branch?.numberOfStudents ?? group?.numberOfStudents}</Badge>
                        </TabsTrigger>
                    )}
                    <TabsTrigger value="spe" className="text-xs md:text-sm cursor-pointer">
                        <span className="hidden sm:inline">Spécialité</span>
                        <span className="sm:hidden">Spé</span>
                        <Badge variant="secondary" className="ml-1 md:ml-2 text-xs">{group?.numberOfStudents}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="filiere" className="text-xs md:text-sm cursor-pointer">
                        <span className="hidden sm:inline">Filière</span>
                        <span className="sm:hidden">Fil</span>
                        <Badge variant="secondary" className="ml-1 md:ml-2 text-xs">{spe?.numberOfStudents}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="cursus" className="text-xs md:text-sm cursor-pointer">
                        <span className="hidden sm:inline">Cursus</span>
                        <span className="sm:hidden">Cur</span>
                        <Badge variant="secondary" className="ml-1 md:ml-2 text-xs">{overall?.numberOfStudents}</Badge>
                    </TabsTrigger>
                </TabsList>

                {branch?.numberOfStudents && (
                    <TabsContent value="branch">
                        <StatsTab
                            stats={branch ?? group}
                            level="branch"
                            ues={ues}
                            semesterId={semesterId}
                            graph={graphStats}
                            currentUserId={userId.toString()}
                            semester={semester}
                            academicYear={academicYear}
                            userAverageDirect={currentUserAverage}
                        />
                    </TabsContent>
                )}

                <TabsContent value="spe">
                    <StatsTab
                        stats={group}
                        level={"spe"}
                        semesterId={semesterId}
                        ues={ues}
                        graph={graphStats}
                        currentUserId={userId.toString()}
                        semester={semester}
                        academicYear={academicYear}
                        userAverageDirect={currentUserAverage}
                    />
                </TabsContent>

                <TabsContent value="filiere">
                    <StatsTab
                        stats={spe}
                        level={"filiere"}
                        semesterId={semesterId}
                        ues={ues}
                        graph={graphStats}
                        currentUserId={userId.toString()}
                        semester={semester}
                        academicYear={academicYear}
                        userAverageDirect={currentUserAverage}
                    />
                </TabsContent>

                <TabsContent value="cursus">
                    <StatsTab
                        stats={overall}
                        level={"cursus"}
                        semesterId={semesterId}
                        ues={ues}
                        graph={graphStats}
                        currentUserId={userId.toString()}
                        semester={semester}
                        academicYear={academicYear}
                        userAverageDirect={currentUserAverage}
                    />
                </TabsContent>
            </Tabs>
        </Fragment>
    )
}


function SkeletonStatsContent() {
    return (
        <Fragment>
            <Card className="bg-linear-to-r from-primary/10 to-primary/5 animate-pulse">
                <CardContent className="p-4 md:p-6">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <div className="p-3 bg-primary/20 rounded-full">
                                <Target className="h-6 w-6 md:h-8 md:w-8 text-primary"/>
                            </div>
                            <div>
                                <div className="text-xs md:text-sm text-muted-foreground">Ta moyenne</div>
                                <div className="h-8 w-24 bg-muted rounded mt-1"/>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 md:gap-4 text-center">
                            <div className="p-2 md:p-3 bg-background/50 rounded-lg">
                                <div className="text-xs text-muted-foreground">Groupe</div>
                                <div className="h-6 w-16 bg-muted rounded mt-1 mx-auto"/>
                            </div>
                            <div className="p-2 md:p-3 bg-background/50 rounded-lg">
                                <div className="text-xs text-muted-foreground">Spécialité</div>
                                <div className="h-6 w-16 bg-muted rounded mt-1 mx-auto"/>
                            </div>
                            <div className="p-2 md:p-3 bg-background/50 rounded-lg">
                                <div className="text-xs text-muted-foreground">Filière</div>
                                <div className="h-6 w-16 bg-muted rounded mt-1 mx-auto"/>
                            </div>
                            <div className="p-2 md:p-3 bg-background/50 rounded-lg">
                                <div className="text-xs text-muted-foreground">Cursus</div>
                                <div className="h-6 w-16 bg-muted rounded mt-1 mx-auto"/>
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            <div className="space-y-4">
                <div className="h-10 w-full bg-linear-to-r from-primary/10 to-primary/5 animate-pulse rounded-sm"/>
                <SkeletonUserStatsHeader level={"branch"}/>
                <SkeletonStatsGraph/>
                <SkeletonLeaderboardStats/>
                <SkeletonUEList/>
            </div>

        </Fragment>
    );
}
