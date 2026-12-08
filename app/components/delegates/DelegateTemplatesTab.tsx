"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    ChevronDown,
    ChevronRight,
    Loader2,
    Lock,
    LockOpen,
    Plus,
    RefreshCw,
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
    const [saving, setSaving] = useState(false);
    const [syncing, setSyncing] = useState(false);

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

    const handleSelectTemplate = (id: string) => {
        setSelectedTemplateId(id);
        const tpl = templates.find((t) => t._id === id) || null;
        initDraftFromTemplate(tpl, selectedSemesterNum);
    };

    const handleSelectSemester = (semNum: 1 | 2) => {
        setSelectedSemesterNum(semNum);
        initDraftFromTemplate(currentTemplate, semNum);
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
                                Synchroniser les étudiants
                            </Button>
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
                                <p className="text-xs text-muted-foreground">
                                    Les modifications sont appliquées immédiatement. Pensez à cliquer sur « Synchroniser les étudiants » après vos changements.
                                </p>
                            )}

                            <Button
                                onClick={handleSave}
                                disabled={saving}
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
        </div>
    );
}
