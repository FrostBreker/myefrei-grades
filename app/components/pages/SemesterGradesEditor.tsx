"use client";

import { Fragment, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
    Lock
} from "lucide-react";
import { UserSemester, UE, SubGradeEntry } from "@lib/grades/types";
import {
    calculateModuleAverage,
    calculateUEAverage,
    calculateSemesterAverage,
    calculateSubGradesAverage,
    getDisplaySemesterLabel,
    normalizeUEsWithSubGrades,
    resolveGradeEntryValue
} from "@lib/grades/utils";

interface SemesterGradesEditorProps {
    semester: UserSemester;
    onBack: () => void;
    onUpdate: (semester: UserSemester) => void;
}

const getGradeTypeLabel = (type: string): string => {
    const labels: Record<string, string> = {
        TP: "Travaux Pratiques",
        TD: "Travaux Dirigés",
        PRJ: "Projet",
        DE: "Devoir Écrit",
        CC: "Contrôle Continu",
        CO: "Contrôle Oral",
        CE: "Contrôle Écrit",
        TOEIC: "TOEIC",
        AUTRE: "Autre"
    };
    return labels[type] || type;
};

export default function SemesterGradesEditor({ semester, onBack, onUpdate }: SemesterGradesEditorProps) {
    const [ues, setUes] = useState<UE[]>(() => normalizeUEsWithSubGrades(semester.ues));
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

    const toggleExpanded = (gradeId: string) => {
        setExpandedGrades((prev) => ({ ...prev, [gradeId]: !prev[gradeId] }));
    };

    const updateUesState = (updater: (draft: UE[]) => void) => {
        setUes((prev) => {
            const draft: UE[] = structuredClone(prev);
            updater(draft);
            return normalizeUEsWithSubGrades(draft);
        });
        setHasChanges(true);
    };

    const handleGradeChange = (ueIndex: number, moduleIndex: number, gradeIndex: number, value: string) => {
        if (semester.locked) return;
        const currentGrade = ues[ueIndex].modules[moduleIndex].grades[gradeIndex];
        const numValue = value === "" ? null : parseFloat(value);

        if (numValue !== null && (Number.isNaN(numValue) || numValue < 0 || numValue > currentGrade.maxGrade)) {
            return;
        }

        updateUesState((draft) => {
            draft[ueIndex].modules[moduleIndex].grades[gradeIndex].grade = numValue;
        });
    };

    const handleEnableSubGrades = (ueIndex: number, moduleIndex: number, gradeIndex: number) => {
        if (semester.locked) return;
        const target = ues[ueIndex].modules[moduleIndex].grades[gradeIndex];
        const now = Date.now();
        const defaultMax = target.maxGrade || 20;

        updateUesState((draft) => {
            const g = draft[ueIndex].modules[moduleIndex].grades[gradeIndex];
            g.subGrades = [
                {
                    id: `SUB_${now}_1`,
                    name: `${g.name} 1`,
                    grade: g.grade,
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
        if (semester.locked) return;
        const target = ues[ueIndex].modules[moduleIndex].grades[gradeIndex];

        updateUesState((draft) => {
            const g = draft[ueIndex].modules[moduleIndex].grades[gradeIndex];
            const computed = calculateSubGradesAverage(g.subGrades, g.maxGrade);
            g.grade = computed;
            delete g.subGrades;
        });
        setExpandedGrades((prev) => ({ ...prev, [target.id]: false }));
    };

    const handleAddSubGrade = (ueIndex: number, moduleIndex: number, gradeIndex: number) => {
        if (semester.locked) return;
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
        if (semester.locked) return;
        const target = ues[ueIndex].modules[moduleIndex].grades[gradeIndex];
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
        if (semester.locked) return;
        const targetSub = ues[ueIndex].modules[moduleIndex].grades[gradeIndex].subGrades?.[subIndex];
        if (!targetSub) return;

        if (field === "name") {
            updateUesState((draft) => {
                const sg = draft[ueIndex].modules[moduleIndex].grades[gradeIndex].subGrades?.[subIndex];
                if (sg) sg.name = rawValue;
            });
            return;
        }

        if (field === "grade") {
            const num = rawValue === "" ? null : parseFloat(rawValue);
            if (num !== null && (Number.isNaN(num) || num < 0 || num > targetSub.maxGrade)) {
                return;
            }
            updateUesState((draft) => {
                const sg = draft[ueIndex].modules[moduleIndex].grades[gradeIndex].subGrades?.[subIndex];
                if (sg) sg.grade = num;
            });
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

    const handleSave = async () => {
        if (semester.locked) return;
        setSaving(true);
        try {
            const response = await fetch("/api/grades/semesters", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    semesterId: semester._id,
                    ues
                })
            });

            const data = await response.json();

            if (data.success) {
                setHasChanges(false);
                onUpdate(data.semester);
                alert("✅ Notes enregistrées !");
            } else {
                alert(`❌ Erreur : ${data.error}`);
            }
        } catch (error) {
            console.error("Error saving grades:", error);
            alert("❌ Erreur lors de l'enregistrement");
        } finally {
            setSaving(false);
        }
    };

    const { average: semesterAverage } = calculateSemesterAverage(ues);
    const totalECTS = ues.reduce((sum, ue) => sum + Math.max(0, ue.ects), 0);
    const ectsObtained = ues.reduce((sum, ue) => {
        if (ue.ects <= 0) return sum;
        const avg = calculateUEAverage(ue);
        return sum + (avg !== null && avg >= 10 ? ue.ects : 0);
    }, 0);

    const renderSubGradesEditor = (
        ueIndex: number,
        moduleIndex: number,
        gradeIndex: number,
        subGrades: SubGradeEntry[],
        parentName: string,
        parentMaxGrade: number
    ) => {
        const enteredCount = subGrades.filter((s) => s.grade !== null).length;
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
                    {!semester.locked && (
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
                                disabled={semester.locked}
                                placeholder={`Note ${subIndex + 1}`}
                                className="h-8 text-xs flex-1 min-w-28"
                            />
                            <div className="flex items-center gap-1">
                                <Input
                                    type="number"
                                    min="0"
                                    max={sg.maxGrade}
                                    step="0.01"
                                    value={sg.grade ?? ""}
                                    onChange={(e) =>
                                        handleSubGradeFieldChange(ueIndex, moduleIndex, gradeIndex, subIndex, "grade", e.target.value)
                                    }
                                    disabled={semester.locked}
                                    placeholder="-"
                                    className="w-16 sm:w-20 h-8 text-center text-xs"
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
                                    disabled={semester.locked}
                                    title="Barème de cette sous-note (ex: 20 ou 10)"
                                    className="w-14 h-8 text-center text-xs"
                                />
                            </div>
                            <div className="flex items-center gap-1">
                                <span className="text-xs text-muted-foreground">Coef</span>
                                <Input
                                    type="number"
                                    min="0.1"
                                    step="0.1"
                                    value={sg.coefficient}
                                    onChange={(e) =>
                                        handleSubGradeFieldChange(ueIndex, moduleIndex, gradeIndex, subIndex, "coefficient", e.target.value)
                                    }
                                    disabled={semester.locked}
                                    className="w-14 h-8 text-center text-xs"
                                />
                            </div>
                            {!semester.locked && (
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

                {!semester.locked && (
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
        <div className="space-y-4 md:space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-2 md:gap-4">
                    <Button variant="ghost" size="sm" onClick={onBack} className="px-2 md:px-4 cursor-pointer">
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
                {!semester.locked && (
                    <Button
                        onClick={handleSave}
                        disabled={saving || !hasChanges || semester.locked}
                        size="default"
                        className="w-full sm:w-auto cursor-pointer"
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

            {/* Summary Card */}
            <Card>
                <CardContent className="p-4 md:p-6">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
                        <div className="text-center">
                            <div className="text-2xl md:text-3xl font-bold text-primary">
                                {semesterAverage !== null ? semesterAverage.toFixed(2) : "-"}
                            </div>
                            <div className="text-xs md:text-sm text-muted-foreground">Moyenne</div>
                        </div>
                        <div className="text-center">
                            <div className="text-2xl md:text-3xl font-bold">
                                {ectsObtained}/{totalECTS}
                            </div>
                            <div className="text-xs md:text-sm text-muted-foreground">ECTS</div>
                        </div>
                        <div className="text-center">
                            <div className="text-2xl md:text-3xl font-bold">{ues.length}</div>
                            <div className="text-xs md:text-sm text-muted-foreground">UEs</div>
                        </div>
                        <div className="text-center">
                            <div className="text-2xl md:text-3xl font-bold">
                                {ues.reduce((sum, ue) => sum + ue.modules.length, 0)}
                            </div>
                            <div className="text-xs md:text-sm text-muted-foreground">Modules</div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {semester.locked && (
                <Card className="border-amber-500/50 bg-amber-500/10">
                    <CardContent className="p-4 flex items-center justify-center gap-2 text-center">
                        <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <p className="text-sm text-amber-700 dark:text-amber-300">
                            L&apos;année académique <strong>{semester.academicYear}</strong> est clôturée. Vos notes sont conservées en lecture seule.
                        </p>
                    </CardContent>
                </Card>
            )}

            {/* UEs Accordion */}
            {ues.length === 0 ? (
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
                <Accordion type="multiple" className="space-y-3 md:space-y-4" defaultValue={ues.map((ue) => ue.id)}>
                    {ues.map((ue, ueIndex) => {
                        const ueAverage = calculateUEAverage(ue);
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
                                                                        const normalized = effectiveValue !== null
                                                                            ? (effectiveValue / grade.maxGrade) * 20
                                                                            : null;
                                                                        const isExpanded = Boolean(expandedGrades[grade.id]);

                                                                        return (
                                                                            <div key={grade.id} className="border rounded-lg p-3 space-y-2">
                                                                                <div className="flex items-center justify-between">
                                                                                    <span className="font-medium text-sm">{grade.name}</span>
                                                                                    <Badge variant="outline" className="text-xs">
                                                                                        {grade.type}
                                                                                    </Badge>
                                                                                </div>
                                                                                <div className="flex items-center justify-between gap-2">
                                                                                    <span className="text-xs text-muted-foreground">Coef {grade.coefficient}</span>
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
                                                                                                    {effectiveValue !== null ? effectiveValue.toFixed(2) : "-"}
                                                                                                </span>
                                                                                                <span className="text-muted-foreground">
                                                                                                    ({grade.subGrades!.filter((s) => s.grade !== null).length}/{grade.subGrades!.length})
                                                                                                </span>
                                                                                                {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                                                                            </Button>
                                                                                        ) : (
                                                                                            <>
                                                                                                <Input
                                                                                                    type="number"
                                                                                                    min="0"
                                                                                                    max={grade.maxGrade}
                                                                                                    step="0.01"
                                                                                                    value={grade.grade ?? ""}
                                                                                                    onChange={(e) =>
                                                                                                        handleGradeChange(ueIndex, moduleIndex, gradeIndex, e.target.value)
                                                                                                    }
                                                                                                    disabled={semester.locked}
                                                                                                    className="w-16 text-center h-8"
                                                                                                    placeholder="-"
                                                                                                />
                                                                                                {!semester.locked && (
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
                                                                                        {normalized !== null ? (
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
                                                                                const normalized = effectiveValue !== null
                                                                                    ? (effectiveValue / grade.maxGrade) * 20
                                                                                    : null;
                                                                                const isExpanded = Boolean(expandedGrades[grade.id]);

                                                                                return (
                                                                                    <Fragment key={grade.id}>
                                                                                        <TableRow>
                                                                                            <TableCell className="font-medium">
                                                                                                {grade.name}
                                                                                            </TableCell>
                                                                                            <TableCell>
                                                                                                <Badge variant="outline" className="text-xs">
                                                                                                    {getGradeTypeLabel(grade.type)}
                                                                                                </Badge>
                                                                                            </TableCell>
                                                                                            <TableCell className="text-center">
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
                                                                                                            {effectiveValue !== null ? effectiveValue.toFixed(2) : "-"}
                                                                                                        </span>
                                                                                                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                                                                                            ∑ {grade.subGrades!.filter((s) => s.grade !== null).length}/{grade.subGrades!.length} notes
                                                                                                        </Badge>
                                                                                                        {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                                                                                    </Button>
                                                                                                ) : (
                                                                                                    <div className="inline-flex items-center justify-center gap-1.5">
                                                                                                        <Input
                                                                                                            type="number"
                                                                                                            min="0"
                                                                                                            max={grade.maxGrade}
                                                                                                            step="0.01"
                                                                                                            value={grade.grade ?? ""}
                                                                                                            onChange={(e) =>
                                                                                                                handleGradeChange(ueIndex, moduleIndex, gradeIndex, e.target.value)
                                                                                                            }
                                                                                                            disabled={semester.locked}
                                                                                                            className="w-20 text-center"
                                                                                                            placeholder="-"
                                                                                                        />
                                                                                                        {!semester.locked && (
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
                                                                                                {normalized !== null ? (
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
            {hasChanges && !semester.locked && (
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
