"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    AlertTriangle,
    ChevronDown,
    ChevronRight,
    Copy,
    FileCode2,
    Loader2,
    Lock,
    LockOpen,
    Plus,
    RefreshCw,
    RotateCcw,
    Save,
    Send,
    Trash2,
} from "lucide-react";
import {
    AcademicYearTemplate,
    GradeEntry,
    GradeType,
    Module,
    SemesterData,
    UE,
} from "@lib/grades/types";
import { getDisplaySemesterLabel } from "@lib/grades/utils";
import { parseMyEfreiPaste } from "@lib/grades/myefreiParser";
import { computeTemplateSemesterDiff } from "@lib/governance/templateDiff";
import { toast } from "@components/ui/ToastProvider";

interface AccessibleTemplate extends AcademicYearTemplate {
    semesterLockStatus: { 1: boolean; 2: boolean };
}

const GRADE_TYPES: GradeType[] = ["CE", "DE", "CC", "TD", "TP", "PRJ", "CO", "TOEIC", "AUTRE"];

function newId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function DelegateTemplatesTab({
    isAdmin,
    onRequestCreated,
}: {
    isAdmin: boolean;
    onRequestCreated?: () => void;
}) {
    const [templates, setTemplates] = useState<AccessibleTemplate[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
    const [selectedSemesterNum, setSelectedSemesterNum] = useState<1 | 2>(1);

    const [draftSemester, setDraftSemester] = useState<SemesterData | null>(null);
    const [draftBranches, setDraftBranches] = useState<string[]>([]);
    const [newBranchInput, setNewBranchInput] = useState("");
    const [expandedUEs, setExpandedUEs] = useState<Record<string, boolean>>({});
    const [reason, setReason] = useState("");
    const [autoSync, setAutoSync] = useState(true);
    const [saving, setSaving] = useState(false);
    const [syncing, setSyncing] = useState(false);

    // Clone from another cohort (read-only) dialog
    const [cloneOpen, setCloneOpen] = useState(false);
    const [cloneSources, setCloneSources] = useState<AcademicYearTemplate[]>([]);
    const [loadingCloneSources, setLoadingCloneSources] = useState(false);
    const [selectedCloneSourceId, setSelectedCloneSourceId] = useState("");
    const [selectedCloneSem, setSelectedCloneSem] = useState<1 | 2>(1);

    // Import structure from MyEFREI paste dialog
    const [myEfreiOpen, setMyEfreiOpen] = useState(false);
    const [myEfreiText, setMyEfreiText] = useState("");

    const initDraftFromTemplate = useCallback(
        (template: AccessibleTemplate | null, semNum: 1 | 2) => {
            if (!template) {
                setDraftSemester(null);
                setDraftBranches([]);
                return;
            }
            const sem = template.semesters.find((s) => s.semester === semNum);
            const cloned: SemesterData = sem
                ? JSON.parse(JSON.stringify(sem))
                : {
                      semester: semNum,
                      name: `Semestre ${semNum}`,
                      ues: [],
                      totalECTS: 30,
                  };
            setDraftSemester(cloned);
            setDraftBranches([...(template.branches || [])]);
            const initialExpanded: Record<string, boolean> = {};
            cloned.ues.forEach((u, idx) => {
                initialExpanded[u.id] = idx === 0;
            });
            setExpandedUEs(initialExpanded);
        },
        []
    );

    const loadTemplates = useCallback(
        async (preferredTemplateId?: string, preferredSem?: 1 | 2) => {
            try {
                const res = await fetch("/api/governance/templates");
                const data = await res.json();
                if (data.success) {
                    const list: AccessibleTemplate[] = data.templates || [];
                    setTemplates(list);
                    const nextId =
                        preferredTemplateId && list.some((t) => t._id === preferredTemplateId)
                            ? preferredTemplateId
                            : list[0]?._id || "";
                    setSelectedTemplateId(nextId);
                    const nextTpl = list.find((t) => t._id === nextId) || null;
                    initDraftFromTemplate(nextTpl, preferredSem ?? selectedSemesterNum);
                }
            } catch {
                toast.error("Impossible de charger les templates");
            } finally {
                setLoading(false);
            }
        },
        [initDraftFromTemplate, selectedSemesterNum]
    );

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            if (!cancelled) await loadTemplates();
        };
        void run();
        return () => {
            cancelled = true;
        };
    }, [loadTemplates]);

    const currentTemplate = useMemo(
        () => templates.find((t) => t._id === selectedTemplateId) || null,
        [templates, selectedTemplateId]
    );

    const currentOriginalSemester = useMemo(
        () => currentTemplate?.semesters.find((s) => s.semester === selectedSemesterNum),
        [currentTemplate, selectedSemesterNum]
    );

    const pendingDiffs = useMemo(() => {
        if (!currentTemplate || !draftSemester) return [];
        return computeTemplateSemesterDiff(
            currentOriginalSemester,
            draftSemester,
            currentTemplate.branches || [],
            draftBranches
        );
    }, [currentTemplate, currentOriginalSemester, draftSemester, draftBranches]);

    const isDirty = pendingDiffs.length > 0;

    const handleSelectTemplate = (id: string) => {
        if (isDirty && !window.confirm("Vous avez des modifications non enregistrées. Changer de maquette quand même ?")) {
            return;
        }
        setSelectedTemplateId(id);
        const tpl = templates.find((t) => t._id === id) || null;
        initDraftFromTemplate(tpl, selectedSemesterNum);
    };

    const handleSelectSemester = (semNum: 1 | 2) => {
        if (semNum === selectedSemesterNum) return;
        if (isDirty && !window.confirm("Vous avez des modifications non enregistrées. Changer de semestre quand même ?")) {
            return;
        }
        setSelectedSemesterNum(semNum);
        initDraftFromTemplate(currentTemplate, semNum);
    };

    const openCloneDialog = async () => {
        setCloneOpen(true);
        setSelectedCloneSem(selectedSemesterNum);
        if (cloneSources.length > 0) return;
        setLoadingCloneSources(true);
        try {
            const res = await fetch("/api/governance/templates?mode=clone_sources");
            const data = await res.json();
            if (data.success) {
                setCloneSources(data.templates || []);
            }
        } catch {
            toast.error("Impossible de charger les maquettes sources");
        } finally {
            setLoadingCloneSources(false);
        }
    };

    const handleApplyClone = (mode: "replace" | "append") => {
        const src = cloneSources.find((t) => t._id === selectedCloneSourceId);
        if (!src || !draftSemester) return;
        const srcSem = src.semesters.find((s) => s.semester === selectedCloneSem);
        if (!srcSem || srcSem.ues.length === 0) {
            toast.error("Aucune UE trouvée dans ce semestre source");
            return;
        }
        const clonedUEs: UE[] = srcSem.ues.map((u) => ({
            ...u,
            id: newId("ue"),
            modules: u.modules.map((m) => ({
                ...m,
                id: newId("mod"),
                grades: m.grades.map((g) => ({
                    ...g,
                    id: newId("g"),
                    grade: null,
                })),
            })),
        }));
        setDraftSemester((prev) =>
            prev
                ? {
                      ...prev,
                      ues: mode === "replace" ? clonedUEs : [...prev.ues, ...clonedUEs],
                  }
                : prev
        );
        toast.success(
            `${clonedUEs.length} UE importée(s) depuis ${src.filiere} ${src.groupe} (${src.academicYear}) en brouillon`
        );
        setCloneOpen(false);
    };

    const handleApplyMyEfreiStructure = () => {
        if (!draftSemester || !myEfreiText.trim()) return;
        const parsedModules = parseMyEfreiPaste(myEfreiText);
        if (parsedModules.length === 0) {
            toast.error("Aucun module détecté. Copiez-collez directement votre page de notes MyEFREI.");
            return;
        }
        let addedModules = 0;
        let addedEvals = 0;
        const nextUes: UE[] = JSON.parse(JSON.stringify(draftSemester.ues));
        let importedUe = nextUes.find((u) => u.code === "IMPORT");

        for (const pm of parsedModules) {
            let existingMod: Module | undefined;
            for (const u of nextUes) {
                existingMod = u.modules.find(
                    (m) =>
                        m.code.toUpperCase() === pm.rawCode.toUpperCase() ||
                        m.code.toUpperCase() === pm.shortCode.toUpperCase()
                );
                if (existingMod) break;
            }

            if (!existingMod) {
                if (!importedUe) {
                    importedUe = {
                        id: newId("ue"),
                        code: "IMPORT",
                        name: "UE Importée (à renommer / répartir)",
                        ects: 0,
                        coefficient: 1,
                        modules: [],
                    };
                    nextUes.push(importedUe);
                }
                existingMod = {
                    id: newId("mod"),
                    code: pm.rawCode,
                    name: pm.rawCode,
                    coefficient: 1,
                    grades: [],
                };
                importedUe.modules.push(existingMod);
                addedModules++;
            }

            for (const ev of pm.evaluations) {
                const already = existingMod.grades.some(
                    (g) => g.type === ev.type && g.name.toLowerCase() === ev.label.toLowerCase()
                );
                if (!already) {
                    existingMod.grades.push({
                        id: newId("g"),
                        type: ev.type,
                        name: ev.label || ev.type,
                        coefficient: ev.weight ?? 20,
                        grade: null,
                        maxGrade: ev.type === "TOEIC" ? 990 : 20,
                    });
                    addedEvals++;
                }
            }
        }

        setDraftSemester({ ...draftSemester, ues: nextUes });
        toast.success(
            `Structure analysée : +${addedModules} module(s) et +${addedEvals} évaluation(s) ajouté(s) au brouillon`
        );
        setMyEfreiText("");
        setMyEfreiOpen(false);
    };

    const isSemesterActuallyLocked = useMemo(() => {
        if (!currentTemplate) return false;
        return Boolean(currentTemplate.semesterLockStatus?.[selectedSemesterNum]);
    }, [currentTemplate, selectedSemesterNum]);

    const isLockedForDelegate = useMemo(() => {
        if (isAdmin) return false;
        return isSemesterActuallyLocked;
    }, [isSemesterActuallyLocked, isAdmin]);

    const updateUE = (ueId: string, patch: Partial<UE>) => {
        setDraftSemester((prev) =>
            prev
                ? {
                      ...prev,
                      ues: prev.ues.map((u) => (u.id === ueId ? { ...u, ...patch } : u)),
                  }
                : prev
        );
    };

    const addUE = () => {
        const id = newId("ue");
        const next: UE = {
            id,
            name: "Nouvelle UE",
            code: "UE",
            ects: 6,
            coefficient: 1,
            modules: [],
        };
        setDraftSemester((prev) => (prev ? { ...prev, ues: [...prev.ues, next] } : prev));
        setExpandedUEs((prev) => ({ ...prev, [id]: true }));
    };

    const removeUE = (ueId: string) => {
        setDraftSemester((prev) =>
            prev ? { ...prev, ues: prev.ues.filter((u) => u.id !== ueId) } : prev
        );
    };

    const addModule = (ueId: string) => {
        const mod: Module = {
            id: newId("mod"),
            name: "Nouveau module",
            code: "MOD",
            coefficient: 1,
            grades: [
                {
                    id: newId("g"),
                    type: "CE",
                    name: "Contrôle écrit",
                    coefficient: 40,
                    grade: null,
                    maxGrade: 20,
                },
                {
                    id: newId("g"),
                    type: "DE",
                    name: "Devoir écrit",
                    coefficient: 60,
                    grade: null,
                    maxGrade: 20,
                },
            ],
        };
        setDraftSemester((prev) =>
            prev
                ? {
                      ...prev,
                      ues: prev.ues.map((u) =>
                          u.id === ueId ? { ...u, modules: [...u.modules, mod] } : u
                      ),
                  }
                : prev
        );
    };

    const updateModule = (ueId: string, modId: string, patch: Partial<Module>) => {
        setDraftSemester((prev) =>
            prev
                ? {
                      ...prev,
                      ues: prev.ues.map((u) =>
                          u.id === ueId
                              ? {
                                    ...u,
                                    modules: u.modules.map((m) =>
                                        m.id === modId ? { ...m, ...patch } : m
                                    ),
                                }
                              : u
                      ),
                  }
                : prev
        );
    };

    const removeModule = (ueId: string, modId: string) => {
        setDraftSemester((prev) =>
            prev
                ? {
                      ...prev,
                      ues: prev.ues.map((u) =>
                          u.id === ueId
                              ? { ...u, modules: u.modules.filter((m) => m.id !== modId) }
                              : u
                      ),
                  }
                : prev
        );
    };

    const addGrade = (ueId: string, modId: string) => {
        const entry: GradeEntry = {
            id: newId("g"),
            type: "CC",
            name: "Évaluation",
            coefficient: 20,
            grade: null,
            maxGrade: 20,
        };
        setDraftSemester((prev) =>
            prev
                ? {
                      ...prev,
                      ues: prev.ues.map((u) =>
                          u.id === ueId
                              ? {
                                    ...u,
                                    modules: u.modules.map((m) =>
                                        m.id === modId ? { ...m, grades: [...m.grades, entry] } : m
                                    ),
                                }
                              : u
                      ),
                  }
                : prev
        );
    };

    const updateGrade = (ueId: string, modId: string, gradeId: string, patch: Partial<GradeEntry>) => {
        setDraftSemester((prev) =>
            prev
                ? {
                      ...prev,
                      ues: prev.ues.map((u) =>
                          u.id === ueId
                              ? {
                                    ...u,
                                    modules: u.modules.map((m) =>
                                        m.id === modId
                                            ? {
                                                  ...m,
                                                  grades: m.grades.map((g) =>
                                                      g.id === gradeId ? { ...g, ...patch } : g
                                                  ),
                                              }
                                            : m
                                    ),
                                }
                              : u
                      ),
                  }
                : prev
        );
    };

    const removeGrade = (ueId: string, modId: string, gradeId: string) => {
        setDraftSemester((prev) =>
            prev
                ? {
                      ...prev,
                      ues: prev.ues.map((u) =>
                          u.id === ueId
                              ? {
                                    ...u,
                                    modules: u.modules.map((m) =>
                                        m.id === modId
                                            ? { ...m, grades: m.grades.filter((g) => g.id !== gradeId) }
                                            : m
                                    ),
                                }
                              : u
                      ),
                  }
                : prev
        );
    };

    const handleAddBranch = () => {
        const cleaned = newBranchInput.trim().toUpperCase();
        if (!cleaned || draftBranches.includes(cleaned)) return;
        setDraftBranches((prev) => [...prev, cleaned]);
        setNewBranchInput("");
    };

    const handleSave = async () => {
        if (!currentTemplate || !draftSemester) return;
        setSaving(true);
        try {
            const totalECTS = draftSemester.ues.reduce((sum, u) => sum + (Number(u.ects) || 0), 0);
            const payloadSemester: SemesterData = {
                ...draftSemester,
                totalECTS,
            };

            const res = await fetch("/api/governance/templates", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    templateId: currentTemplate._id,
                    semester: selectedSemesterNum,
                    proposedSemester: payloadSemester,
                    proposedBranches: draftBranches,
                    reason: reason.trim() || undefined,
                    autoSync: !isLockedForDelegate && autoSync,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de l'enregistrement");
                return;
            }
            toast.success(data.message || "Enregistré");
            setReason("");
            if (data.mode === "request") {
                onRequestCreated?.();
            } else {
                await loadTemplates(currentTemplate._id, selectedSemesterNum);
            }
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setSaving(false);
        }
    };

    const handleSync = async () => {
        if (!currentTemplate) return;
        setSyncing(true);
        try {
            const res = await fetch("/api/governance/templates", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "sync", templateId: currentTemplate._id }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de la synchronisation");
                return;
            }
            toast.success(data.message || "Étudiants synchronisés");
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setSyncing(false);
        }
    };

    if (loading) {
        return (
            <div className="flex justify-center py-12">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
            </div>
        );
    }

    if (templates.length === 0) {
        return (
            <Card>
                <CardContent className="py-12 text-center text-muted-foreground space-y-3">
                    <p>
                        {isAdmin
                            ? "Aucun template trouvé pour votre promotion actuelle."
                            : "Aucun template accessible sur votre périmètre pour le moment."}
                    </p>
                    {isAdmin && (
                        <Button variant="outline" size="sm" asChild>
                            <Link href="/admin/year-templates">
                                Gérer tous les templates dans l&apos;admin
                            </Link>
                        </Button>
                    )}
                </CardContent>
            </Card>
        );
    }

    return (
        <div className="space-y-4">
            {/* Template & Semester selector bar */}
            <Card>
                <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-3">
                        <Select value={selectedTemplateId} onValueChange={handleSelectTemplate}>
                            <SelectTrigger className="w-72">
                                <SelectValue placeholder="Choisir un groupe..." />
                            </SelectTrigger>
                            <SelectContent>
                                {templates.map((t) => (
                                    <SelectItem key={t._id} value={t._id}>
                                        {t.academicYear} · {t.cursus} {t.filiere} — {t.groupe} (v{t.version})
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <div className="inline-flex rounded-md border p-0.5 bg-muted/40">
                            {([1, 2] as const).map((semNum) => {
                                const locked = currentTemplate?.semesterLockStatus?.[semNum];
                                const active = selectedSemesterNum === semNum;
                                return (
                                    <button
                                        key={semNum}
                                        type="button"
                                        onClick={() => handleSelectSemester(semNum)}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                                            active
                                                ? "bg-background shadow-xs text-foreground"
                                                : "text-muted-foreground hover:text-foreground"
                                        }`}
                                    >
                                        {locked ? (
                                            <Lock className="h-3.5 w-3.5 text-amber-500" />
                                        ) : (
                                            <LockOpen className="h-3.5 w-3.5 text-emerald-500" />
                                        )}
                                        {currentTemplate
                                            ? getDisplaySemesterLabel(currentTemplate.filiere, semNum)
                                            : `Semestre ${semNum}`}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {isLockedForDelegate ? (
                            <Badge variant="outline" className="border-amber-500 text-amber-600 gap-1 py-1">
                                <Lock className="h-3.5 w-3.5" />
                                Semestre verrouillé · Validation admin requise
                            </Badge>
                        ) : isAdmin && isSemesterActuallyLocked ? (
                            <Badge variant="outline" className="border-amber-500 text-amber-600 gap-1 py-1">
                                <Lock className="h-3.5 w-3.5" />
                                Verrouillé (délégués → requête) · Édition directe Admin
                            </Badge>
                        ) : (
                            <Badge variant="outline" className="border-emerald-500 text-emerald-600 gap-1 py-1">
                                <LockOpen className="h-3.5 w-3.5" />
                                Ouvert · Édition directe
                            </Badge>
                        )}

                        {!isLockedForDelegate && (
                            <>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={openCloneDialog}
                                    className="cursor-pointer"
                                    title="Importer des UE depuis une autre cohorte ou année (lecture seule)"
                                >
                                    <Copy className="h-4 w-4 mr-1.5" />
                                    Cloner UE
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setMyEfreiOpen(true)}
                                    className="cursor-pointer"
                                    title="Détecter les modules et évaluations depuis un copier-coller MyEFREI"
                                >
                                    <FileCode2 className="h-4 w-4 mr-1.5" />
                                    Import structure MyEFREI
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={handleSync}
                                    disabled={syncing}
                                    className="cursor-pointer"
                                    title="Propager les mises à jour de la maquette aux étudiants du groupe"
                                >
                                    {syncing ? (
                                        <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                                    ) : (
                                        <RefreshCw className="h-4 w-4 mr-1.5" />
                                    )}
                                    Synchroniser
                                </Button>
                            </>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* Branches management */}
            <Card>
                <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">Branches du groupe</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2">
                    {draftBranches.map((b) => (
                        <Badge key={b} variant="secondary" className="gap-1.5 px-2.5 py-1">
                            {b}
                            <button
                                type="button"
                                onClick={() => setDraftBranches((prev) => prev.filter((x) => x !== b))}
                                className="hover:text-destructive cursor-pointer"
                            >
                                ×
                            </button>
                        </Badge>
                    ))}
                    <div className="flex items-center gap-1.5">
                        <Input
                            value={newBranchInput}
                            onChange={(e) => setNewBranchInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleAddBranch();
                                }
                            }}
                            placeholder="ex: A, B, C..."
                            className="h-8 w-28 text-xs"
                        />
                        <Button size="sm" variant="outline" onClick={handleAddBranch} className="h-8 cursor-pointer">
                            <Plus className="h-3.5 w-3.5" />
                        </Button>
                    </div>
                </CardContent>
            </Card>

            {/* UEs / Modules / Grades editor */}
            {draftSemester && (
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <div>
                            <CardTitle className="text-base">
                                Maquette — {currentTemplate?.name} ({getDisplaySemesterLabel(currentTemplate?.filiere || "P1", selectedSemesterNum)})
                            </CardTitle>
                            <CardDescription>
                                {draftSemester.ues.length} UE ·{" "}
                                {draftSemester.ues.reduce((s, u) => s + (Number(u.ects) || 0), 0)} ECTS au total
                            </CardDescription>
                        </div>
                        <Button size="sm" variant="outline" onClick={addUE} className="cursor-pointer">
                            <Plus className="h-4 w-4 mr-1.5" />
                            Ajouter une UE
                        </Button>
                    </CardHeader>

                    <CardContent className="space-y-3">
                        {draftSemester.ues.length === 0 ? (
                            <p className="text-sm text-muted-foreground text-center py-6">
                                Aucune UE configurée pour ce semestre. Cliquez sur « Ajouter une UE ».
                            </p>
                        ) : (
                            draftSemester.ues.map((ue) => {
                                const isOpen = Boolean(expandedUEs[ue.id]);
                                return (
                                    <div key={ue.id} className="border rounded-lg overflow-hidden">
                                        <div className="bg-muted/30 p-3 flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setExpandedUEs((prev) => ({
                                                        ...prev,
                                                        [ue.id]: !prev[ue.id],
                                                    }))
                                                }
                                                className="cursor-pointer p-1 hover:bg-muted rounded"
                                            >
                                                {isOpen ? (
                                                    <ChevronDown className="h-4 w-4" />
                                                ) : (
                                                    <ChevronRight className="h-4 w-4" />
                                                )}
                                            </button>
                                            <Input
                                                value={ue.code}
                                                onChange={(e) => updateUE(ue.id, { code: e.target.value })}
                                                placeholder="Code UE"
                                                className="h-8 w-28 text-xs font-mono"
                                            />
                                            <Input
                                                value={ue.name}
                                                onChange={(e) => updateUE(ue.id, { name: e.target.value })}
                                                placeholder="Nom de l'UE"
                                                className="h-8 flex-1 min-w-44 text-xs"
                                            />
                                            <div className="flex items-center gap-1 text-xs">
                                                <span className="text-muted-foreground">ECTS</span>
                                                <Input
                                                    type="number"
                                                    step="0.5"
                                                    value={ue.ects}
                                                    onChange={(e) =>
                                                        updateUE(ue.id, { ects: parseFloat(e.target.value) || 0 })
                                                    }
                                                    className="h-8 w-16 text-xs"
                                                />
                                            </div>
                                            <div className="flex items-center gap-1 text-xs">
                                                <span className="text-muted-foreground">Coef</span>
                                                <Input
                                                    type="number"
                                                    step="0.5"
                                                    value={ue.coefficient}
                                                    onChange={(e) =>
                                                        updateUE(ue.id, {
                                                            coefficient: parseFloat(e.target.value) || 0,
                                                        })
                                                    }
                                                    className="h-8 w-16 text-xs"
                                                />
                                            </div>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8 cursor-pointer"
                                                onClick={() => removeUE(ue.id)}
                                                title="Supprimer l'UE"
                                            >
                                                <Trash2 className="h-4 w-4 text-destructive" />
                                            </Button>
                                        </div>

                                        {isOpen && (
                                            <div className="p-3 space-y-3">
                                                {ue.modules.map((mod) => (
                                                    <div key={mod.id} className="rounded-md border p-3 space-y-2.5 bg-background">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Input
                                                                value={mod.code}
                                                                onChange={(e) =>
                                                                    updateModule(ue.id, mod.id, { code: e.target.value })
                                                                }
                                                                placeholder="Code module"
                                                                className="h-8 w-36 text-xs font-mono"
                                                            />
                                                            <Input
                                                                value={mod.name}
                                                                onChange={(e) =>
                                                                    updateModule(ue.id, mod.id, { name: e.target.value })
                                                                }
                                                                placeholder="Nom du module"
                                                                className="h-8 flex-1 min-w-40 text-xs"
                                                            />
                                                            <div className="flex items-center gap-1 text-xs">
                                                                <span className="text-muted-foreground">Coef</span>
                                                                <Input
                                                                    type="number"
                                                                    step="0.5"
                                                                    value={mod.coefficient}
                                                                    onChange={(e) =>
                                                                        updateModule(ue.id, mod.id, {
                                                                            coefficient: parseFloat(e.target.value) || 0,
                                                                        })
                                                                    }
                                                                    className="h-8 w-16 text-xs"
                                                                />
                                                            </div>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-8 w-8 cursor-pointer"
                                                                onClick={() => removeModule(ue.id, mod.id)}
                                                                title="Supprimer le module"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                                            </Button>
                                                        </div>

                                                        <div className="space-y-1.5 pl-2 border-l-2 border-muted">
                                                            {mod.grades.map((g) => (
                                                                <div
                                                                    key={g.id}
                                                                    className="flex flex-wrap items-center gap-2 text-xs"
                                                                >
                                                                    <Select
                                                                        value={g.type}
                                                                        onValueChange={(v) =>
                                                                            updateGrade(ue.id, mod.id, g.id, {
                                                                                type: v as GradeType,
                                                                            })
                                                                        }
                                                                    >
                                                                        <SelectTrigger className="h-7 w-24 text-xs">
                                                                            <SelectValue />
                                                                        </SelectTrigger>
                                                                        <SelectContent>
                                                                            {GRADE_TYPES.map((gt) => (
                                                                                <SelectItem key={gt} value={gt}>
                                                                                    {gt}
                                                                                </SelectItem>
                                                                            ))}
                                                                        </SelectContent>
                                                                    </Select>
                                                                    <Input
                                                                        value={g.name}
                                                                        onChange={(e) =>
                                                                            updateGrade(ue.id, mod.id, g.id, {
                                                                                name: e.target.value,
                                                                            })
                                                                        }
                                                                        placeholder="Nom éval"
                                                                        className="h-7 flex-1 min-w-36 text-xs"
                                                                    />
                                                                    <div className="flex items-center gap-1">
                                                                        <span className="text-muted-foreground">Coef</span>
                                                                        <Input
                                                                            type="number"
                                                                            step="1"
                                                                            value={g.coefficient}
                                                                            onChange={(e) =>
                                                                                updateGrade(ue.id, mod.id, g.id, {
                                                                                    coefficient:
                                                                                        parseFloat(e.target.value) || 0,
                                                                                })
                                                                            }
                                                                            className="h-7 w-16 text-xs"
                                                                        />
                                                                    </div>
                                                                    <div className="flex items-center gap-1">
                                                                        <span className="text-muted-foreground">/</span>
                                                                        <Input
                                                                            type="number"
                                                                            step="1"
                                                                            value={g.maxGrade}
                                                                            onChange={(e) =>
                                                                                updateGrade(ue.id, mod.id, g.id, {
                                                                                    maxGrade:
                                                                                        parseFloat(e.target.value) || 20,
                                                                                })
                                                                            }
                                                                            className="h-7 w-14 text-xs"
                                                                        />
                                                                    </div>
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-7 w-7 cursor-pointer"
                                                                        onClick={() => removeGrade(ue.id, mod.id, g.id)}
                                                                    >
                                                                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                                                    </Button>
                                                                </div>
                                                            ))}
                                                            <Button
                                                                size="sm"
                                                                variant="ghost"
                                                                onClick={() => addGrade(ue.id, mod.id)}
                                                                className="h-7 text-xs cursor-pointer"
                                                            >
                                                                <Plus className="h-3 w-3 mr-1" />
                                                                Ajouter une évaluation
                                                            </Button>
                                                        </div>
                                                    </div>
                                                ))}

                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => addModule(ue.id)}
                                                    className="cursor-pointer"
                                                >
                                                    <Plus className="h-3.5 w-3.5 mr-1.5" />
                                                    Ajouter un module à {ue.code || "cette UE"}
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}

                        {/* Pre-save validation & diff summary */}
                        {draftSemester && (
                            (() => {
                                const totalEcts = draftSemester.ues.reduce(
                                    (s, u) => s + (Number(u.ects) || 0),
                                    0
                                );
                                const emptyModules = draftSemester.ues.flatMap((u) =>
                                    u.modules.filter((m) => m.grades.length === 0)
                                );
                                return (
                                    <div className="space-y-2 pt-2">
                                        {totalEcts > 0 && totalEcts !== 30 && (
                                            <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-400 flex items-center gap-2">
                                                <AlertTriangle className="h-4 w-4 shrink-0" />
                                                Total ECTS actuel : <strong>{totalEcts}</strong> (un semestre standard fait généralement 30 ECTS).
                                            </div>
                                        )}
                                        {emptyModules.length > 0 && (
                                            <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-400 flex items-center gap-2">
                                                <AlertTriangle className="h-4 w-4 shrink-0" />
                                                {emptyModules.length} module(s) sans aucune évaluation.
                                            </div>
                                        )}
                                        {pendingDiffs.length > 0 && (
                                            <div className="rounded-md border bg-muted/40 p-3 text-xs space-y-1.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="font-semibold">
                                                        Aperçu des modifications ({pendingDiffs.length})
                                                    </span>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-6 text-xs cursor-pointer"
                                                        onClick={() =>
                                                            initDraftFromTemplate(currentTemplate, selectedSemesterNum)
                                                        }
                                                    >
                                                        <RotateCcw className="h-3 w-3 mr-1" />
                                                        Annuler brouillon
                                                    </Button>
                                                </div>
                                                <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground max-h-32 overflow-y-auto">
                                                    {pendingDiffs.map((d, i) => (
                                                        <li key={i}>{d}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                    </div>
                                );
                            })()
                        )}

                        {/* Save / Submit bar */}
                        <div className="pt-4 border-t flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                            {isLockedForDelegate ? (
                                <Input
                                    value={reason}
                                    onChange={(e) => setReason(e.target.value)}
                                    placeholder="Expliquez brièvement la raison de la modification pour l'administrateur..."
                                    className="flex-1"
                                />
                            ) : (
                                <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                                    <Checkbox
                                        checked={autoSync}
                                        onCheckedChange={(v) => setAutoSync(Boolean(v))}
                                    />
                                    <span>
                                        Synchroniser automatiquement tous les étudiants de cette cohorte à l&apos;enregistrement
                                    </span>
                                </label>
                            )}

                            <Button
                                onClick={handleSave}
                                disabled={saving || !isDirty}
                                className="cursor-pointer shrink-0"
                            >
                                {saving ? (
                                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                                ) : isLockedForDelegate ? (
                                    <Send className="h-4 w-4 mr-1.5" />
                                ) : (
                                    <Save className="h-4 w-4 mr-1.5" />
                                )}
                                {isLockedForDelegate
                                    ? "Soumettre pour validation Admin"
                                    : "Enregistrer la maquette"}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Read-only Clone Dialog */}
            <Dialog open={cloneOpen} onOpenChange={setCloneOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Cloner depuis une autre maquette (lecture seule)</DialogTitle>
                        <DialogDescription>
                            Importez les UE et modules d&apos;une autre cohorte ou d&apos;une année précédente dans votre brouillon, sans modifier la maquette source.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                        {loadingCloneSources ? (
                            <div className="flex justify-center py-6">
                                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                            </div>
                        ) : (
                            <>
                                <Select value={selectedCloneSourceId} onValueChange={setSelectedCloneSourceId}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Choisir une maquette source..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {cloneSources
                                            .filter((t) => t._id !== currentTemplate?._id)
                                            .map((t) => (
                                                <SelectItem key={t._id} value={t._id}>
                                                    {t.academicYear} · {t.cursus} {t.filiere} — {t.groupe}
                                                </SelectItem>
                                            ))}
                                    </SelectContent>
                                </Select>
                                <div className="flex gap-2">
                                    {([1, 2] as const).map((s) => (
                                        <Button
                                            key={s}
                                            type="button"
                                            size="sm"
                                            variant={selectedCloneSem === s ? "default" : "outline"}
                                            onClick={() => setSelectedCloneSem(s)}
                                            className="cursor-pointer"
                                        >
                                            Semestre {s}
                                        </Button>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                    <DialogFooter className="gap-2">
                        <Button
                            variant="outline"
                            disabled={!selectedCloneSourceId}
                            onClick={() => handleApplyClone("append")}
                            className="cursor-pointer"
                        >
                            Ajouter aux UE actuelles
                        </Button>
                        <Button
                            disabled={!selectedCloneSourceId}
                            onClick={() => handleApplyClone("replace")}
                            className="cursor-pointer"
                        >
                            Remplacer le brouillon
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Import Structure from MyEFREI Dialog */}
            <Dialog open={myEfreiOpen} onOpenChange={setMyEfreiOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Importer la structure depuis MyEFREI</DialogTitle>
                        <DialogDescription>
                            Collez le contenu de votre page de notes MyEFREI : seuls les codes modules, types d&apos;évaluations et coefficients sont extraits (aucune note personnelle n&apos;est importée).
                        </DialogDescription>
                    </DialogHeader>
                    <textarea
                        value={myEfreiText}
                        onChange={(e) => setMyEfreiText(e.target.value)}
                        rows={8}
                        placeholder="Collez ici le texte copié depuis votre page Mes Notes sur MyEFREI..."
                        className="w-full rounded-md border bg-background p-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setMyEfreiOpen(false)} className="cursor-pointer">
                            Annuler
                        </Button>
                        <Button
                            onClick={handleApplyMyEfreiStructure}
                            disabled={!myEfreiText.trim()}
                            className="cursor-pointer"
                        >
                            Extraire dans le brouillon
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
