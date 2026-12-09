import React, {Fragment, useEffect, useMemo, useState} from 'react';
import {toast} from "@components/ui/ToastProvider";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger
} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Label} from "@/components/ui/label";
import {Checkbox} from "@/components/ui/checkbox";
import {Tabs, TabsContent, TabsList, TabsTrigger} from "@/components/ui/tabs";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle
} from "@/components/ui/alert-dialog";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {
    AlertTriangle,
    BookOpen,
    CheckCircle2,
    GraduationCap,
    History,
    Layers,
    Loader2,
    RefreshCw,
    ShieldCheck,
    Trash2,
    Users
} from "lucide-react";
import {AcademicPath} from "@lib/grades/types";
import {getDisplaySemesterShortLabel, isAcademicYearLocked} from "@lib/grades/utils";
import {TemplateOption} from "@components/client_types/templates";
import {loadAvailableTemplates} from "@components/client_functions/templates";
import RequestNewPathDialog from "./RequestNewPathDialog";

type ChangeAcademicPathProps = {
    disabled?: boolean;
    activePath: AcademicPath | null;
    refreshData: () => void;
};

const FILIERE_ORDER = ["P1", "P2", "I1", "I2", "I3", "B1", "B2", "B3", "L1", "L2", "L3", "M1", "M2"];

const sortFilieres = (list: string[]) =>
    [...list].sort((a, b) => {
        const ia = FILIERE_ORDER.indexOf(a.toUpperCase());
        const ib = FILIERE_ORDER.indexOf(b.toUpperCase());
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.localeCompare(b);
    });

function ChangeAcademicPath({disabled, activePath, refreshData}: ChangeAcademicPathProps) {
    const [dialogOpen, setDialogOpen] = useState(false);
    const [mode, setMode] = useState<"branch" | "path">("branch");
    const [confirmChangeOpen, setConfirmChangeOpen] = useState(false);
    const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

    const [submitting, setSubmitting] = useState(false);
    const [deleting, setDeleting] = useState(false);

    // Mode 1: Change Classe (branch)
    const [newBranchOnly, setNewBranchOnly] = useState<string>("");

    // Mode 2: Change parcours / cohorte
    const [cursus, setCursus] = useState<string>("");
    const [filiere, setFiliere] = useState<string>("");
    const [groupe, setGroupe] = useState<string>("");
    const [selectedBranch, setSelectedBranch] = useState<string>("");
    const [preserveCommonGrades, setPreserveCommonGrades] = useState<boolean>(true);

    const [templateOptions, setTemplateOptions] = useState<TemplateOption[]>([]);
    const [loadingTemplates, setLoadingTemplates] = useState(false);

    const isPastYear = Boolean(activePath && isAcademicYearLocked(activePath.academicYear));
    const isDisabled = Boolean(disabled) || !activePath;

    const resetState = () => {
        setNewBranchOnly(activePath?.branch || "");
        setCursus("");
        setFiliere("");
        setGroupe("");
        setSelectedBranch("");
        setPreserveCommonGrades(true);
    };

    useEffect(() => {
        if (dialogOpen && !isDisabled) {
            loadAvailableTemplates(isDisabled, setLoadingTemplates, setTemplateOptions);
            setNewBranchOnly(activePath?.branch || "");
        }
    }, [dialogOpen, isDisabled, activePath?.branch]);

    // Current path's template (to list classes in Mode 1)
    const currentTemplate = useMemo(() => {
        if (!activePath) return null;
        return (
            templateOptions.find(
                (t) =>
                    t.cursus === activePath.cursus &&
                    t.filiere === activePath.filiere &&
                    t.groupe === activePath.groupe &&
                    t.academicYear === activePath.academicYear
            ) ?? null
        );
    }, [templateOptions, activePath]);

    const currentBranches = useMemo(
        () => (currentTemplate?.branches ?? []).filter((b) => Boolean(b && b.trim())),
        [currentTemplate]
    );

    // Default to "path" mode if the current cohort doesn't have multiple classes
    useEffect(() => {
        if (!dialogOpen || loadingTemplates) return;
        if (currentBranches.length > 1) {
            setMode("branch");
        } else {
            setMode("path");
        }
    }, [dialogOpen, loadingTemplates, currentBranches.length]);

    // Mode 2 options: all templates for the same academic year, excluding the exact current (cursus, filiere, groupe)
    const sameYearAlternatives = useMemo(() => {
        if (!activePath) return [];
        return templateOptions.filter(
            (opt) =>
                opt.academicYear === activePath.academicYear &&
                !(
                    opt.cursus === activePath.cursus &&
                    opt.filiere === activePath.filiere &&
                    opt.groupe === activePath.groupe
                )
        );
    }, [templateOptions, activePath]);

    const availableCursus = useMemo(() => {
        const set = new Set(sameYearAlternatives.map((o) => o.cursus));
        return Array.from(set).sort();
    }, [sameYearAlternatives]);

    const effectiveCursus = availableCursus.length === 1 ? availableCursus[0] : cursus;

    const availableFilieres = useMemo(() => {
        if (!effectiveCursus) return [];
        const set = new Set(
            sameYearAlternatives.filter((o) => o.cursus === effectiveCursus).map((o) => o.filiere)
        );
        return sortFilieres(Array.from(set));
    }, [sameYearAlternatives, effectiveCursus]);

    const availableGroupes = useMemo(() => {
        if (!effectiveCursus || !filiere) return [];
        const set = new Set(
            sameYearAlternatives
                .filter((o) => o.cursus === effectiveCursus && o.filiere === filiere)
                .map((o) => o.groupe)
        );
        return Array.from(set).sort();
    }, [sameYearAlternatives, effectiveCursus, filiere]);

    const selectedChangeOption = useMemo(() => {
        if (!effectiveCursus || !filiere || !groupe) return null;
        return (
            sameYearAlternatives.find(
                (o) => o.cursus === effectiveCursus && o.filiere === filiere && o.groupe === groupe
            ) ?? null
        );
    }, [sameYearAlternatives, effectiveCursus, filiere, groupe]);

    const targetBranches = useMemo(
        () => (selectedChangeOption?.branches ?? []).filter((b) => Boolean(b && b.trim())),
        [selectedChangeOption]
    );

    const requiresTargetBranch = targetBranches.length > 1;
    const effectiveTargetBranch =
        targetBranches.length === 1 ? targetBranches[0] : selectedBranch;

    const canSubmitPathChange =
        Boolean(selectedChangeOption) &&
        (!requiresTargetBranch || Boolean(effectiveTargetBranch)) &&
        !submitting;

    // Mode 1 submit: 1-click Classe switch (zero grade loss)
    const handleChangeBranchOnly = async () => {
        if (!activePath || !newBranchOnly.trim()) return;
        setSubmitting(true);
        try {
            const response = await fetch("/api/grades/paths", {
                method: "PATCH",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    action: "change_branch",
                    pathId: activePath.id,
                    branch: newBranchOnly.trim()
                })
            });

            const data = await response.json();
            if (response.ok && data.success) {
                toast.success(`Classe mise à jour (${newBranchOnly.trim()}) sans aucune perte de notes !`);
                setDialogOpen(false);
                refreshData();
            } else {
                toast.error(data.error || "Erreur lors du changement de classe");
            }
        } catch (error) {
            console.error("Error changing branch:", error);
            toast.error("Erreur lors du changement de classe");
        } finally {
            setSubmitting(false);
        }
    };

    // Mode 2 submit: Atomic server-side path replacement with optional grade preservation
    const handleReplacePath = async () => {
        if (!selectedChangeOption || !activePath) return;
        if (requiresTargetBranch && !effectiveTargetBranch) return;
        setSubmitting(true);
        try {
            const response = await fetch("/api/grades/paths", {
                method: "PATCH",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    action: "replace_path",
                    pathId: activePath.id,
                    cursus: selectedChangeOption.cursus,
                    filiere: selectedChangeOption.filiere,
                    groupe: selectedChangeOption.groupe,
                    branch: effectiveTargetBranch || undefined,
                    academicYear: selectedChangeOption.academicYear,
                    preserveCommonGrades
                })
            });

            const data = await response.json();
            if (response.ok && data.success) {
                const preserved = typeof data.preservedGradesCount === "number" ? data.preservedGradesCount : 0;
                if (preserveCommonGrades && preserved > 0) {
                    toast.success(
                        `Parcours changé ! ${preserved} note${preserved > 1 ? "s" : ""} conservée${preserved > 1 ? "s" : ""} sur les matières communes.`
                    );
                } else {
                    toast.success("Parcours changé avec succès !");
                }
                setConfirmChangeOpen(false);
                setDialogOpen(false);
                resetState();
                refreshData();
            } else {
                toast.error(data.error || "Erreur lors du changement de parcours");
            }
        } catch (error) {
            console.error("Error replacing path:", error);
            toast.error("Erreur lors du changement de parcours");
        } finally {
            setSubmitting(false);
        }
    };

    // Delete mistaken/secondary path
    const handleDeletePath = async () => {
        if (!activePath) return;
        setDeleting(true);
        try {
            const response = await fetch(`/api/grades/paths?pathId=${encodeURIComponent(activePath.id)}`, {
                method: "DELETE"
            });
            const data = await response.json();
            if (response.ok && data.success) {
                toast.success("Parcours supprimé !");
                setConfirmDeleteOpen(false);
                setDialogOpen(false);
                refreshData();
            } else {
                toast.error(data.error || "Impossible de supprimer ce parcours");
            }
        } catch (error) {
            console.error("Error deleting path:", error);
            toast.error("Erreur lors de la suppression du parcours");
        } finally {
            setDeleting(false);
        }
    };

    return (
        <Fragment>
            <Dialog
                open={dialogOpen}
                onOpenChange={(open) => {
                    setDialogOpen(open);
                    if (!open) resetState();
                }}
            >
                <DialogTrigger asChild>
                    <Button
                        className="flex-1 cursor-pointer max-w-xs"
                        variant="outline"
                        disabled={isDisabled}
                    >
                        <RefreshCw className="h-4 w-4 mr-2"/>
                        Changer mon parcours
                    </Button>
                </DialogTrigger>
                <DialogContent className="max-w-xl max-h-[88vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <RefreshCw className="h-5 w-5"/>
                            Modifier ce parcours
                        </DialogTitle>
                        <DialogDescription>
                            Change uniquement ta classe sans perdre aucune note, ou change de parcours / cohorte en conservant tes notes sur les matières communes.
                        </DialogDescription>
                    </DialogHeader>

                    {activePath && (
                        <div className="p-3.5 bg-muted/50 rounded-lg border space-y-1.5">
                            <p className="text-xs text-muted-foreground">Parcours sélectionné :</p>
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="secondary">{activePath.cursus}</Badge>
                                <Badge variant="default">{activePath.filiere}</Badge>
                                <Badge variant="outline">{activePath.groupe}</Badge>
                                {activePath.branch && (
                                    <Badge variant="secondary">Classe : {activePath.branch}</Badge>
                                )}
                                <span className="text-sm text-muted-foreground">({activePath.academicYear})</span>
                                {isPastYear && (
                                    <Badge variant="outline" className="text-xs gap-1 text-amber-600 dark:text-amber-400 border-amber-500/40">
                                        <History className="h-3 w-3"/>
                                        Année passée
                                    </Badge>
                                )}
                            </div>
                        </div>
                    )}

                    {loadingTemplates ? (
                        <div className="text-center py-8">
                            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-3 text-primary"/>
                            <p className="text-sm text-muted-foreground">Chargement des parcours...</p>
                        </div>
                    ) : (
                        <Tabs value={mode} onValueChange={(v) => setMode(v as "branch" | "path")} className="w-full">
                            <TabsList className="grid w-full grid-cols-2 h-auto p-1">
                                <TabsTrigger value="branch" className="cursor-pointer py-2 text-xs sm:text-sm gap-1.5">
                                    <Layers className="h-3.5 w-3.5"/>
                                    <span>Changer ma Classe</span>
                                </TabsTrigger>
                                <TabsTrigger value="path" className="cursor-pointer py-2 text-xs sm:text-sm gap-1.5">
                                    <RefreshCw className="h-3.5 w-3.5"/>
                                    <span>Changer de parcours</span>
                                </TabsTrigger>
                            </TabsList>

                            {/* MODE 1: Changer ma Classe (1-click, zero grade loss) */}
                            <TabsContent value="branch" className="space-y-4 pt-3">
                                {currentBranches.length <= 1 ? (
                                    <div className="p-4 rounded-lg border bg-muted/40 text-center space-y-2">
                                        <Layers className="h-8 w-8 mx-auto text-muted-foreground"/>
                                        <p className="text-sm font-medium">
                                            Aucune autre classe disponible pour cette cohorte
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            Si tu veux changer de cohorte ou de promo (ex: CLASSIQUE → PLUS), utilise l&apos;onglet « Changer de parcours ».
                                        </p>
                                    </div>
                                ) : (
                                    <>
                                        <div className="p-3 rounded-lg border border-green-500/30 bg-green-500/10 flex items-start gap-2.5 text-xs sm:text-sm">
                                            <ShieldCheck className="h-4 w-4 text-green-600 dark:text-green-400 shrink-0 mt-0.5"/>
                                            <p className="text-green-900 dark:text-green-200">
                                                Changer de classe au sein de la même cohorte conserve <strong>100% de tes notes</strong> et met à jour tes classements de classe instantanément.
                                            </p>
                                        </div>

                                        <div className="space-y-2">
                                            <Label className="text-sm font-medium">Sélectionne ta nouvelle classe :</Label>
                                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                                {currentBranches.map((b) => {
                                                    const isSelected = newBranchOnly === b;
                                                    const isCurrent = activePath?.branch === b;
                                                    return (
                                                        <button
                                                            type="button"
                                                            key={b}
                                                            onClick={() => setNewBranchOnly(b)}
                                                            className={`p-3 rounded-lg border-2 text-center transition-all cursor-pointer ${
                                                                isSelected
                                                                    ? "border-primary bg-primary/5 font-semibold"
                                                                    : "border-border hover:border-primary/50"
                                                            }`}
                                                        >
                                                            <div className="flex flex-col items-center gap-1">
                                                                <span className="text-sm">{b}</span>
                                                                {isCurrent && (
                                                                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                                                        Actuelle
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div className="flex gap-3 pt-3 border-t">
                                            <Button
                                                variant="outline"
                                                onClick={() => setDialogOpen(false)}
                                                className="flex-1 cursor-pointer"
                                            >
                                                Annuler
                                            </Button>
                                            <Button
                                                onClick={handleChangeBranchOnly}
                                                disabled={
                                                    !newBranchOnly.trim() ||
                                                    newBranchOnly.trim() === (activePath?.branch || "") ||
                                                    submitting
                                                }
                                                className="flex-1 cursor-pointer"
                                            >
                                                {submitting ? (
                                                    <>
                                                        <Loader2 className="h-4 w-4 mr-2 animate-spin"/>
                                                        Mise à jour...
                                                    </>
                                                ) : (
                                                    "Enregistrer ma classe"
                                                )}
                                            </Button>
                                        </div>
                                    </>
                                )}
                            </TabsContent>

                            {/* MODE 2: Changer de parcours / cohorte */}
                            <TabsContent value="path" className="space-y-4 pt-3">
                                {sameYearAlternatives.length === 0 ? (
                                    <div className="text-center py-6 space-y-2">
                                        <BookOpen className="h-10 w-10 mx-auto text-muted-foreground"/>
                                        <p className="text-sm text-muted-foreground">
                                            Aucun autre parcours disponible pour l&apos;année {activePath?.academicYear}.
                                        </p>
                                    </div>
                                ) : (
                                    <>
                                        {/* 1. Cursus */}
                                        <div className="space-y-2">
                                            <Label className="flex items-center gap-2 text-sm font-medium">
                                                <BookOpen className="h-4 w-4 text-muted-foreground"/>
                                                Cursus
                                                {effectiveCursus && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                                            </Label>
                                            <div className="grid grid-cols-2 gap-2.5">
                                                {availableCursus.map((c) => {
                                                    const isSelected = effectiveCursus === c;
                                                    return (
                                                        <button
                                                            type="button"
                                                            key={c}
                                                            onClick={() => {
                                                                setCursus(c);
                                                                setFiliere("");
                                                                setGroupe("");
                                                                setSelectedBranch("");
                                                            }}
                                                            className={`p-3 rounded-lg border-2 text-left transition-all cursor-pointer ${
                                                                isSelected
                                                                    ? "border-primary bg-primary/5 font-semibold"
                                                                    : "border-border hover:border-primary/50"
                                                            }`}
                                                        >
                                                            <div className="flex items-center justify-between">
                                                                <span className="text-sm">{c}</span>
                                                                {isSelected && <CheckCircle2 className="h-4 w-4 text-primary"/>}
                                                            </div>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* 2. Promo / Niveau */}
                                        <div className="space-y-2">
                                            <Label className="flex items-center gap-2 text-sm font-medium">
                                                <GraduationCap className="h-4 w-4 text-muted-foreground"/>
                                                Promo / Niveau
                                                {filiere && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                                            </Label>
                                            <Select
                                                value={filiere}
                                                onValueChange={(val) => {
                                                    setFiliere(val);
                                                    setGroupe("");
                                                    setSelectedBranch("");
                                                }}
                                                disabled={!effectiveCursus || availableFilieres.length === 0}
                                            >
                                                <SelectTrigger className="h-11 cursor-pointer">
                                                    <SelectValue placeholder={
                                                        !effectiveCursus
                                                            ? "Sélectionne d'abord un cursus"
                                                            : "Choisis ta promo / ton niveau"
                                                    }/>
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {availableFilieres.map((f) => (
                                                        <SelectItem key={f} value={f} className="cursor-pointer">
                                                            {f}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        {/* 3. Cohorte / Filière */}
                                        <div className="space-y-2">
                                            <Label className="flex items-center gap-2 text-sm font-medium">
                                                <Users className="h-4 w-4 text-muted-foreground"/>
                                                Cohorte / Filière
                                                {groupe && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                                            </Label>
                                            <Select
                                                value={groupe}
                                                onValueChange={(val) => {
                                                    setGroupe(val);
                                                    setSelectedBranch("");
                                                }}
                                                disabled={!filiere || availableGroupes.length === 0}
                                            >
                                                <SelectTrigger className="h-11 cursor-pointer">
                                                    <SelectValue placeholder={
                                                        !filiere
                                                            ? "Sélectionne d'abord ta promo / niveau"
                                                            : "Choisis ta nouvelle cohorte / filière"
                                                    }/>
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {availableGroupes.map((g) => (
                                                        <SelectItem key={g} value={g} className="cursor-pointer">
                                                            {g}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        {/* 4. Classe (only if > 1 branch) */}
                                        {requiresTargetBranch && (
                                            <div className="space-y-2">
                                                <Label className="flex items-center gap-2 text-sm font-medium">
                                                    <Layers className="h-4 w-4 text-muted-foreground"/>
                                                    Classe
                                                    {effectiveTargetBranch && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                                                </Label>
                                                <Select value={selectedBranch} onValueChange={setSelectedBranch}>
                                                    <SelectTrigger className="h-11 cursor-pointer">
                                                        <SelectValue placeholder="Choisis ta classe"/>
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {targetBranches.map((branch) => (
                                                            <SelectItem key={branch} value={branch} className="cursor-pointer">
                                                                {branch}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        )}

                                        {/* Preview of selected new path */}
                                        {selectedChangeOption && (
                                            <div className="p-3 rounded-lg border bg-primary/5 border-primary/20 space-y-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Badge variant="secondary">{selectedChangeOption.cursus}</Badge>
                                                    <Badge variant="default">{selectedChangeOption.filiere}</Badge>
                                                    <Badge variant="outline">{selectedChangeOption.groupe}</Badge>
                                                    {effectiveTargetBranch && (
                                                        <Badge variant="secondary">Classe : {effectiveTargetBranch}</Badge>
                                                    )}
                                                </div>
                                                <div className="flex gap-2">
                                                    {selectedChangeOption.hasS1 ? (
                                                        <Badge className="bg-green-500 text-xs">
                                                            {getDisplaySemesterShortLabel(selectedChangeOption.filiere, 1)} ✓
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="outline" className="text-xs text-muted-foreground">
                                                            {getDisplaySemesterShortLabel(selectedChangeOption.filiere, 1)} ✕
                                                        </Badge>
                                                    )}
                                                    {selectedChangeOption.hasS2 ? (
                                                        <Badge className="bg-blue-500 text-xs">
                                                            {getDisplaySemesterShortLabel(selectedChangeOption.filiere, 2)} ✓
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="outline" className="text-xs text-muted-foreground">
                                                            {getDisplaySemesterShortLabel(selectedChangeOption.filiere, 2)} à venir
                                                        </Badge>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* Smart Grade Preservation checkbox */}
                                        <div className="flex items-start space-x-3 p-3 rounded-lg border bg-muted/30">
                                            <Checkbox
                                                id="preserve-common-grades"
                                                checked={preserveCommonGrades}
                                                onCheckedChange={(checked) => setPreserveCommonGrades(checked === true)}
                                                className="mt-0.5 cursor-pointer"
                                            />
                                            <div className="space-y-0.5 leading-tight">
                                                <Label
                                                    htmlFor="preserve-common-grades"
                                                    className="text-sm font-medium cursor-pointer"
                                                >
                                                    Conserver mes notes sur les matières communes
                                                </Label>
                                                <p className="text-xs text-muted-foreground">
                                                    Les notes déjà saisies sur les matières et évaluations identiques seront automatiquement transférées vers ton nouveau parcours.
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex gap-3 pt-3 border-t">
                                            <Button
                                                variant="outline"
                                                onClick={() => {
                                                    setDialogOpen(false);
                                                    resetState();
                                                }}
                                                className="flex-1 cursor-pointer"
                                            >
                                                Annuler
                                            </Button>
                                            <Button
                                                onClick={() => setConfirmChangeOpen(true)}
                                                disabled={!canSubmitPathChange}
                                                className="flex-1 cursor-pointer"
                                            >
                                                <RefreshCw className="h-4 w-4 mr-2"/>
                                                Changer de parcours
                                            </Button>
                                        </div>
                                    </>
                                )}
                            </TabsContent>
                        </Tabs>
                    )}

                    {/* Footer: Request new path + Delete mistaken/past-year path */}
                    <div className="pt-3 border-t flex flex-wrap items-center justify-between gap-2">
                        <RequestNewPathDialog triggerVariant="link"/>
                        {activePath && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setConfirmDeleteOpen(true)}
                                className="text-destructive hover:text-destructive hover:bg-destructive/10 cursor-pointer text-xs"
                            >
                                <Trash2 className="h-3.5 w-3.5 mr-1.5"/>
                                Supprimer ce parcours
                            </Button>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            {/* Confirmation AlertDialog for Path Replacement */}
            <AlertDialog open={confirmChangeOpen} onOpenChange={setConfirmChangeOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <RefreshCw className="h-5 w-5 text-primary"/>
                            Confirmer le changement de parcours
                        </AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="space-y-3 text-sm text-muted-foreground">
                                <p>
                                    {preserveCommonGrades
                                        ? "Ton parcours va être remplacé. Tes notes sur les matières communes seront conservées automatiquement ; celles propres à l'ancien parcours ne seront pas transférées."
                                        : "Ton parcours va être remplacé et toutes les notes de l'ancien parcours seront réinitialisées."}
                                </p>
                                {activePath && (
                                    <div className="p-3 bg-muted/60 rounded-lg border">
                                        <p className="text-xs font-medium text-muted-foreground mb-1">Parcours actuel :</p>
                                        <p className="text-sm font-medium text-foreground">
                                            {activePath.cursus} {activePath.filiere} {activePath.groupe}
                                            {activePath.branch ? ` • ${activePath.branch}` : ""} ({activePath.academicYear})
                                        </p>
                                    </div>
                                )}
                                {selectedChangeOption && (
                                    <div className="p-3 bg-green-50 dark:bg-green-950/30 rounded-lg border border-green-200 dark:border-green-800">
                                        <p className="text-xs font-medium text-green-800 dark:text-green-200 mb-1">Nouveau parcours :</p>
                                        <p className="text-sm font-medium text-green-700 dark:text-green-300">
                                            {selectedChangeOption.cursus} {selectedChangeOption.filiere} {selectedChangeOption.groupe}
                                            {effectiveTargetBranch ? ` • ${effectiveTargetBranch}` : ""} ({selectedChangeOption.academicYear})
                                        </p>
                                    </div>
                                )}
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="cursor-pointer">Annuler</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                handleReplacePath();
                            }}
                            disabled={submitting}
                            className="cursor-pointer"
                        >
                            {submitting ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin"/>
                                    Changement en cours...
                                </>
                            ) : (
                                <>
                                    <RefreshCw className="h-4 w-4 mr-2"/>
                                    Confirmer le changement
                                </>
                            )}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Confirmation AlertDialog for Deleting a Path */}
            <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2 text-destructive">
                            <AlertTriangle className="h-5 w-5"/>
                            Supprimer ce parcours ?
                        </AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="space-y-3 text-sm text-muted-foreground">
                                <p>
                                    Cette action supprimera ce parcours ainsi que toutes les notes saisies sur cette année. Utile si tu as ajouté une année passée par erreur.
                                </p>
                                {activePath && (
                                    <div className="p-3 bg-red-50 dark:bg-red-950/30 rounded-lg border border-red-200 dark:border-red-800">
                                        <p className="text-sm font-medium text-red-700 dark:text-red-300">
                                            {activePath.cursus} {activePath.filiere} {activePath.groupe}
                                            {activePath.branch ? ` • ${activePath.branch}` : ""} ({activePath.academicYear})
                                        </p>
                                    </div>
                                )}
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="cursor-pointer">Annuler</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                handleDeletePath();
                            }}
                            disabled={deleting}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90 cursor-pointer"
                        >
                            {deleting ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin"/>
                                    Suppression...
                                </>
                            ) : (
                                <>
                                    <Trash2 className="h-4 w-4 mr-2"/>
                                    Supprimer
                                </>
                            )}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Fragment>
    );
}

export default ChangeAcademicPath;
