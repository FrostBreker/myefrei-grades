import React, { Suspense } from "react";
import Link from "next/link";
import { ObjectId } from "mongodb";
import { User } from "@lib/user/types";
import { UserSemester } from "@lib/grades/types";
import { getUserSemesters } from "@lib/grades/semesterService";
import { getAcademicProfile } from "@lib/grades/profileService";
import {
    calculateECTSObtained,
    calculateModuleAverage,
    calculateSemesterAverage,
    calculateUEAverage,
    countValidatedUEs,
    getCurrentAcademicYear,
    getDisplaySemesterLabel,
    getDisplaySemesterShortLabel,
    getLatestActiveSemester,
    resolveGradeEntryValue,
    sortSemestersMostRecentFirst,
} from "@lib/grades/utils";
import { PastYearHintCard } from "@components/grades/PastYearHintCard";
import { GetGlobalStatistics } from "@lib/stats/global_statistics";
import { UEWithModulesStats, UserStats } from "@lib/stats/types";
import { TrendIndicator } from "@components/statistics/ComparisonIndicator";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
    AlertTriangle,
    ArrowRight,
    Award,
    BarChart3,
    Bell,
    BookOpen,
    CheckCircle2,
    Clock,
    FileText,
    Globe,
    GraduationCap,
    PlusCircle,
    Settings,
    ShieldAlert,
    Sparkles,
    Target,
    TrendingDown,
    TrendingUp,
    Trophy,
    User as UserIcon,
} from "lucide-react";

interface StudentDashboardProps {
    user: User;
}

function getDisplayName(user: User): string {
    if (user.firstName) return user.firstName;
    if (user.name) return user.name.split(" ")[0];
    return user.email.split("@")[0] || "Étudiant";
}

function getAverageColor(avg: number | null): string {
    if (avg === null) return "text-muted-foreground";
    if (avg >= 14) return "text-green-600 dark:text-green-400";
    if (avg >= 10) return "text-blue-600 dark:text-blue-400";
    return "text-red-600 dark:text-red-400";
}

function getAverageBarColor(avg: number | null): string {
    if (avg === null) return "bg-muted-foreground/30";
    if (avg >= 14) return "bg-green-500";
    if (avg >= 10) return "bg-blue-500";
    return "bg-red-500";
}

function getSemesterGradeCounts(semester: UserSemester): { filled: number; total: number } {
    let filled = 0;
    let total = 0;
    for (const ue of semester.ues) {
        if (ue.ects <= 0 && ue.coefficient <= 0) continue;
        for (const mod of ue.modules) {
            for (const g of mod.grades) {
                total++;
                if (resolveGradeEntryValue(g) !== null) {
                    filled++;
                }
            }
        }
    }
    return { filled, total };
}

function getProfileCompletionIssues(user: User): { missingProfile: boolean } {
    const missingProfile = !user.firstName || !user.lastName || !user.studentNumber;
    return { missingProfile };
}

function getStudentEntryYear(studentNumber?: string): number | null {
    if (!studentNumber) return null;
    const match = studentNumber.trim().match(/^(20\d{2})/);
    if (!match) return null;
    const year = parseInt(match[1], 10);
    return Number.isNaN(year) ? null : year;
}

export default function StudentDashboard({ user }: StudentDashboardProps) {
    return (
        <div className="min-h-screen bg-background py-6 md:py-8">
            <div className="px-3 md:px-4 max-w-7xl mx-auto">
                <Suspense fallback={<StudentDashboardSkeleton />}>
                    <StudentDashboardContent user={user} />
                </Suspense>
            </div>
        </div>
    );
}

async function StudentDashboardContent({ user }: StudentDashboardProps) {
    const displayName = getDisplayName(user);
    const { missingProfile } = getProfileCompletionIssues(user);

    const [semesters, academicProfile] = await Promise.all([
        getUserSemesters(user._id),
        getAcademicProfile(user._id),
    ]);
    const activeSemester = getLatestActiveSemester(semesters);

    const currentAcademicYear = getCurrentAcademicYear();
    const currentAcademicYearStart = parseInt(currentAcademicYear.split("-")[0], 10);
    const studentEntryYear = getStudentEntryYear(user.studentNumber);
    const shouldShowPastYearHint =
        studentEntryYear !== null &&
        !Number.isNaN(currentAcademicYearStart) &&
        studentEntryYear < currentAcademicYearStart &&
        (academicProfile?.paths?.length ?? 0) === 1;

    // Empty state: authenticated user has no semesters configured yet
    if (!activeSemester) {
        return (
            <div className="space-y-6">
                {missingProfile && <ProfileIncompleteBanner />}

                <Card className="border-2 border-primary/20">
                    <CardContent className="p-8 md:p-12 text-center space-y-6">
                        <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
                            <GraduationCap className="h-8 w-8 text-primary" />
                        </div>
                        <div className="space-y-2 max-w-xl mx-auto">
                            <h1 className="text-2xl md:text-4xl font-bold">
                                Bienvenue {displayName} !
                            </h1>
                            <p className="text-muted-foreground text-base md:text-lg">
                                Configure ton année scolaire et ta filière pour accéder à ton tableau de bord,
                                suivre tes moyennes et te situer dans ta promo.
                            </p>
                        </div>
                        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                            <Button size="lg" asChild>
                                <Link href={missingProfile ? "/onboarding" : "/setup"}>
                                    <PlusCircle className="mr-2 h-5 w-5" />
                                    {missingProfile ? "Finaliser mon profil" : "Configurer mon parcours"}
                                </Link>
                            </Button>
                            <Button size="lg" variant="outline" asChild>
                                <Link href="/grades">
                                    Accéder à mes notes
                                    <ArrowRight className="ml-2 h-4 w-4" />
                                </Link>
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </div>
        );
    }

    // Fetch global statistics for the active semester (graceful fallback if unavailable)
    let stats: UserStats | null = null;
    try {
        stats = await GetGlobalStatistics({
            userId: new ObjectId(user._id),
            semester: activeSemester.semester,
            academicYear: activeSemester.academicYear,
            includeLeaderboards: false,
        });
    } catch (error) {
        console.error("Dashboard stats fetch error:", error);
        stats = null;
    }

    // Local calculations for the active semester
    const semesterCalc = calculateSemesterAverage(activeSemester.ues);
    const currentAverage = semesterCalc.average;
    const ectsObtained = calculateECTSObtained(activeSemester.ues);
    const standardUEs = activeSemester.ues.filter((ue) => ue.ects > 0 || ue.coefficient > 0);
    const validatedUEs = countValidatedUEs(standardUEs);
    const totalECTS = activeSemester.totalECTS || standardUEs.reduce((sum, ue) => sum + ue.ects, 0);
    const gradeCounts = getSemesterGradeCounts(activeSemester);
    const completionPct =
        gradeCounts.total > 0 ? Math.round((gradeCounts.filled / gradeCounts.total) * 100) : 0;

    // Pick best ranking level available following EFREI hierarchy: Promo (spe) > Cohorte (group) > Classe (branch) > Cursus (overall)
    const primaryStatsLevel = stats?.spe ?? stats?.group ?? stats?.branch ?? stats?.overall ?? null;
    const primaryLevelLabel = stats?.spe
        ? `Promo ${activeSemester.filiere}`
        : stats?.group
        ? `Cohorte ${stats.group.groupName}`
        : stats?.branch
        ? `Classe ${stats.branch.groupName}`
        : stats?.overall
        ? `Cursus ${activeSemester.cursus}`
        : activeSemester.filiere;
    const primaryComparisonLabel = stats?.spe
        ? "promo"
        : stats?.group
        ? "cohorte"
        : stats?.branch
        ? "classe"
        : stats?.overall
        ? `cursus ${activeSemester.cursus}`
        : "promo";

    const primaryRank = primaryStatsLevel?.studentRank?.current ?? 0;
    const primaryRankDelta = primaryStatsLevel?.studentRank?.raw ?? 0;
    const primaryTotalStudents = primaryStatsLevel?.numberOfStudents ?? 0;
    const topPercent =
        primaryRank > 0 && primaryTotalStudents > 0
            ? Math.max(1, Math.round((primaryRank / primaryTotalStudents) * 100))
            : null;

    const promoAverage = primaryStatsLevel?.groupAverage?.current ?? null;
    const deltaFromPromo =
        currentAverage !== null && promoAverage !== null && promoAverage > 0
            ? Math.round((currentAverage - promoAverage) * 100) / 100
            : null;

    const reliability = stats?.reliability ?? null;
    const estimatedRank =
        reliability?.estimatedRankIfIncluded?.spe ??
        reliability?.estimatedRankIfIncluded?.group ??
        reliability?.estimatedRankIfIncluded?.branch ??
        reliability?.estimatedRankIfIncluded?.overall ??
        null;

    // Map UE stats by code: Promo (spe) -> Cohorte (group) -> Classe (branch)
    const ueStatsMap = new Map<string, UEWithModulesStats>();
    const ueStatsSourceLabel =
        stats?.spe?.ueStats?.length
            ? `Promo ${activeSemester.filiere}`
            : stats?.group?.ueStats?.length
            ? `Cohorte ${stats.group.groupName}`
            : stats?.branch?.ueStats?.length
            ? `Classe ${stats.branch.groupName}`
            : "Promo";
    const sourceUeStats =
        stats?.spe?.ueStats?.length
            ? stats.spe.ueStats
            : stats?.group?.ueStats?.length
            ? stats.group.ueStats
            : stats?.branch?.ueStats ?? [];
    for (const ueStat of sourceUeStats) {
        ueStatsMap.set(ueStat.code, ueStat);
    }

    const activeSemesterEditHref = `/grades?semester=${encodeURIComponent(activeSemester._id)}&edit=1`;

    // Collect all graded modules for Top / Watch lists
    const gradedModules: Array<{
        id: string;
        code: string;
        name: string;
        ueCode: string;
        average: number;
        coefficient: number;
    }> = [];

    for (const ue of standardUEs) {
        for (const mod of ue.modules) {
            const avg = calculateModuleAverage(mod);
            if (avg !== null) {
                gradedModules.push({
                    id: mod.id,
                    code: mod.code,
                    name: mod.name,
                    ueCode: ue.code,
                    average: avg,
                    coefficient: mod.coefficient,
                });
            }
        }
    }

    const topModules = [...gradedModules].sort((a, b) => b.average - a.average).slice(0, 3);
    const weakModules = [...gradedModules]
        .filter((m) => m.average < 12)
        .sort((a, b) => a.average - b.average)
        .slice(0, 3);

    // Chronological semester history (oldest -> newest for timeline, or newest first)
    const sortedSemesters = sortSemestersMostRecentFirst(semesters);

    const activeSemesterLabel = getDisplaySemesterLabel(activeSemester.filiere, activeSemester.semester);

    return (
        <div className="space-y-6">
            {missingProfile && <ProfileIncompleteBanner />}

            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
                            Salut {displayName} !
                        </h1>
                        <Badge variant="secondary" className="text-xs font-medium">
                            {activeSemesterLabel} · {activeSemester.filiere} {activeSemester.groupe} ({activeSemester.academicYear})
                        </Badge>
                    </div>
                    <p className="text-sm md:text-base text-muted-foreground">
                        Voici le résumé de ton semestre en cours et de ta progression.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Button asChild>
                        <Link href={activeSemesterEditHref}>
                            <FileText className="mr-2 h-4 w-4" />
                            Saisir mes notes
                        </Link>
                    </Button>
                    <Button variant="outline" asChild>
                        <Link href={`/statistics?semesterId=${activeSemester._id}`}>
                            <BarChart3 className="mr-2 h-4 w-4" />
                            Statistiques
                        </Link>
                    </Button>
                </div>
            </div>

            {/* Past-year suggestion card for returning EFREI students with only 1 path */}
            {shouldShowPastYearHint && studentEntryYear !== null && (
                <PastYearHintCard
                    entryYear={studentEntryYear}
                    currentAcademicYear={currentAcademicYear}
                />
            )}

            {/* Reliability / Newly Published Grades Callout */}
            {reliability && (
                <DashboardReliabilityCallout
                    reliability={reliability}
                    activeSemesterId={activeSemester._id}
                />
            )}

            {/* 4 Hero KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                {/* KPI 1: Semester Average */}
                <Card className="border-primary/15">
                    <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                        <CardTitle className="text-xs md:text-sm font-medium text-muted-foreground">
                            Moyenne {getDisplaySemesterShortLabel(activeSemester.filiere, activeSemester.semester)}
                        </CardTitle>
                        <Award className="h-4 w-4 text-primary" />
                    </CardHeader>
                    <CardContent>
                        <div className={`text-2xl md:text-3xl font-bold ${getAverageColor(currentAverage)}`}>
                            {currentAverage !== null ? `${currentAverage.toFixed(2)}` : "—"}
                            {currentAverage !== null && (
                                <span className="text-sm font-normal text-muted-foreground"> / 20</span>
                            )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            {deltaFromPromo !== null ? (
                                <span
                                    className={`inline-flex items-center gap-0.5 font-medium ${
                                        deltaFromPromo >= 0
                                            ? "text-green-600 dark:text-green-400"
                                            : "text-red-600 dark:text-red-400"
                                    }`}
                                >
                                    {deltaFromPromo >= 0 ? (
                                        <TrendingUp className="h-3 w-3" />
                                    ) : (
                                        <TrendingDown className="h-3 w-3" />
                                    )}
                                    {deltaFromPromo >= 0 ? "+" : ""}
                                    {deltaFromPromo.toFixed(2)} vs {primaryComparisonLabel} ({promoAverage?.toFixed(2)})
                                </span>
                            ) : currentAverage !== null ? (
                                <Badge variant={currentAverage >= 10 ? "secondary" : "destructive"} className="text-[11px]">
                                    {currentAverage >= 10 ? "Semestre validé" : "En dessous de 10"}
                                </Badge>
                            ) : (
                                <span>Aucune note saisie</span>
                            )}
                        </div>
                    </CardContent>
                </Card>

                {/* KPI 2: Rank */}
                <Card>
                    <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                        <CardTitle className="text-xs md:text-sm font-medium text-muted-foreground">
                            Classement
                        </CardTitle>
                        <Trophy className="h-4 w-4 text-amber-500" />
                    </CardHeader>
                    <CardContent>
                        {primaryRank > 0 ? (
                            <>
                                <div className="flex items-baseline gap-1.5">
                                    <span className="text-2xl md:text-3xl font-bold">#{primaryRank}</span>
                                    <span className="text-sm text-muted-foreground">/ {primaryTotalStudents}</span>
                                    {primaryRankDelta !== 0 && <TrendIndicator value={primaryRankDelta} />}
                                </div>
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                    {topPercent !== null && (
                                        <Badge variant="secondary" className="text-[11px]">
                                            Top {topPercent}%
                                        </Badge>
                                    )}
                                    <span className="truncate">{primaryLevelLabel}</span>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="text-xl md:text-2xl font-bold text-muted-foreground">
                                    Non classé
                                </div>
                                <div className="mt-1.5 text-xs text-muted-foreground">
                                    {estimatedRank ? (
                                        <span>
                                            Rang estimé : <strong className="text-foreground">~#{estimatedRank.rank}/{estimatedRank.total}</strong>
                                        </span>
                                    ) : (
                                        <span>Complète tes notes pour apparaître</span>
                                    )}
                                </div>
                            </>
                        )}
                    </CardContent>
                </Card>

                {/* KPI 3: Completion */}
                <Card>
                    <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                        <CardTitle className="text-xs md:text-sm font-medium text-muted-foreground">
                            Complétion
                        </CardTitle>
                        <Target className="h-4 w-4 text-blue-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="flex items-baseline gap-2">
                            <span className="text-2xl md:text-3xl font-bold">{completionPct}%</span>
                            <span className="text-xs text-muted-foreground">
                                ({gradeCounts.filled}/{gradeCounts.total} notes)
                            </span>
                        </div>
                        <div className="mt-2 h-2 w-full rounded-full bg-muted overflow-hidden">
                            <div
                                className="h-full rounded-full bg-primary transition-all"
                                style={{ width: `${completionPct}%` }}
                            />
                        </div>
                        {reliability && reliability.totalActiveGrades > 0 && (
                            <p className="mt-1.5 text-[11px] text-muted-foreground">
                                {reliability.filledActiveGrades}/{reliability.totalActiveGrades} notes publiées saisies
                            </p>
                        )}
                    </CardContent>
                </Card>

                {/* KPI 4: ECTS & UEs */}
                <Card>
                    <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                        <CardTitle className="text-xs md:text-sm font-medium text-muted-foreground">
                            ECTS &amp; UEs
                        </CardTitle>
                        <CheckCircle2 className="h-4 w-4 text-green-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl md:text-3xl font-bold">
                            {ectsObtained}
                            <span className="text-sm font-normal text-muted-foreground"> / {totalECTS} ECTS</span>
                        </div>
                        <p className="mt-1.5 text-xs text-muted-foreground">
                            {validatedUEs} / {standardUEs.length} UE{standardUEs.length > 1 ? "s" : ""} validée
                            {validatedUEs > 1 ? "s" : ""} (≥ 10/20)
                        </p>
                    </CardContent>
                </Card>
            </div>

            {/* Main 2-column content grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left 2 columns: UE breakdown + Strengths / Watchlist */}
                <div className="lg:col-span-2 space-y-6">
                    {/* UEs Progress Card */}
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                            <div>
                                <CardTitle className="text-lg flex items-center gap-2">
                                    <BookOpen className="h-5 w-5 text-primary" />
                                    Avancement par UE ({getDisplaySemesterShortLabel(activeSemester.filiere, activeSemester.semester)})
                                </CardTitle>
                                <CardDescription>
                                    Tes moyennes actuelles par Unité d&apos;Enseignement
                                </CardDescription>
                            </div>
                            <Button variant="ghost" size="sm" asChild>
                                <Link href={activeSemesterEditHref}>
                                    Modifier
                                    <ArrowRight className="ml-1 h-4 w-4" />
                                </Link>
                            </Button>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {standardUEs.length === 0 ? (
                                <p className="text-sm text-muted-foreground text-center py-6">
                                    Aucune UE trouvée pour ce semestre.
                                </p>
                            ) : (
                                standardUEs.map((ue) => {
                                    const ueAvg = calculateUEAverage(ue);
                                    const ueStat = ueStatsMap.get(ue.code);
                                    const uePromoAvg = ueStat?.groupAverage ?? null;
                                    const ueTotalGrades = ue.modules.reduce((acc, m) => acc + m.grades.length, 0);
                                    const ueFilledGrades = ue.modules.reduce(
                                        (acc, m) =>
                                            acc + m.grades.filter((g) => resolveGradeEntryValue(g) !== null).length,
                                        0
                                    );
                                    const barWidth = ueAvg !== null ? Math.min(100, Math.max(0, (ueAvg / 20) * 100)) : 0;

                                    return (
                                        <Link
                                            key={ue.id}
                                            href={activeSemesterEditHref}
                                            className="block rounded-lg border p-3.5 hover:border-primary/50 hover:bg-muted/30 transition-colors"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <Badge variant="outline" className="text-[11px] font-mono">
                                                            {ue.code}
                                                        </Badge>
                                                        <span className="font-medium text-sm md:text-base truncate">
                                                            {ue.name}
                                                        </span>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-muted-foreground">
                                                        <span>{ue.ects} ECTS</span>
                                                        <span>
                                                            {ueFilledGrades}/{ueTotalGrades} notes
                                                        </span>
                                                        {uePromoAvg !== null && (
                                                            <span>{ueStatsSourceLabel} : {uePromoAvg.toFixed(2)}/20</span>
                                                        )}
                                                        {ueStat?.userRank && ueStat.userRank > 0 && (
                                                            <span>
                                                                Rang #{ueStat.userRank}/{ueStat.numberOfStudents}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="text-right shrink-0">
                                                    <div className={`text-lg font-bold ${getAverageColor(ueAvg)}`}>
                                                        {ueAvg !== null ? ueAvg.toFixed(2) : "—"}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground">/ 20</div>
                                                </div>
                                            </div>

                                            <div className="mt-2.5 h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all ${getAverageBarColor(ueAvg)}`}
                                                    style={{ width: `${barWidth}%` }}
                                                />
                                            </div>
                                        </Link>
                                    );
                                })
                            )}
                        </CardContent>
                    </Card>

                    {/* Strengths & Watchlist */}
                    {gradedModules.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Top modules */}
                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-base flex items-center gap-2">
                                        <Sparkles className="h-4 w-4 text-green-500" />
                                        Tes points forts
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-2.5">
                                    {topModules.map((mod) => (
                                        <div
                                            key={mod.id}
                                            className="flex items-center justify-between gap-2 text-sm py-1.5 border-b last:border-0"
                                        >
                                            <div className="min-w-0">
                                                <p className="font-medium truncate">{mod.name}</p>
                                                <p className="text-xs text-muted-foreground">
                                                    {mod.ueCode} · Coeff {mod.coefficient}
                                                </p>
                                            </div>
                                            <Badge
                                                variant="secondary"
                                                className={`shrink-0 font-semibold ${getAverageColor(mod.average)}`}
                                            >
                                                {mod.average.toFixed(2)}
                                            </Badge>
                                        </div>
                                    ))}
                                </CardContent>
                            </Card>

                            {/* Modules to watch */}
                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-base flex items-center gap-2">
                                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                                        À surveiller
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-2.5">
                                    {weakModules.length === 0 ? (
                                        <div className="py-4 text-center space-y-1">
                                            <CheckCircle2 className="h-6 w-6 text-green-500 mx-auto" />
                                            <p className="text-sm font-medium">Rien à signaler !</p>
                                            <p className="text-xs text-muted-foreground">
                                                Toutes tes matières notées sont au-dessus de 12/20.
                                            </p>
                                        </div>
                                    ) : (
                                        weakModules.map((mod) => (
                                            <div
                                                key={mod.id}
                                                className="flex items-center justify-between gap-2 text-sm py-1.5 border-b last:border-0"
                                            >
                                                <div className="min-w-0">
                                                    <p className="font-medium truncate">{mod.name}</p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {mod.ueCode} · Coeff {mod.coefficient}
                                                    </p>
                                                </div>
                                                <Badge
                                                    variant={mod.average < 10 ? "destructive" : "outline"}
                                                    className="shrink-0 font-semibold"
                                                >
                                                    {mod.average.toFixed(2)}
                                                </Badge>
                                            </div>
                                        ))
                                    )}
                                </CardContent>
                            </Card>
                        </div>
                    )}
                </div>

                {/* Right column: Semester Timeline + Quick Navigation */}
                <div className="space-y-6">
                    {/* Academic History */}
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-lg flex items-center gap-2">
                                <Clock className="h-5 w-5 text-primary" />
                                Mon parcours
                            </CardTitle>
                            <CardDescription>
                                {sortedSemesters.length} semestre{sortedSemesters.length > 1 ? "s" : ""} enregistré
                                {sortedSemesters.length > 1 ? "s" : ""}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {sortedSemesters.map((sem) => {
                                const semAvg = calculateSemesterAverage(sem.ues).average;
                                const isCurrent = sem._id === activeSemester._id;
                                const shortLabel = getDisplaySemesterShortLabel(sem.filiere, sem.semester);
                                const barWidth = semAvg !== null ? Math.min(100, Math.max(0, (semAvg / 20) * 100)) : 0;

                                return (
                                    <Link
                                        key={sem._id}
                                        href={`/statistics?semesterId=${sem._id}`}
                                        className={`block rounded-lg border p-3 transition-colors hover:border-primary/50 ${
                                            isCurrent ? "border-primary/40 bg-primary/5" : "hover:bg-muted/30"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <Badge
                                                    variant={isCurrent ? "default" : "secondary"}
                                                    className="shrink-0 text-xs"
                                                >
                                                    {shortLabel}
                                                </Badge>
                                                <div className="min-w-0">
                                                    <p className="text-sm font-medium truncate">
                                                        {sem.filiere} {sem.groupe}
                                                    </p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {sem.academicYear}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className={`text-base font-bold shrink-0 ${getAverageColor(semAvg)}`}>
                                                {semAvg !== null ? `${semAvg.toFixed(2)}` : "—"}
                                            </div>
                                        </div>
                                        <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                            <div
                                                className={`h-full rounded-full ${getAverageBarColor(semAvg)}`}
                                                style={{ width: `${barWidth}%` }}
                                            />
                                        </div>
                                    </Link>
                                );
                            })}
                        </CardContent>
                    </Card>

                    {/* Quick Links */}
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Accès rapides</CardTitle>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 gap-2">
                            <QuickLinkItem
                                href="/grades"
                                icon={FileText}
                                title="Mes notes"
                                description="Ajouter ou modifier tes notes"
                            />
                            <QuickLinkItem
                                href={`/statistics?semesterId=${activeSemester._id}`}
                                icon={BarChart3}
                                title="Classements & Stats"
                                description="Comparer avec ta promo et ton groupe"
                            />
                            <QuickLinkItem
                                href="/mobility"
                                icon={Globe}
                                title="Mobilité internationale"
                                description="Destinations et vœux L3 / I1"
                            />
                            <QuickLinkItem
                                href="/profile"
                                icon={UserIcon}
                                title="Mon profil"
                                description="Infos étudiantes et parcours"
                            />
                            <QuickLinkItem
                                href="/settings"
                                icon={Settings}
                                title="Paramètres"
                                description="Confidentialité et préférences"
                            />
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}

function ProfileIncompleteBanner() {
    return (
        <Alert className="border-amber-500/40 bg-amber-500/10">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <AlertTitle>Profil incomplet</AlertTitle>
            <AlertDescription className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
                <span>
                    Complète ton nom, prénom et numéro étudiant pour accéder aux statistiques et classements officiels.
                </span>
                <Button size="sm" variant="outline" asChild className="shrink-0">
                    <Link href="/onboarding">
                        Compléter
                        <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                    </Link>
                </Button>
            </AlertDescription>
        </Alert>
    );
}

function DashboardReliabilityCallout({
    reliability,
    activeSemesterId,
}: {
    reliability: NonNullable<UserStats["reliability"]>;
    activeSemesterId: string;
}) {
    if (reliability.status === "flagged" || reliability.status === "excluded") {
        return (
            <Alert variant="destructive">
                <ShieldAlert className="h-4 w-4" />
                <AlertTitle>
                    {reliability.status === "excluded"
                        ? "Exclu du classement"
                        : "Profil mis en attente de vérification"}
                </AlertTitle>
                <AlertDescription className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
                    <span>
                        {reliability.status === "excluded"
                            ? "Ton compte a été exclu des classements par un administrateur."
                            : "Certaines notes semblent incohérentes. Vérifie tes saisies pour réintégrer le classement."}
                    </span>
                    <Button size="sm" variant="outline" asChild className="shrink-0">
                        <Link href={`/statistics?semesterId=${activeSemesterId}`}>
                            Voir les détails
                        </Link>
                    </Button>
                </AlertDescription>
            </Alert>
        );
    }

    if (reliability.missingActiveGrades.length === 0) {
        return null;
    }

    const isIncomplete = reliability.status === "incomplete";
    const missingCount = reliability.missingActiveGrades.length;
    const shownGrades = reliability.missingActiveGrades.slice(0, 5);

    return (
        <Card
            className={
                isIncomplete
                    ? "border-amber-500/40 bg-amber-500/5"
                    : "border-blue-500/30 bg-blue-500/5"
            }
        >
            <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-2 min-w-0">
                    <div className="flex items-center gap-2">
                        <Bell
                            className={`h-4 w-4 shrink-0 ${
                                isIncomplete
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-blue-600 dark:text-blue-400"
                            }`}
                        />
                        <p className="font-semibold text-sm md:text-base">
                            {isIncomplete
                                ? `Saisis tes notes pour intégrer le classement (${reliability.filledActiveGrades}/${reliability.minRequiredGrades} minimum)`
                                : `${missingCount} nouvelle${missingCount > 1 ? "s" : ""} note${missingCount > 1 ? "s" : ""} publiée${missingCount > 1 ? "s" : ""} dans ta promo`}
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {shownGrades.map((item) => (
                            <Badge
                                key={`${item.moduleCode}-${item.gradeId}`}
                                variant="secondary"
                                className="text-xs font-normal"
                            >
                                {item.moduleName} — {item.gradeName} ({Math.round(item.filledRatio * 100)}%)
                            </Badge>
                        ))}
                        {missingCount > shownGrades.length && (
                            <Badge variant="outline" className="text-xs">
                                +{missingCount - shownGrades.length} autre{missingCount - shownGrades.length > 1 ? "s" : ""}
                            </Badge>
                        )}
                    </div>
                </div>

                <Button size="sm" variant={isIncomplete ? "default" : "outline"} asChild className="shrink-0">
                    <Link href={`/grades?semester=${encodeURIComponent(activeSemesterId)}&edit=1`}>
                        Compléter
                        <ArrowRight className="ml-1.5 h-4 w-4" />
                    </Link>
                </Button>
            </CardContent>
        </Card>
    );
}

function QuickLinkItem({
    href,
    icon: Icon,
    title,
    description,
}: {
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    description: string;
}) {
    return (
        <Link
            href={href}
            className="flex items-center gap-3 rounded-lg border p-2.5 hover:border-primary/50 hover:bg-muted/40 transition-colors group"
        >
            <div className="h-9 w-9 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-medium group-hover:text-primary transition-colors">{title}</p>
                <p className="text-xs text-muted-foreground truncate">{description}</p>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary shrink-0 transition-colors" />
        </Link>
    );
}

export function StudentDashboardSkeleton() {
    return (
        <div className="space-y-6 animate-pulse">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-2">
                    <div className="h-8 w-56 rounded bg-muted" />
                    <div className="h-4 w-80 rounded bg-muted" />
                </div>
                <div className="flex gap-2">
                    <div className="h-10 w-36 rounded bg-muted" />
                    <div className="h-10 w-32 rounded bg-muted" />
                </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                    <Card key={i}>
                        <CardHeader className="pb-2">
                            <div className="h-4 w-24 rounded bg-muted" />
                        </CardHeader>
                        <CardContent className="space-y-2">
                            <div className="h-8 w-20 rounded bg-muted" />
                            <div className="h-3 w-32 rounded bg-muted" />
                        </CardContent>
                    </Card>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2">
                    <CardHeader>
                        <div className="h-5 w-48 rounded bg-muted" />
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="h-20 w-full rounded-lg bg-muted" />
                        ))}
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <div className="h-5 w-32 rounded bg-muted" />
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {Array.from({ length: 3 }).map((_, i) => (
                            <div key={i} className="h-16 w-full rounded-lg bg-muted" />
                        ))}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
