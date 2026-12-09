import React, {useEffect, useMemo, useState} from 'react';
import {toast} from "@components/ui/ToastProvider";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Label} from "@/components/ui/label";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {Tabs, TabsList, TabsTrigger} from "@/components/ui/tabs";
import {
    BookOpen,
    Calendar,
    CheckCircle2,
    GraduationCap,
    History,
    Layers,
    Loader2,
    Plus,
    Sparkles,
    Users
} from "lucide-react";
import {loadAvailableTemplates} from "@components/client_functions/templates";
import {TemplateOption} from "@components/client_types/templates";
import {AcademicPath} from "@lib/grades/types";
import {getDisplaySemesterShortLabel, isAcademicYearLocked} from "@lib/grades/utils";
import RequestNewPathDialog from "./RequestNewPathDialog";

type AddAcademicPathProps = {
    onPathAdded: () => void;
    existingPaths?: AcademicPath[];
    disabled?: boolean;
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

const getCursusMeta = (cursus: string) => {
    const labels: Record<string, { label: string; icon: string }> = {
        PGE: {label: "Programme Grande École", icon: "🎓"},
        PEX: {label: "Programmes Experts", icon: "💻"},
    };
    return labels[cursus] || {label: cursus, icon: "📚"};
};

function AddAcademicPath({onPathAdded, existingPaths = [], disabled}: AddAcademicPathProps) {
    const [dialogOpen, setDialogOpen] = useState(false);
    const [templateOptions, setTemplateOptions] = useState<TemplateOption[]>([]);
    const [loadingTemplates, setLoadingTemplates] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    // Guided selector state
    const [mode, setMode] = useState<"current" | "past">("current");
    const [academicYear, setAcademicYear] = useState<string>("");
    const [cursus, setCursus] = useState<string>("");
    const [filiere, setFiliere] = useState<string>("");
    const [groupe, setGroupe] = useState<string>("");
    const [selectedBranch, setSelectedBranch] = useState<string>("");

    const resetSelection = () => {
        setAcademicYear("");
        setCursus("");
        setFiliere("");
        setGroupe("");
        setSelectedBranch("");
    };

    useEffect(() => {
        if (dialogOpen && disabled !== true) {
            loadAvailableTemplates(disabled, setLoadingTemplates, setTemplateOptions);
        }
    }, [dialogOpen, disabled]);

    const existingYears = useMemo(
        () => new Set(existingPaths.map((p) => p.academicYear)),
        [existingPaths]
    );

    const availableCurrentOptions = useMemo(
        () =>
            templateOptions
                .filter((opt) => !isAcademicYearLocked(opt.academicYear) && !existingYears.has(opt.academicYear))
                .sort((a, b) => b.academicYear.localeCompare(a.academicYear)),
        [templateOptions, existingYears]
    );

    const availablePastOptions = useMemo(
        () =>
            templateOptions
                .filter((opt) => isAcademicYearLocked(opt.academicYear) && !existingYears.has(opt.academicYear))
                .sort((a, b) => b.academicYear.localeCompare(a.academicYear)),
        [templateOptions, existingYears]
    );

    // Auto-select tab when dialog opens and templates finish loading
    useEffect(() => {
        if (!dialogOpen || loadingTemplates) return;
        if (availableCurrentOptions.length === 0 && availablePastOptions.length > 0) {
            setMode("past");
        } else if (availableCurrentOptions.length > 0) {
            setMode("current");
        }
    }, [dialogOpen, loadingTemplates, availableCurrentOptions.length, availablePastOptions.length]);

    const modeOptions = mode === "current" ? availableCurrentOptions : availablePastOptions;

    const availableYears = useMemo(() => {
        const set = new Set(modeOptions.map((o) => o.academicYear));
        return Array.from(set).sort((a, b) => b.localeCompare(a));
    }, [modeOptions]);

    // Auto-select academic year if only 1 exists in the selected mode
    const effectiveYear = availableYears.length === 1 ? availableYears[0] : academicYear;

    const availableCursus = useMemo(() => {
        if (!effectiveYear) return [];
        const set = new Set(
            modeOptions.filter((o) => o.academicYear === effectiveYear).map((o) => o.cursus)
        );
        return Array.from(set).sort();
    }, [modeOptions, effectiveYear]);

    const effectiveCursus = availableCursus.length === 1 ? availableCursus[0] : cursus;

    const availableFilieres = useMemo(() => {
        if (!effectiveYear || !effectiveCursus) return [];
        const set = new Set(
            modeOptions
                .filter((o) => o.academicYear === effectiveYear && o.cursus === effectiveCursus)
                .map((o) => o.filiere)
        );
        return sortFilieres(Array.from(set));
    }, [modeOptions, effectiveYear, effectiveCursus]);

    const availableGroupes = useMemo(() => {
        if (!effectiveYear || !effectiveCursus || !filiere) return [];
        const set = new Set(
            modeOptions
                .filter(
                    (o) =>
                        o.academicYear === effectiveYear &&
                        o.cursus === effectiveCursus &&
                        o.filiere === filiere
                )
                .map((o) => o.groupe)
        );
        return Array.from(set).sort();
    }, [modeOptions, effectiveYear, effectiveCursus, filiere]);

    const selectedOption = useMemo(() => {
        if (!effectiveYear || !effectiveCursus || !filiere || !groupe) return null;
        return (
            modeOptions.find(
                (o) =>
                    o.academicYear === effectiveYear &&
                    o.cursus === effectiveCursus &&
                    o.filiere === filiere &&
                    o.groupe === groupe
            ) ?? null
        );
    }, [modeOptions, effectiveYear, effectiveCursus, filiere, groupe]);

    const availableBranches = useMemo(
        () => (selectedOption?.branches ?? []).filter((b) => Boolean(b && b.trim())),
        [selectedOption]
    );

    const requiresBranchSelection = availableBranches.length > 1;
    const effectiveBranch =
        availableBranches.length === 1 ? availableBranches[0] : selectedBranch;

    const canSubmit =
        Boolean(selectedOption) &&
        (!requiresBranchSelection || Boolean(effectiveBranch)) &&
        !submitting;

    const handleModeChange = (nextMode: string) => {
        setMode(nextMode as "current" | "past");
        resetSelection();
    };

    const handleYearChange = (val: string) => {
        setAcademicYear(val);
        setCursus("");
        setFiliere("");
        setGroupe("");
        setSelectedBranch("");
    };

    const handleCursusChange = (val: string) => {
        setCursus(val);
        setFiliere("");
        setGroupe("");
        setSelectedBranch("");
    };

    const handleFiliereChange = (val: string) => {
        setFiliere(val);
        setGroupe("");
        setSelectedBranch("");
    };

    const handleGroupeChange = (val: string) => {
        setGroupe(val);
        setSelectedBranch("");
    };

    const handleAddPath = async () => {
        if (disabled || !selectedOption) return;
        if (requiresBranchSelection && !effectiveBranch) {
            toast.error("Veuillez sélectionner votre classe");
            return;
        }

        setSubmitting(true);
        const isPastYear = isAcademicYearLocked(selectedOption.academicYear);
        try {
            const response = await fetch("/api/grades/paths", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    cursus: selectedOption.cursus,
                    filiere: selectedOption.filiere,
                    groupe: selectedOption.groupe,
                    branch: effectiveBranch || undefined,
                    academicYear: selectedOption.academicYear !== "Non spécifié" ? selectedOption.academicYear : undefined,
                    setAsActive: !isPastYear
                })
            });

            const data = await response.json();

            if (data.success) {
                setDialogOpen(false);
                resetSelection();
                toast.success(
                    isPastYear
                        ? `Année passée (${selectedOption.academicYear}) ajoutée à ton historique !`
                        : "Parcours ajouté !"
                );
                onPathAdded();
            } else {
                toast.error(`Erreur : ${data.error}`);
            }
        } catch (error) {
            console.error("Error adding path:", error);
            toast.error("Erreur lors de l'ajout du parcours");
        } finally {
            setSubmitting(false);
        }
    };

    const totalAvailable = availableCurrentOptions.length + availablePastOptions.length;

    return (
        <Dialog
            open={dialogOpen}
            onOpenChange={(open) => {
                setDialogOpen(open);
                if (!open) {
                    resetSelection();
                }
            }}
        >
            <DialogTrigger asChild>
                <Button size="default" className="w-full sm:w-auto cursor-pointer" disabled={disabled}>
                    <Plus className="h-4 w-4 md:h-5 md:w-5 mr-2"/>
                    Ajouter une année / parcours
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-xl max-h-[88vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Ajouter une année / parcours</DialogTitle>
                    <DialogDescription>
                        Ajoute ton année en cours ou une année passée (anciens / historique) pour saisir tes notes et suivre ton évolution.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-5 py-2">
                    {loadingTemplates ? (
                        <div className="text-center py-8">
                            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary"/>
                            <p className="text-muted-foreground">Chargement des parcours disponibles...</p>
                        </div>
                    ) : totalAvailable === 0 ? (
                        <div className="text-center py-8 space-y-2">
                            {templateOptions.length > 0 ? (
                                <>
                                    <CheckCircle2 className="h-12 w-12 mx-auto mb-2 text-green-500"/>
                                    <p className="font-medium">
                                        Tu as déjà configuré toutes les années académiques disponibles !
                                    </p>
                                    <p className="text-sm text-muted-foreground max-w-md mx-auto">
                                        Si tu t&apos;es trompé de parcours ou de cohorte, utilise le bouton « Changer mon parcours ».
                                    </p>
                                </>
                            ) : (
                                <>
                                    <BookOpen className="h-12 w-12 mx-auto mb-2 text-muted-foreground"/>
                                    <p className="text-muted-foreground">
                                        Aucun parcours disponible. Contacte un administrateur.
                                    </p>
                                </>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Mode Toggle: Année en cours vs Année passée */}
                            <Tabs value={mode} onValueChange={handleModeChange} className="w-full">
                                <TabsList className="grid w-full grid-cols-2 h-auto p-1">
                                    <TabsTrigger
                                        value="current"
                                        className="cursor-pointer py-2 text-xs sm:text-sm gap-1.5"
                                    >
                                        <Sparkles className="h-3.5 w-3.5"/>
                                        <span>Année en cours</span>
                                        {availableCurrentOptions.length > 0 && (
                                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                                {new Set(availableCurrentOptions.map(o => o.academicYear)).size}
                                            </Badge>
                                        )}
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="past"
                                        className="cursor-pointer py-2 text-xs sm:text-sm gap-1.5"
                                    >
                                        <History className="h-3.5 w-3.5"/>
                                        <span>Année passée (Anciens)</span>
                                        {availablePastOptions.length > 0 && (
                                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                                {new Set(availablePastOptions.map(o => o.academicYear)).size}
                                            </Badge>
                                        )}
                                    </TabsTrigger>
                                </TabsList>
                            </Tabs>

                            {mode === "past" && (
                                <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 flex items-start gap-2.5 text-xs sm:text-sm">
                                    <History className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"/>
                                    <p className="text-amber-900 dark:text-amber-200">
                                        Tu as rejoint MyEFREI Grades en P2, I1, I2 ou I3 ? Ajoute tes années précédentes ici pour compléter ton historique et réconcilier tes classements officiels. Ton parcours actif actuel ne sera pas modifié.
                                    </p>
                                </div>
                            )}

                            {modeOptions.length === 0 ? (
                                <div className="text-center py-6 space-y-2 rounded-lg border bg-muted/30 px-4">
                                    <CheckCircle2 className="h-8 w-8 mx-auto text-green-500"/>
                                    <p className="text-sm font-medium">
                                        {mode === "current"
                                            ? "Tu as déjà un parcours pour l'année en cours."
                                            : "Aucune année passée supplémentaire disponible."}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        {mode === "current"
                                            ? "Pour modifier ton parcours de cette année, utilise « Changer mon parcours », ou passe sur l'onglet « Année passée » pour ajouter ton historique."
                                            : "Toutes les années passées disponibles sont déjà dans ton profil."}
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {/* 1. Academic Year (shown if > 1 year or as read-only badge if 1) */}
                                    <div className="space-y-2">
                                        <Label className="flex items-center gap-2 text-sm font-medium">
                                            <Calendar className="h-4 w-4 text-muted-foreground"/>
                                            Année académique
                                            {effectiveYear && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                                        </Label>
                                        {availableYears.length === 1 ? (
                                            <div className="flex items-center gap-2 px-3 py-2.5 rounded-md border bg-muted/40 text-sm font-medium">
                                                <Calendar className="h-4 w-4 text-primary"/>
                                                <span>{effectiveYear}</span>
                                                <Badge variant="outline" className="ml-auto text-xs">
                                                    Sélectionnée automatiquement
                                                </Badge>
                                            </div>
                                        ) : (
                                            <Select value={effectiveYear} onValueChange={handleYearChange}>
                                                <SelectTrigger className="h-11 cursor-pointer">
                                                    <SelectValue placeholder="Choisis l'année académique"/>
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {availableYears.map((y) => (
                                                        <SelectItem key={y} value={y} className="cursor-pointer">
                                                            {y}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    </div>

                                    {/* 2. Cursus */}
                                    <div className="space-y-2">
                                        <Label className="flex items-center gap-2 text-sm font-medium">
                                            <BookOpen className="h-4 w-4 text-muted-foreground"/>
                                            Cursus
                                            {effectiveCursus && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                                        </Label>
                                        <div className="grid grid-cols-2 gap-2.5">
                                            {availableCursus.map((c) => {
                                                const meta = getCursusMeta(c);
                                                const isSelected = effectiveCursus === c;
                                                return (
                                                    <button
                                                        type="button"
                                                        key={c}
                                                        disabled={!effectiveYear}
                                                        onClick={() => handleCursusChange(c)}
                                                        className={`p-3 rounded-lg border-2 text-left transition-all cursor-pointer ${
                                                            isSelected
                                                                ? "border-primary bg-primary/5"
                                                                : "border-border hover:border-primary/50"
                                                        }`}
                                                    >
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-lg">{meta.icon}</span>
                                                            <div className="min-w-0">
                                                                <p className="font-semibold text-sm">{c}</p>
                                                                <p className="text-[11px] text-muted-foreground truncate">
                                                                    {meta.label}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* 3. Promo / Niveau (Filiere) */}
                                    <div className="space-y-2">
                                        <Label className="flex items-center gap-2 text-sm font-medium">
                                            <GraduationCap className="h-4 w-4 text-muted-foreground"/>
                                            Promo / Niveau
                                            {filiere && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                                        </Label>
                                        <Select
                                            value={filiere}
                                            onValueChange={handleFiliereChange}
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

                                    {/* 4. Cohorte / Filière (Groupe) */}
                                    <div className="space-y-2">
                                        <Label className="flex items-center gap-2 text-sm font-medium">
                                            <Users className="h-4 w-4 text-muted-foreground"/>
                                            Cohorte / Filière
                                            {groupe && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                                        </Label>
                                        <Select
                                            value={groupe}
                                            onValueChange={handleGroupeChange}
                                            disabled={!filiere || availableGroupes.length === 0}
                                        >
                                            <SelectTrigger className="h-11 cursor-pointer">
                                                <SelectValue placeholder={
                                                    !filiere
                                                        ? "Sélectionne d'abord ta promo / niveau"
                                                        : "Choisis ta cohorte / filière"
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

                                    {/* 5. Classe (Branch) - only shown when > 1 branch exists */}
                                    {requiresBranchSelection && (
                                        <div className="space-y-2">
                                            <Label className="flex items-center gap-2 text-sm font-medium">
                                                <Layers className="h-4 w-4 text-muted-foreground"/>
                                                Classe
                                                {effectiveBranch && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                                            </Label>
                                            <Select value={selectedBranch} onValueChange={setSelectedBranch}>
                                                <SelectTrigger className="h-11 cursor-pointer">
                                                    <SelectValue placeholder="Choisis ta classe"/>
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {availableBranches.map((branch) => (
                                                        <SelectItem key={branch} value={branch} className="cursor-pointer">
                                                            {branch}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    )}

                                    {/* Matched Template Preview */}
                                    {selectedOption && (
                                        <div className="p-3.5 rounded-lg border bg-primary/5 border-primary/20 space-y-2">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <Badge variant="secondary">{selectedOption.cursus}</Badge>
                                                <Badge variant="default">{selectedOption.filiere}</Badge>
                                                <Badge variant="outline">{selectedOption.groupe}</Badge>
                                                {effectiveBranch && (
                                                    <Badge variant="secondary">Classe : {effectiveBranch}</Badge>
                                                )}
                                                <span className="text-xs text-muted-foreground ml-1">
                                                    • {selectedOption.academicYear}
                                                </span>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                {selectedOption.hasS1 ? (
                                                    <Badge className="bg-green-500 text-xs">
                                                        {getDisplaySemesterShortLabel(selectedOption.filiere, 1)} ✓
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="outline" className="text-xs text-muted-foreground">
                                                        {getDisplaySemesterShortLabel(selectedOption.filiere, 1)} ✕
                                                    </Badge>
                                                )}
                                                {selectedOption.hasS2 ? (
                                                    <Badge className="bg-blue-500 text-xs">
                                                        {getDisplaySemesterShortLabel(selectedOption.filiere, 2)} ✓
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="outline" className="text-xs text-muted-foreground">
                                                        {getDisplaySemesterShortLabel(selectedOption.filiere, 2)} à venir
                                                    </Badge>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="flex justify-center pt-1">
                                <RequestNewPathDialog triggerVariant="link"/>
                            </div>

                            <div className="flex gap-3 pt-4 border-t">
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        setDialogOpen(false);
                                        resetSelection();
                                    }}
                                    className="flex-1 cursor-pointer"
                                >
                                    Annuler
                                </Button>
                                <Button
                                    onClick={handleAddPath}
                                    disabled={!canSubmit}
                                    className="flex-1 cursor-pointer"
                                >
                                    {submitting ? (
                                        <>
                                            <Loader2 className="h-4 w-4 mr-2 animate-spin"/>
                                            Ajout...
                                        </>
                                    ) : (
                                        "Ajouter ce parcours"
                                    )}
                                </Button>
                            </div>
                        </>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}

export default AddAcademicPath;
