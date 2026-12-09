"use client";

import { useState, useEffect, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, GraduationCap, History, Trophy } from "lucide-react";
import {
    UserSemester,
    AcademicProfile,
    AcademicPath,
    StudentOfficialRankingView
} from "@lib/grades/types";
import { getDisplaySemesterLabel, getLatestActiveSemester, isAcademicYearLocked } from "@lib/grades/utils";
import SemesterGradesEditor from "./SemesterGradesEditor";
import GradeSemesterTab from "@components/grades/GradeSemesterTab";
import PathAnnualSummaryCard from "@components/grades/PathAnnualSummaryCard";
import AddAcademicPath from "@components/dialogs/AddAcademicPath";
import ChangeAcademicPath from "@components/dialogs/ChangeAcademicPath";
import RequestNewPathDialog from "@components/dialogs/RequestNewPathDialog";
import GroupDelegatesBanner from "@components/grades/GroupDelegatesBanner";

interface GradesPageProps {
    initialProfile: AcademicProfile;
    initialSemesters: UserSemester[];
    initialRankingsByPath?: Record<string, StudentOfficialRankingView | null>;
    initialUnlinkedRankings?: StudentOfficialRankingView[];
    initialBranchesByPath?: Record<string, string[]>;
    hasStudentNumber?: boolean;
    userEmail: string;
}

function getPathTemplateKey(cursus: string, filiere: string, groupe: string, academicYear: string): string {
    return `${cursus}::${filiere}::${groupe}::${academicYear}`;
}

export default function GradesPage({
    initialProfile,
    initialSemesters,
    initialRankingsByPath = {},
    initialUnlinkedRankings = [],
    initialBranchesByPath = {},
    hasStudentNumber = true,
    userEmail
}: GradesPageProps) {
    const [profile, setProfile] = useState<AcademicProfile>(initialProfile);
    const [semesters, setSemesters] = useState<UserSemester[]>(initialSemesters);
    const [rankingsByPath, setRankingsByPath] =
        useState<Record<string, StudentOfficialRankingView | null>>(initialRankingsByPath);
    const [unlinkedRankings, setUnlinkedRankings] =
        useState<StudentOfficialRankingView[]>(initialUnlinkedRankings);

    const sortedPaths = useMemo(
        () => [...profile.paths].sort((a, b) => b.academicYear.localeCompare(a.academicYear)),
        [profile.paths]
    );

    const [viewedPathId, setViewedPathId] = useState<string>(
        initialProfile.paths.find((p: AcademicPath) => p.isActive)?.id ||
            [...initialProfile.paths].sort((a, b) => b.academicYear.localeCompare(a.academicYear))[0]?.id ||
            ""
    );
    const activePath = useMemo<AcademicPath | null>(
        () => profile.paths.find((p) => p.id === viewedPathId) || sortedPaths[0] || null,
        [profile.paths, viewedPathId, sortedPaths]
    );
    const [settingActivePath, setSettingActivePath] = useState<boolean>(false);

    const [selectedSemesterTabByPath, setSelectedSemesterTabByPath] = useState<Record<string, "s1" | "s2">>({});

    const [editingSemester, setEditingSemesterState] = useState<UserSemester | null>(null);
    const [openInSimulation, setOpenInSimulation] = useState<boolean>(false);
    const [openInImport, setOpenInImport] = useState<boolean>(false);

    const handleOpenSemesterEditor = (
        sem: UserSemester,
        options?: { simulationMode?: boolean; openImport?: boolean }
    ) => {
        const matchingPath = profile.paths.find(
            (p) =>
                p.cursus === sem.cursus &&
                p.filiere === sem.filiere &&
                p.groupe === sem.groupe &&
                p.academicYear === sem.academicYear
        );
        if (matchingPath) {
            setSelectedSemesterTabByPath((prev) => ({
                ...prev,
                [matchingPath.id]: sem.semester === 2 ? "s2" : "s1",
            }));
        }
        setOpenInSimulation(Boolean(options?.simulationMode));
        setOpenInImport(Boolean(options?.openImport));
        setEditingSemesterState(sem);
    };

    // Support deep-linking from StudentDashboard: /grades?semester=<id>&edit=1
    useEffect(() => {
        if (typeof window === "undefined") return;
        const params = new URLSearchParams(window.location.search);
        const semesterIdParam = params.get("semester");
        const editParam = params.get("edit");
        if (!semesterIdParam) return;

        const targetSem = initialSemesters.find((s) => s._id === semesterIdParam);
        if (!targetSem) return;

        const matchingPath = initialProfile.paths.find(
            (p) =>
                p.cursus === targetSem.cursus &&
                p.filiere === targetSem.filiere &&
                p.groupe === targetSem.groupe &&
                p.academicYear === targetSem.academicYear
        );
        if (matchingPath) {
            setViewedPathId(matchingPath.id);
            setSelectedSemesterTabByPath((prev) => ({
                ...prev,
                [matchingPath.id]: targetSem.semester === 2 ? "s2" : "s1",
            }));
        }
        if (editParam === "1" || editParam === "true") {
            setEditingSemesterState(targetSem);
        }
        window.history.replaceState(null, "", "/grades");
        // Only run once on initial mount for deep-link handling
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // State for available branches (cached by path key) and selected branch per semester
    const [branchesByPath, setBranchesByPath] = useState<Record<string, string[]>>(initialBranchesByPath);
    const [selectedBranches, setSelectedBranches] = useState<Record<string, string>>(() => {
        const initial: Record<string, string> = {};
        for (const sem of initialSemesters) {
            initial[sem._id] = sem.branch || "";
        }
        return initial;
    });

    const semesterBranches = useMemo(() => {
        const map: Record<string, string[]> = {};
        for (const sem of semesters) {
            const key = getPathTemplateKey(sem.cursus, sem.filiere, sem.groupe, sem.academicYear);
            const branches = branchesByPath[key];
            if (branches && branches.length > 0) {
                map[sem._id] = branches;
            }
        }
        return map;
    }, [semesters, branchesByPath]);

    // Refresh profile, semesters, and official rankings after mutations
    const refreshData = async () => {
        try {
            const [profileRes, semestersRes, rankingsRes] = await Promise.all([
                fetch("/api/grades/paths"),
                fetch("/api/grades/semesters"),
                fetch("/api/grades/official-rankings")
            ]);

            const [profileData, semestersData, rankingsData] = await Promise.all([
                profileRes.json(),
                semestersRes.json(),
                rankingsRes.json()
            ]);

            if (profileData.success && profileData.profile) {
                setProfile(profileData.profile);
                const sorted = [...profileData.profile.paths].sort((a: AcademicPath, b: AcademicPath) =>
                    b.academicYear.localeCompare(a.academicYear)
                );
                setViewedPathId((prevId) => {
                    if (prevId && profileData.profile.paths.some((p: AcademicPath) => p.id === prevId)) {
                        return prevId;
                    }
                    const active = profileData.profile.paths.find((p: AcademicPath) => p.isActive);
                    return active?.id || sorted[0]?.id || "";
                });
            }

            if (semestersData.success) {
                setSemesters(semestersData.semesters);
                setSelectedBranches((prev) => {
                    const next: Record<string, string> = { ...prev };
                    for (const sem of semestersData.semesters as UserSemester[]) {
                        next[sem._id] = sem.branch || "";
                    }
                    return next;
                });
            }

            if (rankingsData.success) {
                if (rankingsData.rankingsByPath) {
                    setRankingsByPath(rankingsData.rankingsByPath);
                }
                if (Array.isArray(rankingsData.unlinkedRankings)) {
                    setUnlinkedRankings(rankingsData.unlinkedRankings);
                }
            }
        } catch (error) {
            console.error("Error refreshing data:", error);
        }
    };

    const persistActivePath = async (pathId: string) => {
        setSettingActivePath(true);
        try {
            const response = await fetch("/api/grades/paths", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ pathId })
            });

            const data = await response.json();
            if (data.success && data.profile) {
                setProfile(data.profile);
            }
        } catch (error) {
            console.error("Error switching path:", error);
        } finally {
            setSettingActivePath(false);
        }
    };

    const handleSwitchPath = async (pathId: string) => {
        setViewedPathId(pathId);
        const chosen = profile.paths.find((p) => p.id === pathId);
        // Only overwrite isActive in MongoDB when switching to an open/current year (never when merely viewing a past year)
        if (chosen && !isAcademicYearLocked(chosen.academicYear) && !chosen.isActive) {
            await persistActivePath(pathId);
        }
    };

    const handleSemesterUpdate = (updatedSemester: UserSemester) => {
        setSemesters((prev) =>
            prev.map((s) => (s._id === updatedSemester._id ? updatedSemester : s))
        );
    };

    // Group semesters by sorted path
    const semestersByPath = sortedPaths.map((path) => {
        const pathSemesters = semesters.filter(
            (s) =>
                s.cursus === path.cursus &&
                s.filiere === path.filiere &&
                s.groupe === path.groupe &&
                s.academicYear === path.academicYear
        );
        return {
            path,
            semesters: pathSemesters
        };
    });

    // Only fetch branches for newly added paths that aren't already in branchesByPath (deduplicated & in parallel)
    useEffect(() => {
        const missingPaths = new Map<string, { cursus: string; filiere: string; groupe: string; academicYear: string }>();
        for (const sem of semesters) {
            if (!sem) continue;
            const key = getPathTemplateKey(sem.cursus, sem.filiere, sem.groupe, sem.academicYear);
            if (!(key in branchesByPath) && !missingPaths.has(key)) {
                missingPaths.set(key, {
                    cursus: sem.cursus,
                    filiere: sem.filiere,
                    groupe: sem.groupe,
                    academicYear: sem.academicYear,
                });
            }
        }

        if (missingPaths.size === 0) return;

        let cancelled = false;
        const fetchMissingBranches = async () => {
            const entries = await Promise.all(
                Array.from(missingPaths.entries()).map(async ([key, p]) => {
                    try {
                        const res = await fetch(
                            `/api/grades/year-template-by-path?cursus=${encodeURIComponent(p.cursus)}&filiere=${encodeURIComponent(p.filiere)}&groupe=${encodeURIComponent(p.groupe)}&academicYear=${encodeURIComponent(p.academicYear)}`
                        );
                        if (res.ok) {
                            const data = await res.json();
                            if (data.success && data.template && Array.isArray(data.template.branches)) {
                                return [key, data.template.branches as string[]] as const;
                            }
                        }
                    } catch {
                        // ignore
                    }
                    return [key, [] as string[]] as const;
                })
            );

            if (!cancelled) {
                setBranchesByPath((prev) => {
                    const next = { ...prev };
                    for (const [key, branches] of entries) {
                        next[key] = branches;
                    }
                    return next;
                });
            }
        };

        void fetchMissingBranches();

        return () => {
            cancelled = true;
        };
    }, [semesters, branchesByPath]);

    const handleBranchChange = async (semesterId: string, branch: string) => {
        setSelectedBranches((prev) => ({ ...prev, [semesterId]: branch }));
        try {
            await fetch(`/api/grades/semesters`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ semesterId, branch })
            });
            await refreshData();
        } catch (e) {
            console.error("Error updating branch:", e);
        }
    };

    if (editingSemester) {
        return (
            <div className="min-h-screen bg-background py-8">
                <div className="px-4 max-w-7xl mx-auto">
                    <SemesterGradesEditor
                        semester={editingSemester}
                        initialSimulationMode={openInSimulation}
                        initialOpenImport={openInImport}
                        onBack={() => {
                            setEditingSemesterState(null);
                            setOpenInSimulation(false);
                            setOpenInImport(false);
                        }}
                        onUpdate={handleSemesterUpdate}
                    />
                </div>
            </div>
        );
    }

    const currentPathId = activePath?.id || sortedPaths[0]?.id || "";

    return (
        <div className="min-h-screen bg-background py-4 md:py-8">
            <div className="px-3 md:px-4 max-w-7xl mx-auto">
                {/* Header */}
                <div className="mb-6 md:mb-8">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                        <div className="flex items-center gap-3">
                            <GraduationCap className="h-6 w-6 md:h-8 md:w-8 text-primary" />
                            <div>
                                <h1 className="text-2xl md:text-4xl font-bold">Mes Notes</h1>
                                <p className="text-sm md:text-base text-muted-foreground truncate max-w-50 sm:max-w-none">
                                    {userEmail}
                                </p>
                            </div>
                        </div>
                        <AddAcademicPath
                            onPathAdded={refreshData}
                            existingPaths={profile.paths}
                            disabled={false}
                        />
                    </div>

                    {/* Path selector */}
                    <Card>
                        <CardContent className="p-3 md:p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                                <Label className="text-sm whitespace-nowrap">Parcours affiché :</Label>
                                <Select value={currentPathId} onValueChange={handleSwitchPath}>
                                    <SelectTrigger className="w-full sm:w-auto sm:min-w-80 cursor-pointer">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {sortedPaths.map((path) => {
                                            const locked = isAcademicYearLocked(path.academicYear);
                                            return (
                                                <SelectItem key={path.id} value={path.id} className="cursor-pointer">
                                                    <span className="inline-flex items-center gap-2">
                                                        <span>
                                                            {path.cursus} {path.filiere} {path.groupe} ({path.academicYear})
                                                        </span>
                                                        {locked && (
                                                            <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                                                Année passée
                                                            </Badge>
                                                        )}
                                                    </span>
                                                </SelectItem>
                                            );
                                        })}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {activePath && !activePath.isActive && !isAcademicYearLocked(activePath.academicYear) && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        disabled={settingActivePath}
                                        onClick={() => persistActivePath(activePath.id)}
                                        className="cursor-pointer"
                                    >
                                        Définir comme parcours actuel
                                    </Button>
                                )}
                                <RequestNewPathDialog
                                    triggerLabel="Demander un parcours"
                                    triggerVariant="outline"
                                />
                                <ChangeAcademicPath
                                    activePath={activePath}
                                    refreshData={refreshData}
                                    disabled={false}
                                />
                            </div>
                        </CardContent>
                    </Card>

                    {activePath && (
                        <div className="mt-4">
                            <GroupDelegatesBanner
                                academicYear={activePath.academicYear}
                                cursus={activePath.cursus}
                                filiere={activePath.filiere}
                                groupe={activePath.groupe}
                            />
                        </div>
                    )}
                </div>

                {/* Reconciled official rankings from past years not yet added to the student's profile */}
                {unlinkedRankings.length > 0 && (
                    <Card className="mb-6 border-primary/30 bg-primary/5">
                        <CardContent className="p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <Trophy className="h-5 w-5 text-primary shrink-0" />
                                    <span className="font-semibold text-sm md:text-base">
                                        Classement officiel détecté ({unlinkedRankings.length > 1 ? "années précédentes" : "année précédente"})
                                    </span>
                                    <Badge variant="default" className="text-xs gap-1">
                                        <CheckCircle2 className="h-3 w-3" />
                                        Réconcilié via n° étudiant
                                    </Badge>
                                </div>
                                <span className="text-xs text-muted-foreground">
                                    Tu peux aussi ajouter ce parcours via « Ajouter une année / parcours » pour saisir tes notes détaillées.
                                </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {unlinkedRankings.map((r) => (
                                    <div
                                        key={`${r.cursus}_${r.filiere}_${r.academicYear}`}
                                        className="rounded-lg border bg-background/90 p-3 flex flex-col gap-2"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-1.5">
                                                <Badge variant="secondary">{r.cursus}</Badge>
                                                <Badge variant="default">{r.filiere}</Badge>
                                                <span className="text-xs text-muted-foreground font-medium">
                                                    {r.academicYear}
                                                </span>
                                            </div>
                                            {r.juryDecision && (
                                                <span className="text-xs font-medium text-muted-foreground">
                                                    {r.juryDecision}
                                                    {r.nextProgram ? ` → ${r.nextProgram}` : ""}
                                                </span>
                                            )}
                                        </div>
                                        <div className="grid grid-cols-3 gap-2 text-center pt-1">
                                            <div className="rounded bg-muted/40 p-2">
                                                <div className="text-[11px] text-muted-foreground">Moyenne jury</div>
                                                <div className="text-sm font-bold text-primary">
                                                    {r.annualAverage !== null ? `${r.annualAverage.toFixed(2)}/20` : "-"}
                                                </div>
                                            </div>
                                            <div className="rounded bg-muted/40 p-2">
                                                <div className="text-[11px] text-muted-foreground">Rang officiel</div>
                                                <div className="text-sm font-bold">
                                                    {r.officialRank !== null ? `#${r.officialRank}` : "-"}
                                                    {r.topPercent !== null && (
                                                        <span className="ml-1 text-[11px] font-medium text-green-600 dark:text-green-400">
                                                            (Top {r.topPercent}%)
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="rounded bg-muted/40 p-2">
                                                <div className="text-[11px] text-muted-foreground">Position / Promo</div>
                                                <div className="text-sm font-semibold">
                                                    {r.realPosition && r.totalRanked
                                                        ? `${r.realPosition}e / ${r.totalRanked}`
                                                        : r.totalRanked
                                                            ? `/ ${r.totalRanked}`
                                                            : "-"}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>
                )}

                {/* Controlled Tabs for each path */}
                <Tabs
                    value={currentPathId}
                    onValueChange={handleSwitchPath}
                    className="space-y-4 md:space-y-6"
                >
                    {sortedPaths.length > 1 && (
                        <TabsList className="flex flex-wrap h-auto gap-1 p-1 w-full sm:w-auto">
                            {sortedPaths.map((path) => {
                                const locked = isAcademicYearLocked(path.academicYear);
                                return (
                                    <TabsTrigger
                                        key={path.id}
                                        value={path.id}
                                        className="cursor-pointer gap-1.5 text-xs sm:text-sm"
                                    >
                                        {locked && <History className="h-3 w-3 opacity-70" />}
                                        <span>
                                            {path.filiere} {path.groupe}
                                        </span>
                                        <span className="text-muted-foreground">({path.academicYear})</span>
                                    </TabsTrigger>
                                );
                            })}
                        </TabsList>
                    )}

                    {semestersByPath.map(({ path, semesters: pathSemesters }) => {
                        const s1: UserSemester | undefined = pathSemesters.find((s) => s.semester === 1);
                        const s2: UserSemester | undefined = pathSemesters.find((s) => s.semester === 2);
                        const latestInPath = getLatestActiveSemester(pathSemesters);
                        const defaultSemTab: "s1" | "s2" = latestInPath?.semester === 2 ? "s2" : "s1";
                        const activeSemTab = selectedSemesterTabByPath[path.id] ?? defaultSemTab;

                        return (
                            <TabsContent key={path.id} value={path.id} className="space-y-6">
                                {/* Annual overview & official jury ranking */}
                                <PathAnnualSummaryCard
                                    path={path}
                                    s1={s1}
                                    s2={s2}
                                    officialRanking={rankingsByPath[path.id] ?? null}
                                    hasStudentNumber={hasStudentNumber}
                                />

                                {/* Semester tabs */}
                                <Tabs
                                    value={activeSemTab}
                                    onValueChange={(val) =>
                                        setSelectedSemesterTabByPath((prev) => ({
                                            ...prev,
                                            [path.id]: val === "s2" ? "s2" : "s1",
                                        }))
                                    }
                                    className="space-y-6"
                                >
                                    <TabsList className="grid w-full grid-cols-2">
                                        <TabsTrigger value="s1" className="cursor-pointer">
                                            {getDisplaySemesterLabel(path.filiere, 1)}
                                        </TabsTrigger>
                                        <TabsTrigger value="s2" className="cursor-pointer">
                                            {getDisplaySemesterLabel(path.filiere, 2)}
                                        </TabsTrigger>
                                    </TabsList>

                                    <GradeSemesterTab
                                        semester={s1}
                                        semNumber={1}
                                        filiere={path.filiere}
                                        setEditingSemester={handleOpenSemesterEditor}
                                        branches={s1 ? semesterBranches[s1._id] : []}
                                        selectedBranch={s1 ? selectedBranches[s1._id] : ""}
                                        onBranchChange={
                                            s1 ? (branch) => handleBranchChange(s1._id, branch) : undefined
                                        }
                                    />

                                    <GradeSemesterTab
                                        semester={s2}
                                        semNumber={2}
                                        filiere={path.filiere}
                                        setEditingSemester={handleOpenSemesterEditor}
                                        branches={s2 ? semesterBranches[s2._id] : []}
                                        selectedBranch={s2 ? selectedBranches[s2._id] : ""}
                                        onBranchChange={
                                            s2 ? (branch) => handleBranchChange(s2._id, branch) : undefined
                                        }
                                    />
                                </Tabs>
                            </TabsContent>
                        );
                    })}
                </Tabs>
            </div>
        </div>
    );
}
