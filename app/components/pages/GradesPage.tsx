"use client";

import { useState, useEffect, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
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
import { GraduationCap, Lock } from "lucide-react";
import {
    UserSemester,
    AcademicProfile,
    AcademicPath,
    StudentOfficialRankingView
} from "@lib/grades/types";
import { getDisplaySemesterLabel, isAcademicYearLocked } from "@lib/grades/utils";
import SemesterGradesEditor from "./SemesterGradesEditor";
import GradeSemesterTab from "@components/grades/GradeSemesterTab";
import PathAnnualSummaryCard from "@components/grades/PathAnnualSummaryCard";
import AddAcademicPath from "@components/dialogs/AddAcademicPath";
import ChangeAcademicPath from "@components/dialogs/ChangeAcademicPath";

interface GradesPageProps {
    initialProfile: AcademicProfile;
    initialSemesters: UserSemester[];
    initialRankingsByPath?: Record<string, StudentOfficialRankingView | null>;
    initialBranchesByPath?: Record<string, string[]>;
    userEmail: string;
}

function getPathTemplateKey(cursus: string, filiere: string, groupe: string, academicYear: string): string {
    return `${cursus}::${filiere}::${groupe}::${academicYear}`;
}

export default function GradesPage({
    initialProfile,
    initialSemesters,
    initialRankingsByPath = {},
    initialBranchesByPath = {},
    userEmail
}: GradesPageProps) {
    const [profile, setProfile] = useState<AcademicProfile>(initialProfile);
    const [semesters, setSemesters] = useState<UserSemester[]>(initialSemesters);
    const [rankingsByPath, setRankingsByPath] =
        useState<Record<string, StudentOfficialRankingView | null>>(initialRankingsByPath);

    const sortedPaths = useMemo(
        () => [...profile.paths].sort((a, b) => b.academicYear.localeCompare(a.academicYear)),
        [profile.paths]
    );

    const [activePath, setActivePath] = useState<AcademicPath | null>(
        initialProfile.paths.find((p: AcademicPath) => p.isActive) ||
            [...initialProfile.paths].sort((a, b) => b.academicYear.localeCompare(a.academicYear))[0] ||
            null
    );

    const [editingSemester, setEditingSemesterState] = useState<UserSemester | null>(null);
    const [openInSimulation, setOpenInSimulation] = useState<boolean>(false);
    const [openInImport, setOpenInImport] = useState<boolean>(false);

    const handleOpenSemesterEditor = (
        sem: UserSemester,
        options?: { simulationMode?: boolean; openImport?: boolean }
    ) => {
        setOpenInSimulation(Boolean(options?.simulationMode));
        setOpenInImport(Boolean(options?.openImport));
        setEditingSemesterState(sem);
    };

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
                const active = profileData.profile.paths.find((p: AcademicPath) => p.isActive);
                setActivePath(active || sorted[0] || null);
            }

            if (semestersData.success) {
                setSemesters(semestersData.semesters);
            }

            if (rankingsData.success && rankingsData.rankingsByPath) {
                setRankingsByPath(rankingsData.rankingsByPath);
            }
        } catch (error) {
            console.error("Error refreshing data:", error);
        }
    };

    const handleSwitchPath = async (pathId: string) => {
        const chosen = profile.paths.find((p) => p.id === pathId);
        if (chosen) {
            setActivePath(chosen);
        }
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
                                                                Clôturé
                                                            </Badge>
                                                        )}
                                                    </span>
                                                </SelectItem>
                                            );
                                        })}
                                    </SelectContent>
                                </Select>
                            </div>
                            <ChangeAcademicPath
                                activePath={activePath}
                                refreshData={refreshData}
                                disabled={false}
                            />
                        </CardContent>
                    </Card>
                </div>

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
                                        {locked && <Lock className="h-3 w-3 opacity-70" />}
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

                        return (
                            <TabsContent key={path.id} value={path.id} className="space-y-6">
                                {/* Annual overview & official jury ranking */}
                                <PathAnnualSummaryCard
                                    path={path}
                                    s1={s1}
                                    s2={s2}
                                    officialRanking={rankingsByPath[path.id] ?? null}
                                    onRankingUpdated={refreshData}
                                />

                                {/* Semester tabs */}
                                <Tabs defaultValue="s1" className="space-y-6">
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
