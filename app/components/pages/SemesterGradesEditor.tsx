"use client";

import { Fragment, KeyboardEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@/components/ui/accordion";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    ArrowLeft,
    Save,
    Loader2,
    BookOpen,
    Calculator,
    ListPlus,
    Plus,
    Trash2,
    ChevronDown,
    ChevronUp,
    RotateCcw,
    Lock,
    FlaskConical,
    ClipboardPaste,
    Share2,
    Info
} from "lucide-react";
import { UserSemester, UE, SubGradeEntry } from "@lib/grades/types";
import {
    calculateECTSObtained,
    calculateModuleAverage,
    calculateUEAverage,
    calculateSemesterAverage,
    calculateSubGradesAverage,
    formatGradeEntryInput,
    getDisplaySemesterLabel,
    getGradeTypeLabel,
    isGradeEntryExcused,
    isGradeEntryFilled,
    isSubGradeFilled,
    normalizeUEsWithSubGrades,
    parseGradeStatus,
    resolveGradeEntryValue
} from "@lib/grades/utils";
import {
    CohortDistributionPayload,
    countSimulatedDiffs,
    estimateRankInCohort,
    fillMissingGrades
} from "@lib/grades/whatIf";
import WhatIfPanel from "@components/grades/WhatIfPanel";
import ImportMyEfreiDialog from "@components/grades/ImportMyEfreiDialog";
import SemesterExportDialog from "@components/grades/SemesterExportDialog";
import { toast } from "@components/ui/ToastProvider";

interface SemesterGradesEditorProps {
    semester: UserSemester;
    onBack: () => void;
    onUpdate: (semester: UserSemester) => void;
    initialSimulationMode?: boolean;
    initialOpenImport?: boolean;
}

function isValidGradeInputDraft(value: string): boolean {
    if (value === "") return true;
    // Accept digits with optional decimal separator (. or ,)
    if (/^\d*([.,]\d*)?$/.test(value)) return true;
    // Accept prefixes of ABS / ABSEXC (case-insensitive)
    const upper = value.trim().toUpperCase();
    return upper.length > 0 && "ABSEXC".startsWith(upper);
}

export default function SemesterGradesEditor({
    semester,
    onBack,
    onUpdate,
    initialSimulationMode = false,
    initialOpenImport = false
}: SemesterGradesEditorProps) {
    const [ues, setUes] = useState<UE[]>(() => normalizeUEsWithSubGrades(semester.ues));
    const [isSimulating, setIsSimulating] = useState<boolean>(initialSimulationMode);
    const [importDialogOpen, setImportDialogOpen] = useState<boolean>(
        initialOpenImport && !semester.locked && !initialSimulationMode
    );
    const [exportDialogOpen, setExportDialogOpen] = useState<boolean>(false);
    const [simulatedUes, setSimulatedUes] = useState<UE[]>(() => normalizeUEsWithSubGrades(semester.ues));
    const [autoFilledGradeIds, setAutoFilledGradeIds] = useState<Set<string>>(() => new Set());
    const [rawGradeInputs, setRawGradeInputs] = useState<Record<string, string>>({});
    const [showUnsavedDialog, setShowUnsavedDialog] = useState<boolean>(false);
    const [cohortDistribution, setCohortDistribution] = useState<CohortDistributionPayload | null>(null);
    const [cohortLoaded, setCohortLoaded] = useState(false);
    const [loadingCohort, setLoadingCohort] = useState(false);
    const [saving, setSaving] = useState(false);
    const [hasChanges, setHasChanges] = useState(false);
    const [expandedGrades, setExpandedGrades] = useState<Record<string, boolean>>(() => {
        const initial: Record<string, boolean> = {};
        for (const ue of semester.ues) {
            for (const mod of ue.modules) {
                for (const g of mod.grades) {
                    if (g.subGrades && g.subGrades.length > 0) {
                        initial[g.id] = false;
                    }
                }
            }
        }
        return initial;
    });

    // Fetch anonymized cohort distribution lazily when entering What-If mode
    useEffect(() => {
        if (!isSimulating || cohortLoaded) return;

        let cancelled = false;
        const fetchCohort = async () => {
            setLoadingCohort(true);
            try {
                const res = await fetch(
                    `/api/grades/cohort-distribution?semesterId=${encodeURIComponent(semester._id)}`
                );
                if (res.ok) {
                    const data = await res.json();
                    if (!cancelled && data.success) {
                        setCohortDistribution(data.distribution ?? null);
                    }
                }
            } catch (err) {
                console.error("Error fetching cohort distribution:", err);
            } finally {
                if (!cancelled) {
                    setLoadingCohort(false);
                    setCohortLoaded(true);
                }
            }
        };

        void fetchCohort();
        return () => {
            cancelled = true;
        };
    }, [isSimulating, cohortLoaded, semester._id]);

    const displayedUes = isSimulating ? simulatedUes : ues;
    const isReadOnly = !isSimulating && Boolean(semester.locked);

    // Base UEs for What-If target calculator: keep manual simulation edits, but leave auto-filled originally-empty slots empty
    const whatIfBaseUes = useMemo(() => {
        if (!isSimulating || autoFilledGradeIds.size === 0) return simulatedUes;
        const draft: UE[] = structuredClone(simulatedUes);
        for (const ue of draft) {
            for (const mod of ue.modules) {
                for (const g of mod.grades) {
                    if (!autoFilledGradeIds.has(g.id)) continue;
                    if (g.subGrades && g.subGrades.length > 0) {
                        for (const sg of g.subGrades) {
                            if (autoFilledGradeIds.has(`${g.id}::${sg.id}`)) {
                                sg.grade = null;
                                delete sg.status;
                            }
                        }
                    } else {
                        g.grade = null;
                        delete g.status;
                    }
                }
            }
        }
        return normalizeUEsWithSubGrades(draft);
    }, [isSimulating, simulatedUes, autoFilledGradeIds]);

    const handleToggleSimulation = () => {
        setRawGradeInputs({});
        setAutoFilledGradeIds(new Set());
        if (!isSimulating) {
            setSimulatedUes(structuredClone(ues));
            setIsSimulating(true);
        } else {
            setIsSimulating(false);
        }
    };

    const handleResetSimulation = () => {
        setRawGradeInputs({});
        setAutoFilledGradeIds(new Set());
        setSimulatedUes(structuredClone(ues));
    };

    const handleApplySimulationToReal = () => {
        if (semester.locked) return;
        setRawGradeInputs({});
        setAutoFilledGradeIds(new Set());
        setUes(structuredClone(simulatedUes));
        setHasChanges(true);
        setIsSimulating(false);
    };

    const handleFillMissingInSimulation = (gradeOn20: number) => {
        setRawGradeInputs({});
        // Collect all currently-missing grade IDs from whatIfBaseUes so subsequent target changes can re-fill them
        const nextAutoFilled = new Set<string>(autoFilledGradeIds);
        for (const ue of whatIfBaseUes) {
            if (ue.ects <= 0 && ue.coefficient <= 0) continue;
            for (const mod of ue.modules) {
                if (mod.coefficient <= 0) continue;
                for (const g of mod.grades) {
                    if (g.maxGrade <= 0 || g.coefficient <= 0) continue;
                    if (!isGradeEntryFilled(g)) {
                        nextAutoFilled.add(g.id);
                        if (g.subGrades && g.subGrades.length > 0) {
                            for (const sg of g.subGrades) {
                                if (!isSubGradeFilled(sg) && sg.maxGrade > 0 && sg.coefficient > 0) {
                                    nextAutoFilled.add(`${g.id}::${sg.id}`);
                                }
                            }
                        }
                    }
                }
            }
        }
        setAutoFilledGradeIds(nextAutoFilled);
        setSimulatedUes(fillMissingGrades(whatIfBaseUes, gradeOn20));
    };

    const toggleExpanded = (gradeId: string) => {
        setExpandedGrades((prev) => ({ ...prev, [gradeId]: !prev[gradeId] }));
    };

    const updateUesState = (updater: (draft: UE[]) => void) => {
        if (isSimulating) {
            setSimulatedUes((prev) => {
                const draft: UE[] = structuredClone(prev);
                updater(draft);
                return normalizeUEsWithSubGrades(draft);
            });
            return;
        }
        setUes((prev) => {
            const draft: UE[] = structuredClone(prev);
            updater(draft);
            return normalizeUEsWithSubGrades(draft);
        });
        setHasChanges(true);
    };

    const handleGradeChange = (ueIndex: number, moduleIndex: number, gradeIndex: number, value: string) => {
        if (isReadOnly) return;
        if (!isValidGradeInputDraft(value)) {
            return;
        }
        const currentGrade = displayedUes[ueIndex].modules[moduleIndex].grades[gradeIndex];
        const statusValue = parseGradeStatus(value);
        const trimmedUpper = value.trim().toUpperCase();
        const isTextDraft = trimmedUpper.length > 0 && /^[A-Z]+$/.test(trimmedUpper);

        if (isTextDraft) {
            setRawGradeInputs((prev) => ({ ...prev, [currentGrade.id]: value }));

            if (statusValue) {
                if (isSimulating && autoFilledGradeIds.has(currentGrade.id)) {
                    setAutoFilledGradeIds((prev) => {
                        const next = new Set(prev);
                        next.delete(currentGrade.id);
                        return next;
                    });
                }
                updateUesState((draft) => {
                    const target = draft[ueIndex].modules[moduleIndex].grades[gradeIndex];
                    target.grade = null;
                    target.status = statusValue;
                });
            }
            return;
        }

        const normalizedStr = value.replace(",", ".");
        const isTrailingSep = normalizedStr === "." || normalizedStr.endsWith(".");
        const numValue =
            normalizedStr === "" || normalizedStr === "."
                ? null
                : parseFloat(normalizedStr);

        if (numValue !== null && (Number.isNaN(numValue) || numValue < 0 || numValue > currentGrade.maxGrade)) {
            return;
        }

        setRawGradeInputs((prev) => ({ ...prev, [currentGrade.id]: value }));

        if (isSimulating && autoFilledGradeIds.has(currentGrade.id)) {
            setAutoFilledGradeIds((prev) => {
                const next = new Set(prev);
                next.delete(currentGrade.id);
                return next;
            });
        }

        if (!isTrailingSep || normalizedStr === "") {
            updateUesState((draft) => {
                const target = draft[ueIndex].modules[moduleIndex].grades[gradeIndex];
                target.grade = numValue;
                delete target.status;
            });
        }
    };

    const handleGradeBlur = (inputKey: string) => {
        setRawGradeInputs((prev) => {
            if (!(inputKey in prev)) return prev;
            const next = { ...prev };
            delete next[inputKey];
            return next;
        });
    };

    const handleEnableSubGrades = (ueIndex: number, moduleIndex: number, gradeIndex: number) => {
        if (isReadOnly) return;
        const target = displayedUes[ueIndex].modules[moduleIndex].grades[gradeIndex];
        const now = Date.now();
        const defaultMax = target.maxGrade || 20;

        updateUesState((draft) => {
            const g = draft[ueIndex].modules[moduleIndex].grades[gradeIndex];
            const prevStatus = g.status;
            delete g.status;
            g.subGrades = [
                {
                    id: `SUB_${now}_1`,
                    name: `${g.name} 1`,
                    grade: prevStatus ? null : g.grade,
                    ...(prevStatus ? { status: prevStatus } : {}),
                    maxGrade: defaultMax,
                    coefficient: 1
                },
                {
                    id: `SUB_${now}_2`,
                    name: `${g.name} 2`,
                    grade: null,
                    maxGrade: defaultMax,
                    coefficient: 1
                }
            ];
        });
        setExpandedGrades((prev) => ({ ...prev, [target.id]: true }));
    };

    const handleDisableSubGrades = (ueIndex: number, moduleIndex: number, gradeIndex: number) => {
        if (isReadOnly) return;
        const target = displayedUes[ueIndex].modules[moduleIndex].grades[gradeIndex];

        updateUesState((draft) => {
            const g = draft[ueIndex].modules[moduleIndex].grades[gradeIndex];
            const allExcused = isGradeEntryExcused(g);
            const computed = calculateSubGradesAverage(g.subGrades, g.maxGrade);
            if (allExcused) {
                g.grade = null;
                g.status = "ABSEXC";
            } else {
                g.grade = computed;
                delete g.status;
            }
            delete g.subGrades;
        });
        setExpandedGrades((prev) => ({ ...prev, [target.id]: false }));
    };

    const handleAddSubGrade = (ueIndex: number, moduleIndex: number, gradeIndex: number) => {
        if (isReadOnly) return;
        updateUesState((draft) => {
            const g = draft[ueIndex].modules[moduleIndex].grades[gradeIndex];
            const list = g.subGrades || [];
            const nextNum = list.length + 1;
            list.push({
                id: `SUB_${Date.now()}_${nextNum}`,
                name: `${g.name} ${nextNum}`,
                grade: null,
                maxGrade: g.maxGrade || 20,
                coefficient: 1
            });
            g.subGrades = list;
        });
    };

    const handleRemoveSubGrade = (ueIndex: number, moduleIndex: number, gradeIndex: number, subIndex: number) => {
        if (isReadOnly) return;
        const target = displayedUes[ueIndex].modules[moduleIndex].grades[gradeIndex];
        const currentLen = target.subGrades?.length || 0;

        if (currentLen <= 1) {
            handleDisableSubGrades(ueIndex, moduleIndex, gradeIndex);
            return;
        }

        updateUesState((draft) => {
            const g = draft[ueIndex].modules[moduleIndex].grades[gradeIndex];
            if (g.subGrades) {
                g.subGrades.splice(subIndex, 1);
            }
        });
    };

    const handleSubGradeFieldChange = (
        ueIndex: number,
        moduleIndex: number,
        gradeIndex: number,
        subIndex: number,
        field: keyof SubGradeEntry,
        rawValue: string
    ) => {
        if (isReadOnly) return;
        const targetSub = displayedUes[ueIndex].modules[moduleIndex].grades[gradeIndex].subGrades?.[subIndex];
        if (!targetSub) return;

        if (field === "name") {
            updateUesState((draft) => {
                const sg = draft[ueIndex].modules[moduleIndex].grades[gradeIndex].subGrades?.[subIndex];
                if (sg) sg.name = rawValue;
            });
            return;
        }

        if (field === "grade") {
            if (!isValidGradeInputDraft(rawValue)) {
                return;
            }
            const parentGrade = displayedUes[ueIndex].modules[moduleIndex].grades[gradeIndex];
            const subInputKey = `sub:${parentGrade.id}:${targetSub.id}`;
            const statusValue = parseGradeStatus(rawValue);
            const trimmedUpper = rawValue.trim().toUpperCase();
            const isTextDraft = trimmedUpper.length > 0 && /^[A-Z]+$/.test(trimmedUpper);

            if (isTextDraft) {
                setRawGradeInputs((prev) => ({ ...prev, [subInputKey]: rawValue }));
                if (statusValue) {
                    if (isSimulating && autoFilledGradeIds.has(`${parentGrade.id}::${targetSub.id}`)) {
                        setAutoFilledGradeIds((prev) => {
                            const next = new Set(prev);
                            next.delete(`${parentGrade.id}::${targetSub.id}`);
                            next.delete(parentGrade.id);
                            return next;
                        });
                    }
                    updateUesState((draft) => {
                        const sg = draft[ueIndex].modules[moduleIndex].grades[gradeIndex].subGrades?.[subIndex];
                        if (sg) {
                            sg.grade = null;
                            sg.status = statusValue;
                        }
                    });
                }
                return;
            }

            const normalizedStr = rawValue.replace(",", ".");
            const isTrailingSep = normalizedStr === "." || normalizedStr.endsWith(".");
            const num =
                normalizedStr === "" || normalizedStr === "."
                    ? null
                    : parseFloat(normalizedStr);
            if (num !== null && (Number.isNaN(num) || num < 0 || num > targetSub.maxGrade)) {
                return;
            }
            setRawGradeInputs((prev) => ({ ...prev, [subInputKey]: rawValue }));
            if (isSimulating && autoFilledGradeIds.has(`${parentGrade.id}::${targetSub.id}`)) {
                setAutoFilledGradeIds((prev) => {
                    const next = new Set(prev);
                    next.delete(`${parentGrade.id}::${targetSub.id}`);
                    next.delete(parentGrade.id);
                    return next;
                });
            }
            if (!isTrailingSep || normalizedStr === "") {
                updateUesState((draft) => {
                    const sg = draft[ueIndex].modules[moduleIndex].grades[gradeIndex].subGrades?.[subIndex];
                    if (sg) {
                        sg.grade = num;
                        delete sg.status;
                    }
                });
            }
            return;
        }

        if (field === "maxGrade") {
            const num = rawValue === "" ? 20 : parseFloat(rawValue);
            if (Number.isNaN(num) || num <= 0) return;
            updateUesState((draft) => {
                const sg = draft[ueIndex].modules[moduleIndex].grades[gradeIndex].subGrades?.[subIndex];
                if (sg) {
                    sg.maxGrade = num;
                    if (sg.grade !== null && sg.grade > num) {
                        sg.grade = num;
                    }
                }
            });
            return;
        }

        if (field === "coefficient") {
            const num = rawValue === "" ? 1 : parseFloat(rawValue);
            if (Number.isNaN(num) || num < 0) return;
            updateUesState((draft) => {
                const sg = draft[ueIndex].modules[moduleIndex].grades[gradeIndex].subGrades?.[subIndex];
                if (sg) sg.coefficient = num;
            });
        }
    };

    const saveUesToServer = useCallback(async (targetUes: UE[]) => {
        if (semester.locked) return;
        setSaving(true);
        try {
            const response = await fetch("/api/grades/semesters", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    semesterId: semester._id,
                    ues: targetUes
                })
            });

            const data = await response.json();

            if (data.success) {
                setHasChanges(false);
                onUpdate(data.semester);
                toast.success("Notes enregistrées !");
            } else {
                toast.error(`Erreur : ${data.error}`);
            }
        } catch (error) {
            console.error("Error saving grades:", error);
            toast.error("Erreur lors de l'enregistrement");
        } finally {
            setSaving(false);
        }
    }, [semester._id, semester.locked, onUpdate]);

    const handleSave = useCallback(async () => {
        await saveUesToServer(ues);
    }, [saveUesToServer, ues]);

    // Warn before closing/reloading tab with unsaved changes
    useEffect(() => {
        if (!hasChanges || isSimulating || semester.locked) return;
        const onBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, [hasChanges, isSimulating, semester.locked]);

    const handleRequestBack = () => {
        if (hasChanges && !isSimulating && !semester.locked) {
            setShowUnsavedDialog(true);
            return;
        }
        onBack();
    };

    const handleSaveAndBack = async () => {
        setShowUnsavedDialog(false);
        await saveUesToServer(ues);
        onBack();
    };

    // Keyboard shortcut: Cmd/Ctrl + S to save grades quickly
    useEffect(() => {
        const onKeyDown = (e: globalThis.KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                if (!semester.locked && !isSimulating && hasChanges && !saving) {
                    void handleSave();
                } else if (!semester.locked && !isSimulating && !hasChanges) {
                    toast.info("Aucune modification à enregistrer.");
                }
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [semester.locked, isSimulating, hasChanges, saving, handleSave]);

    // Enter key moves focus to the next visible grade input
    const handleGradeInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const inputs = Array.from(
            document.querySelectorAll<HTMLInputElement>('input[data-grade-input="true"]')
        ).filter((el) => !el.disabled && el.offsetParent !== null);
        const currentIdx = inputs.indexOf(e.currentTarget);
        if (currentIdx >= 0 && currentIdx + 1 < inputs.length) {
            inputs[currentIdx + 1].focus();
            inputs[currentIdx + 1].select();
        }
    };

    const handleApplyImportedGrades = async (updatedUes: UE[], saveImmediately: boolean) => {
        if (semester.locked) return;
        setRawGradeInputs({});
        setUes(updatedUes);
        setSimulatedUes(structuredClone(updatedUes));
        if (saveImmediately) {
            await saveUesToServer(updatedUes);
        } else {
            setHasChanges(true);
        }
    };

    const { average: realAverage } = useMemo(() => calculateSemesterAverage(ues), [ues]);
    const { average: semesterAverage } = useMemo(
        () => calculateSemesterAverage(displayedUes),
        [displayedUes]
    );
    const totalECTS = displayedUes.reduce((sum, ue) => sum + Math.max(0, ue.ects), 0);
    const realEctsObtained = useMemo(() => calculateECTSObtained(ues), [ues]);
    const ectsObtained = useMemo(() => calculateECTSObtained(displayedUes), [displayedUes]);

    const avgDelta =
        isSimulating && semesterAverage !== null && realAverage !== null
            ? Math.round((semesterAverage - realAverage) * 100) / 100
            : null;
    const ectsDelta = isSimulating ? ectsObtained - realEctsObtained : 0;
    const simulatedDiffCount = useMemo(
        () => (isSimulating ? countSimulatedDiffs(ues, simulatedUes) : 0),
        [isSimulating, ues, simulatedUes]
    );
    const estimatedFiliereRank = useMemo(
        () =>
            isSimulating
                ? estimateRankInCohort(semesterAverage, cohortDistribution?.filiere ?? null)
                : null,
        [isSimulating, semesterAverage, cohortDistribution]
    );

    const renderSubGradesEditor = (
        ueIndex: number,
        moduleIndex: number,
        gradeIndex: number,
        subGrades: SubGradeEntry[],
        parentName: string,
        parentMaxGrade: number
    ) => {
        const enteredCount = subGrades.filter(isSubGradeFilled).length;
        const computedAvg = calculateSubGradesAverage(subGrades, parentMaxGrade);

        return (
            <div className="rounded-lg border bg-muted/30 p-3 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">
                            Sous-notes pour {parentName}
                        </span>
                        <span>({enteredCount}/{subGrades.length} saisies)</span>
                        {computedAvg !== null && (
                            <Badge variant="secondary" className="text-xs">
                                Moyenne : {computedAvg.toFixed(2)}/{parentMaxGrade}
                            </Badge>
                        )}
                    </div>
                    {!isReadOnly && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDisableSubGrades(ueIndex, moduleIndex, gradeIndex)}
                            className="h-7 text-xs cursor-pointer self-start sm:self-auto"
                        >
                            <RotateCcw className="h-3 w-3 mr-1" />
                            Note unique
                        </Button>
                    )}
                </div>

                <div className="space-y-2">
                    {subGrades.map((sg, subIndex) => (
                        <div
                            key={sg.id}
                            className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-background p-2 rounded-md border"
                        >
                            <Input
                                type="text"
                                value={sg.name}
                                onChange={(e) =>
                                    handleSubGradeFieldChange(ueIndex, moduleIndex, gradeIndex, subIndex, "name", e.target.value)
                                }
                                disabled={isReadOnly}
                                placeholder={`Note ${subIndex + 1}`}
                                className="h-8 text-xs flex-1 min-w-28"
                            />
                            <div className="flex items-center gap-1">
                                <Input
                                    type="text"
                                    value={
                                        rawGradeInputs[`sub:${displayedUes[ueIndex].modules[moduleIndex].grades[gradeIndex].id}:${sg.id}`] ??
                                        formatGradeEntryInput(sg)
                                    }
                                    onChange={(e) =>
                                        handleSubGradeFieldChange(ueIndex, moduleIndex, gradeIndex, subIndex, "grade", e.target.value)
                                    }
                                    onBlur={() =>
                                        handleGradeBlur(`sub:${displayedUes[ueIndex].modules[moduleIndex].grades[gradeIndex].id}:${sg.id}`)
                                    }
                                    disabled={isReadOnly}
                                    placeholder="-"
                                    className={`w-20 h-8 text-center text-xs ${
                                        sg.status === "ABS"
                                            ? "border-red-500/50 text-red-600 dark:text-red-400 font-semibold"
                                            : sg.status === "ABSEXC"
                                            ? "border-amber-500/50 text-amber-700 dark:text-amber-300 font-semibold"
                                            : ""
                                    }`}
                                />
                                <span className="text-xs text-muted-foreground">/</span>
                                <Input
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={sg.maxGrade}
                                    onChange={(e) =>
                                        handleSubGradeFieldChange(ueIndex, moduleIndex, gradeIndex, subIndex, "maxGrade", e.target.value)
                                    }
                                    disabled={isReadOnly}
                                    title="Barème de cette sous-note (ex: 20 ou 10)"
                                    className="w-14 h-8 text-center text-xs"
                                />
                            </div>
                            <div className={`flex items-center gap-1 ${sg.status === "ABSEXC" ? "opacity-50" : ""}`}>
                                <span className={`text-xs text-muted-foreground ${sg.status === "ABSEXC" ? "line-through" : ""}`}>Coef</span>
                                <Input
                                    type="number"
                                    min="0.1"
                                    step="0.1"
                                    value={sg.coefficient}
                                    onChange={(e) =>
                                        handleSubGradeFieldChange(ueIndex, moduleIndex, gradeIndex, subIndex, "coefficient", e.target.value)
                                    }
                                    disabled={isReadOnly}
                                    className="w-14 h-8 text-center text-xs"
                                />
                            </div>
                            {!isReadOnly && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleRemoveSubGrade(ueIndex, moduleIndex, gradeIndex, subIndex)}
                                    className="h-8 w-8 text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                                    title="Supprimer cette sous-note"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                            )}
                        </div>
                    ))}
                </div>

                {!isReadOnly && (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleAddSubGrade(ueIndex, moduleIndex, gradeIndex)}
                        className="h-8 text-xs cursor-pointer"
                    >
                        <Plus className="h-3.5 w-3.5 mr-1" />
                        Ajouter une sous-note
                    </Button>
                )}
            </div>
        );
    };

    return (
        <div className="space-y-4 md:space-y-6 pb-24 md:pb-8">
            {/* Unsaved changes confirmation dialog */}
            <AlertDialog open={showUnsavedDialog} onOpenChange={setShowUnsavedDialog}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Modifications non enregistrées</AlertDialogTitle>
                        <AlertDialogDescription>
                            Tu as modifié des notes sans les enregistrer. Veux-tu enregistrer tes changements avant de quitter ?
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="gap-2">
                        <AlertDialogCancel className="cursor-pointer">Rester</AlertDialogCancel>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={() => {
                                setShowUnsavedDialog(false);
                                onBack();
                            }}
                            className="cursor-pointer"
                        >
                            Quitter sans enregistrer
                        </Button>
                        <AlertDialogAction
                            onClick={() => void handleSaveAndBack()}
                            disabled={saving}
                            className="cursor-pointer"
                        >
                            Enregistrer et quitter
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-2 md:gap-4">
                    <Button variant="ghost" size="sm" onClick={handleRequestBack} className="px-2 md:px-4 cursor-pointer">
                        <ArrowLeft className="h-4 w-4 mr-1 md:mr-2" />
                        <span className="hidden sm:inline">Retour</span>
                    </Button>
                    <div>
                        <h2 className="text-lg md:text-2xl font-bold">
                            {getDisplaySemesterLabel(semester.filiere, semester.semester)}
                        </h2>
                        <p className="text-xs md:text-sm text-muted-foreground">
                            {semester.cursus} • {semester.filiere} • {semester.groupe}
                            {semester.branch ? ` (${semester.branch})` : ""} • {semester.academicYear}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {!semester.locked && !isSimulating && (
                        <Button
                            type="button"
                            variant="outline"
                            size="default"
                            onClick={() => setImportDialogOpen(true)}
                            className="flex-1 sm:flex-none cursor-pointer"
                        >
                            <ClipboardPaste className="h-4 w-4 mr-2" />
                            Importer MyEFREI
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="outline"
                        size="default"
                        onClick={() => setExportDialogOpen(true)}
                        className="flex-1 sm:flex-none cursor-pointer"
                    >
                        <Share2 className="h-4 w-4 mr-2" />
                        Exporter
                    </Button>
                    <Button
                        type="button"
                        variant={isSimulating ? "default" : "outline"}
                        size="default"
                        onClick={handleToggleSimulation}
                        className={`flex-1 sm:flex-none cursor-pointer ${
                            isSimulating
                                ? "bg-violet-600 hover:bg-violet-700 text-white"
                                : "border-violet-500/40 text-violet-700 dark:text-violet-300 hover:bg-violet-500/10"
                        }`}
                    >
                        <FlaskConical className="h-4 w-4 mr-2" />
                        {isSimulating ? "Quitter la simulation" : "Simuler (What-If)"}
                    </Button>
                    {!semester.locked && !isSimulating && (
                        <Button
                            onClick={handleSave}
                            disabled={saving || !hasChanges || semester.locked}
                            size="default"
                            title="Enregistrer (Cmd/Ctrl + S)"
                            className="flex-1 sm:flex-none cursor-pointer"
                        >
                            {saving ? (
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            ) : (
                                <Save className="h-4 w-4 mr-2" />
                            )}
                            Enregistrer
                        </Button>
                    )}
                </div>
            </div>

            {!semester.locked && (
                <ImportMyEfreiDialog
                    open={importDialogOpen}
                    onOpenChange={setImportDialogOpen}
                    semesterLabel={getDisplaySemesterLabel(semester.filiere, semester.semester)}
                    ues={ues}
                    onApplyGrades={handleApplyImportedGrades}
                />
            )}

            <SemesterExportDialog
                open={exportDialogOpen}
                onOpenChange={setExportDialogOpen}
                semester={semester}
                uesOverride={displayedUes}
                isSimulation={isSimulating}
            />

            {/* Summary Card */}
            <Card className={isSimulating ? "border-violet-500/40" : undefined}>
                <CardContent className="p-4 md:p-6">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
                        <div className="text-center">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                <span
                                    className={`text-2xl md:text-3xl font-bold ${
                                        isSimulating ? "text-violet-600 dark:text-violet-300" : "text-primary"
                                    }`}
                                >
                                    {semesterAverage !== null ? semesterAverage.toFixed(2) : "-"}
                                </span>
                                {avgDelta !== null && avgDelta !== 0 && (
                                    <Badge
                                        variant="outline"
                                        className={`text-xs ${
                                            avgDelta > 0
                                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                                : "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30"
                                        }`}
                                    >
                                        {avgDelta > 0 ? `+${avgDelta.toFixed(2)}` : avgDelta.toFixed(2)}
                                    </Badge>
                                )}
                            </div>
                            <div className="text-xs md:text-sm text-muted-foreground">
                                {isSimulating ? "Moyenne simulée" : "Moyenne"}
                            </div>
                        </div>
                        <div className="text-center">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                <span className="text-2xl md:text-3xl font-bold">
                                    {ectsObtained}/{totalECTS}
                                </span>
                                {isSimulating && ectsDelta !== 0 && (
                                    <Badge
                                        variant="outline"
                                        className={`text-xs ${
                                            ectsDelta > 0
                                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                                : "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30"
                                        }`}
                                    >
                                        {ectsDelta > 0 ? `+${ectsDelta}` : ectsDelta}
                                    </Badge>
                                )}
                            </div>
                            <div className="text-xs md:text-sm text-muted-foreground">ECTS</div>
                        </div>
                        {isSimulating && estimatedFiliereRank ? (
                            <div className="text-center">
                                <div className="text-2xl md:text-3xl font-bold text-violet-600 dark:text-violet-300">
                                    {estimatedFiliereRank.rank}e
                                    <span className="text-sm font-normal text-muted-foreground">
                                        /{estimatedFiliereRank.total}
                                    </span>
                                </div>
                                <div className="text-xs md:text-sm text-muted-foreground">
                                    Rang estimé ({semester.filiere})
                                </div>
                            </div>
                        ) : (
                            <div className="text-center">
                                <div className="text-2xl md:text-3xl font-bold">{displayedUes.length}</div>
                                <div className="text-xs md:text-sm text-muted-foreground">UEs</div>
                            </div>
                        )}
                        <div className="text-center">
                            <div className="text-2xl md:text-3xl font-bold">
                                {displayedUes.reduce((sum, ue) => sum + ue.modules.length, 0)}
                            </div>
                            <div className="text-xs md:text-sm text-muted-foreground">Modules</div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {isSimulating && (
                <WhatIfPanel
                    realUes={ues}
                    simulatedUes={simulatedUes}
                    baseUes={whatIfBaseUes}
                    realAverage={realAverage}
                    simulatedAverage={semesterAverage}
                    diffCount={simulatedDiffCount}
                    locked={Boolean(semester.locked)}
                    cohortDistribution={cohortDistribution}
                    loadingCohort={loadingCohort}
                    onResetSimulation={handleResetSimulation}
                    onApplyToReal={handleApplySimulationToReal}
                    onFillMissingGrades={handleFillMissingInSimulation}
                />
            )}

            {semester.locked && !isSimulating && (
                <Card className="border-amber-500/50 bg-amber-500/10">
                    <CardContent className="p-4 flex items-center justify-center gap-2 text-center">
                        <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <p className="text-sm text-amber-700 dark:text-amber-300">
                            L&apos;année académique <strong>{semester.academicYear}</strong> est clôturée. Vos notes sont conservées en lecture seule (vous pouvez toujours utiliser le mode Simulation).
                        </p>
                    </CardContent>
                </Card>
            )}

            {!isReadOnly && (
                <div className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                    <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
                    <p>
                        Tu peux saisir une note numérique,{" "}
                        <code className="px-1 py-0.5 rounded bg-background border font-semibold text-red-600 dark:text-red-400">ABS</code>{" "}
                        (compté comme 0) ou{" "}
                        <code className="px-1 py-0.5 rounded bg-background border font-semibold text-amber-700 dark:text-amber-300">ABSEXC</code>{" "}
                        (non compté, coefficient retiré). Les deux comptent comme une note saisie pour accéder aux classements.
                    </p>
                </div>
            )}

            {/* UEs Accordion */}
            {displayedUes.length === 0 ? (
                <Card className="border-2 border-dashed">
                    <CardContent className="p-12 text-center">
                        <BookOpen className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                        <h3 className="text-xl font-bold mb-2">Aucune UE définie</h3>
                        <p className="text-muted-foreground">
                            Ce semestre n&apos;a pas encore d&apos;UE configurées.
                        </p>
                    </CardContent>
                </Card>
            ) : (
                <Accordion type="multiple" className="space-y-3 md:space-y-4" defaultValue={displayedUes.map((ue) => ue.id)}>
                    {displayedUes.map((ue, ueIndex) => {
                        const ueAverage = calculateUEAverage(ue);
                        const realUeAverage = isSimulating && ues[ueIndex] ? calculateUEAverage(ues[ueIndex]) : null;
                        const ueDelta =
                            isSimulating && ueAverage !== null && realUeAverage !== null
                                ? Math.round((ueAverage - realUeAverage) * 100) / 100
                                : null;
                        const isHorsUE = ue.ects <= 0 && ue.coefficient <= 0;
                        const isValidated = !isHorsUE && ueAverage !== null && ueAverage >= 10;

                        return (
                            <AccordionItem key={ue.id} value={ue.id} className="border rounded-lg">
                                <AccordionTrigger className="px-3 md:px-6 hover:no-underline cursor-pointer">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between w-full mr-2 md:mr-4 gap-2">
                                        <div className="flex flex-wrap items-center gap-1 md:gap-3">
                                            <Badge variant="outline" className="text-xs">{ue.code}</Badge>
                                            <span className="font-semibold text-sm md:text-base">{ue.name}</span>
                                            <div className="flex gap-1">
                                                <Badge variant="secondary" className="text-xs">
                                                    {isHorsUE ? "Hors UE" : `${ue.ects} ECTS`}
                                                </Badge>
                                                {!isHorsUE && (
                                                    <Badge variant="outline" className="text-xs hidden sm:inline-flex">
                                                        Coef {ue.coefficient}
                                                    </Badge>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 self-end sm:self-auto">
                                            {ueDelta !== null && ueDelta !== 0 && (
                                                <Badge
                                                    variant="outline"
                                                    className={`text-xs ${
                                                        ueDelta > 0
                                                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                                            : "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30"
                                                    }`}
                                                >
                                                    {ueDelta > 0 ? `+${ueDelta.toFixed(2)}` : ueDelta.toFixed(2)}
                                                </Badge>
                                            )}
                                            {ueAverage !== null ? (
                                                <Badge
                                                    variant={isHorsUE ? "secondary" : isValidated ? "default" : "destructive"}
                                                    className="text-sm md:text-base px-2 md:px-3 py-1"
                                                >
                                                    {ueAverage.toFixed(2)}/20
                                                </Badge>
                                            ) : (
                                                <Badge variant="outline" className="text-sm md:text-base px-2 md:px-3 py-1">
                                                    -/20
                                                </Badge>
                                            )}
                                            {isValidated && (
                                                <Badge className="bg-green-500 text-xs">✓</Badge>
                                            )}
                                        </div>
                                    </div>
                                </AccordionTrigger>
                                <AccordionContent className="px-3 md:px-6 pb-4 md:pb-6">
                                    <div className="space-y-4 md:space-y-6">
                                        {ue.modules.map((module, moduleIndex) => {
                                            const moduleAverage = calculateModuleAverage(module);
                                            const realModule = isSimulating ? ues[ueIndex]?.modules[moduleIndex] : undefined;
                                            const realModuleAverage = realModule ? calculateModuleAverage(realModule) : null;
                                            const moduleDelta =
                                                isSimulating && moduleAverage !== null && realModuleAverage !== null
                                                    ? Math.round((moduleAverage - realModuleAverage) * 100) / 100
                                                    : null;

                                            return (
                                                <Card key={module.id}>
                                                    <CardHeader className="py-3 md:py-4 px-3 md:px-6">
                                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                            <div className="flex flex-wrap items-center gap-1 md:gap-3">
                                                                <Badge variant="outline" className="text-xs">{module.code}</Badge>
                                                                <CardTitle className="text-sm md:text-base">{module.name}</CardTitle>
                                                                <Badge variant="secondary" className="text-xs">Coef {module.coefficient}</Badge>
                                                            </div>
                                                            <div className="flex items-center gap-2 self-end sm:self-auto">
                                                                {moduleDelta !== null && moduleDelta !== 0 && (
                                                                    <Badge
                                                                        variant="outline"
                                                                        className={`text-[11px] ${
                                                                            moduleDelta > 0
                                                                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                                                                : "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30"
                                                                        }`}
                                                                    >
                                                                        {moduleDelta > 0 ? `+${moduleDelta.toFixed(2)}` : moduleDelta.toFixed(2)}
                                                                    </Badge>
                                                                )}
                                                                <Calculator className="h-4 w-4 text-muted-foreground" />
                                                                {moduleAverage !== null ? (
                                                                    <span className={`font-bold ${moduleAverage >= 10 ? "text-green-600" : "text-red-600"}`}>
                                                                        {moduleAverage.toFixed(2)}/20
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-muted-foreground">-/20</span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </CardHeader>
                                                    <CardContent className="pt-0 px-3 md:px-6">
                                                        {module.grades.length === 0 ? (
                                                            <p className="text-muted-foreground text-center py-4">
                                                                Aucune note définie pour ce module
                                                            </p>
                                                        ) : (
                                                            <>
                                                                {/* Mobile view - cards */}
                                                                <div className="md:hidden space-y-3">
                                                                    {module.grades.map((grade, gradeIndex) => {
                                                                        const hasSubGrades = Boolean(grade.subGrades && grade.subGrades.length > 0);
                                                                        const effectiveValue = resolveGradeEntryValue(grade);
                                                                        const isExcused = isGradeEntryExcused(grade);
                                                                        const realGradeEntry = realModule?.grades[gradeIndex];
                                                                        const realEffectiveValue = realGradeEntry
                                                                            ? resolveGradeEntryValue(realGradeEntry)
                                                                            : null;
                                                                        const isSimulatedDiff =
                                                                            isSimulating &&
                                                                            (effectiveValue !== realEffectiveValue ||
                                                                                (grade.status ?? null) !== (realGradeEntry?.status ?? null));
                                                                        const normalized = effectiveValue !== null
                                                                            ? (effectiveValue / grade.maxGrade) * 20
                                                                            : null;
                                                                        const isExpanded = Boolean(expandedGrades[grade.id]);

                                                                        return (
                                                                            <div
                                                                                key={grade.id}
                                                                                className={`border rounded-lg p-3 space-y-2 ${
                                                                                    isSimulatedDiff
                                                                                        ? "border-violet-500/50 bg-violet-500/[0.06]"
                                                                                        : ""
                                                                                }`}
                                                                            >
                                                                                <div className="flex items-center justify-between gap-2">
                                                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                                                        <span className="font-medium text-sm">{grade.name}</span>
                                                                                        {isSimulatedDiff && (
                                                                                            <Badge
                                                                                                variant="outline"
                                                                                                className="text-[10px] px-1.5 py-0 border-violet-500/40 text-violet-700 dark:text-violet-300"
                                                                                            >
                                                                                                réel: {realGradeEntry?.status ?? (realEffectiveValue !== null ? realEffectiveValue : "-")}
                                                                                            </Badge>
                                                                                        )}
                                                                                    </div>
                                                                                    <Badge variant="outline" className="text-xs">
                                                                                        {grade.type}
                                                                                    </Badge>
                                                                                </div>
                                                                                <div className="flex items-center justify-between gap-2">
                                                                                    <span className={`text-xs text-muted-foreground ${isExcused ? "line-through opacity-60" : ""}`}>
                                                                                        Coef {grade.coefficient}
                                                                                    </span>
                                                                                    <div className="flex items-center gap-1.5">
                                                                                        {hasSubGrades ? (
                                                                                            <Button
                                                                                                type="button"
                                                                                                variant="secondary"
                                                                                                size="sm"
                                                                                                onClick={() => toggleExpanded(grade.id)}
                                                                                                className="h-8 text-xs cursor-pointer gap-1"
                                                                                            >
                                                                                                <span className="font-semibold">
                                                                                                    {isExcused
                                                                                                        ? "ABSEXC"
                                                                                                        : effectiveValue !== null
                                                                                                        ? effectiveValue.toFixed(2)
                                                                                                        : "-"}
                                                                                                </span>
                                                                                                <span className="text-muted-foreground">
                                                                                                    ({grade.subGrades!.filter(isSubGradeFilled).length}/{grade.subGrades!.length})
                                                                                                </span>
                                                                                                {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                                                                            </Button>
                                                                                        ) : (
                                                                                            <>
                                                                                                <Input
                                                                                                    type="text"
                                                                                                    data-grade-input="true"
                                                                                                    value={
                                                                                                        rawGradeInputs[grade.id] ??
                                                                                                        formatGradeEntryInput(grade)
                                                                                                    }
                                                                                                    onChange={(e) =>
                                                                                                        handleGradeChange(ueIndex, moduleIndex, gradeIndex, e.target.value)
                                                                                                    }
                                                                                                    onBlur={() => handleGradeBlur(grade.id)}
                                                                                                    onKeyDown={handleGradeInputKeyDown}
                                                                                                    disabled={isReadOnly}
                                                                                                    className={`w-20 text-center h-8 ${
                                                                                                        isSimulatedDiff
                                                                                                            ? "border-violet-500/60"
                                                                                                            : grade.status === "ABS"
                                                                                                            ? "border-red-500/50 text-red-600 dark:text-red-400 font-semibold"
                                                                                                            : grade.status === "ABSEXC"
                                                                                                            ? "border-amber-500/50 text-amber-700 dark:text-amber-300 font-semibold"
                                                                                                            : ""
                                                                                                    }`}
                                                                                                    placeholder="-"
                                                                                                />
                                                                                                {!isReadOnly && (
                                                                                                    <Button
                                                                                                        type="button"
                                                                                                        variant="ghost"
                                                                                                        size="icon"
                                                                                                        onClick={() => handleEnableSubGrades(ueIndex, moduleIndex, gradeIndex)}
                                                                                                        title="Décomposer en plusieurs sous-notes (ex: TD 1, TD 2...)"
                                                                                                        className="h-8 w-8 cursor-pointer text-muted-foreground hover:text-primary"
                                                                                                    >
                                                                                                        <ListPlus className="h-4 w-4" />
                                                                                                    </Button>
                                                                                                )}
                                                                                            </>
                                                                                        )}
                                                                                        <span className="text-xs text-muted-foreground">/{grade.maxGrade}</span>
                                                                                        <span className="text-xs">→</span>
                                                                                        {isExcused ? (
                                                                                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500/40 text-amber-700 dark:text-amber-300">
                                                                                                Excusé
                                                                                            </Badge>
                                                                                        ) : normalized !== null ? (
                                                                                            <span className={`font-medium text-sm ${normalized >= 10 ? "text-green-600" : "text-red-600"}`}>
                                                                                                {normalized.toFixed(1)}
                                                                                            </span>
                                                                                        ) : (
                                                                                            <span className="text-muted-foreground text-sm">-</span>
                                                                                        )}
                                                                                    </div>
                                                                                </div>
                                                                                {hasSubGrades && isExpanded && (
                                                                                    <div className="pt-2">
                                                                                        {renderSubGradesEditor(
                                                                                            ueIndex,
                                                                                            moduleIndex,
                                                                                            gradeIndex,
                                                                                            grade.subGrades!,
                                                                                            grade.name,
                                                                                            grade.maxGrade
                                                                                        )}
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>

                                                                {/* Desktop view - table */}
                                                                <div className="hidden md:block">
                                                                    <Table>
                                                                        <TableHeader>
                                                                            <TableRow>
                                                                                <TableHead>Évaluation</TableHead>
                                                                                <TableHead>Type</TableHead>
                                                                                <TableHead className="text-center">Coef</TableHead>
                                                                                <TableHead className="text-center">Note / Sous-notes</TableHead>
                                                                                <TableHead className="text-center">Max</TableHead>
                                                                                <TableHead className="text-center">/20</TableHead>
                                                                            </TableRow>
                                                                        </TableHeader>
                                                                        <TableBody>
                                                                            {module.grades.map((grade, gradeIndex) => {
                                                                                const hasSubGrades = Boolean(grade.subGrades && grade.subGrades.length > 0);
                                                                                const effectiveValue = resolveGradeEntryValue(grade);
                                                                                const isExcused = isGradeEntryExcused(grade);
                                                                                const realGradeEntry = realModule?.grades[gradeIndex];
                                                                                const realEffectiveValue = realGradeEntry
                                                                                    ? resolveGradeEntryValue(realGradeEntry)
                                                                                    : null;
                                                                                const isSimulatedDiff =
                                                                                    isSimulating &&
                                                                                    (effectiveValue !== realEffectiveValue ||
                                                                                        (grade.status ?? null) !== (realGradeEntry?.status ?? null));
                                                                                const normalized = effectiveValue !== null
                                                                                    ? (effectiveValue / grade.maxGrade) * 20
                                                                                    : null;
                                                                                const isExpanded = Boolean(expandedGrades[grade.id]);

                                                                                return (
                                                                                    <Fragment key={grade.id}>
                                                                                        <TableRow
                                                                                            className={
                                                                                                isSimulatedDiff
                                                                                                    ? "bg-violet-500/[0.06] hover:bg-violet-500/[0.1]"
                                                                                                    : undefined
                                                                                            }
                                                                                        >
                                                                                            <TableCell className="font-medium">
                                                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                                                    <span>{grade.name}</span>
                                                                                                    {isSimulatedDiff && (
                                                                                                        <Badge
                                                                                                            variant="outline"
                                                                                                            className="text-[10px] px-1.5 py-0 border-violet-500/40 text-violet-700 dark:text-violet-300"
                                                                                                        >
                                                                                                            réel: {realGradeEntry?.status ?? (realEffectiveValue !== null ? realEffectiveValue : "-")}
                                                                                                        </Badge>
                                                                                                    )}
                                                                                                </div>
                                                                                            </TableCell>
                                                                                            <TableCell>
                                                                                                <Badge variant="outline" className="text-xs">
                                                                                                    {getGradeTypeLabel(grade.type)}
                                                                                                </Badge>
                                                                                            </TableCell>
                                                                                            <TableCell className={`text-center ${isExcused ? "line-through text-muted-foreground opacity-60" : ""}`}>
                                                                                                {grade.coefficient}
                                                                                            </TableCell>
                                                                                            <TableCell className="text-center">
                                                                                                {hasSubGrades ? (
                                                                                                    <Button
                                                                                                        type="button"
                                                                                                        variant="secondary"
                                                                                                        size="sm"
                                                                                                        onClick={() => toggleExpanded(grade.id)}
                                                                                                        className="cursor-pointer gap-1.5"
                                                                                                    >
                                                                                                        <span className="font-semibold">
                                                                                                            {isExcused
                                                                                                                ? "ABSEXC"
                                                                                                                : effectiveValue !== null
                                                                                                                ? effectiveValue.toFixed(2)
                                                                                                                : "-"}
                                                                                                        </span>
                                                                                                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                                                                                            ∑ {grade.subGrades!.filter(isSubGradeFilled).length}/{grade.subGrades!.length} notes
                                                                                                        </Badge>
                                                                                                        {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                                                                                    </Button>
                                                                                                ) : (
                                                                                                    <div className="inline-flex items-center justify-center gap-1.5">
                                                                                                        <Input
                                                                                                            type="text"
                                                                                                            data-grade-input="true"
                                                                                                            value={
                                                                                                                rawGradeInputs[grade.id] ??
                                                                                                                formatGradeEntryInput(grade)
                                                                                                            }
                                                                                                            onChange={(e) =>
                                                                                                                handleGradeChange(ueIndex, moduleIndex, gradeIndex, e.target.value)
                                                                                                            }
                                                                                                            onBlur={() => handleGradeBlur(grade.id)}
                                                                                                            onKeyDown={handleGradeInputKeyDown}
                                                                                                            disabled={isReadOnly}
                                                                                                            className={`w-24 text-center ${
                                                                                                                isSimulatedDiff
                                                                                                                    ? "border-violet-500/60"
                                                                                                                    : grade.status === "ABS"
                                                                                                                    ? "border-red-500/50 text-red-600 dark:text-red-400 font-semibold"
                                                                                                                    : grade.status === "ABSEXC"
                                                                                                                    ? "border-amber-500/50 text-amber-700 dark:text-amber-300 font-semibold"
                                                                                                                    : ""
                                                                                                            }`}
                                                                                                            placeholder="-"
                                                                                                        />
                                                                                                        {!isReadOnly && (
                                                                                                            <Button
                                                                                                                type="button"
                                                                                                                variant="ghost"
                                                                                                                size="icon"
                                                                                                                onClick={() => handleEnableSubGrades(ueIndex, moduleIndex, gradeIndex)}
                                                                                                                title="Décomposer en plusieurs sous-notes (ex: TD 1, TD 2...)"
                                                                                                                className="h-8 w-8 cursor-pointer text-muted-foreground hover:text-primary"
                                                                                                            >
                                                                                                                <ListPlus className="h-4 w-4" />
                                                                                                            </Button>
                                                                                                        )}
                                                                                                    </div>
                                                                                                )}
                                                                                            </TableCell>
                                                                                            <TableCell className="text-center text-muted-foreground">
                                                                                                /{grade.maxGrade}
                                                                                            </TableCell>
                                                                                            <TableCell className="text-center">
                                                                                                {isExcused ? (
                                                                                                    <Badge variant="outline" className="text-xs border-amber-500/40 text-amber-700 dark:text-amber-300">
                                                                                                        Excusé
                                                                                                    </Badge>
                                                                                                ) : normalized !== null ? (
                                                                                                    <span className={`font-medium ${normalized >= 10 ? "text-green-600" : "text-red-600"}`}>
                                                                                                        {normalized.toFixed(2)}
                                                                                                    </span>
                                                                                                ) : (
                                                                                                    <span className="text-muted-foreground">-</span>
                                                                                                )}
                                                                                            </TableCell>
                                                                                        </TableRow>
                                                                                        {hasSubGrades && isExpanded && (
                                                                                            <TableRow className="hover:bg-transparent">
                                                                                                <TableCell colSpan={6} className="pt-1 pb-3">
                                                                                                    {renderSubGradesEditor(
                                                                                                        ueIndex,
                                                                                                        moduleIndex,
                                                                                                        gradeIndex,
                                                                                                        grade.subGrades!,
                                                                                                        grade.name,
                                                                                                        grade.maxGrade
                                                                                                    )}
                                                                                                </TableCell>
                                                                                            </TableRow>
                                                                                        )}
                                                                                    </Fragment>
                                                                                );
                                                                            })}
                                                                        </TableBody>
                                                                    </Table>
                                                                </div>
                                                            </>
                                                        )}
                                                    </CardContent>
                                                </Card>
                                            );
                                        })}
                                    </div>
                                </AccordionContent>
                            </AccordionItem>
                        );
                    })}
                </Accordion>
            )}

            {/* Save button at bottom */}
            {hasChanges && !semester.locked && !isSimulating && (
                <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:bottom-6 z-40">
                    <Button
                        onClick={handleSave}
                        disabled={saving}
                        size="lg"
                        className="shadow-lg w-full md:w-auto cursor-pointer"
                    >
                        {saving ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                            <Save className="h-4 w-4 mr-2" />
                        )}
                        <span className="md:hidden">Enregistrer</span>
                        <span className="hidden md:inline">Enregistrer les modifications</span>
                    </Button>
                </div>
            )}
        </div>
    );
}
