import React, {Fragment, useEffect, useMemo, useState} from 'react';
import { toast } from "@components/ui/ToastProvider";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {BookOpen, CheckCircle2, History, Loader2, Plus} from "lucide-react";
import {Card, CardContent} from "@/components/ui/card";
import {Badge} from "@/components/ui/badge";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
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

function AddAcademicPath({onPathAdded, existingPaths = [], disabled}: AddAcademicPathProps) {
    const [dialogOpen, setDialogOpen] = useState(false);
    const [templateOptions, setTemplateOptions] = useState<TemplateOption[]>([]);
    const [loadingTemplates, setLoadingTemplates] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [selectedOption, setSelectedOption] = useState<TemplateOption | null>(null);
    const [selectedBranch, setSelectedBranch] = useState<string>("");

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

    const availableNewYearOptions = useMemo(
        () => [...availableCurrentOptions, ...availablePastOptions],
        [availableCurrentOptions, availablePastOptions]
    );

    const requiresBranch = Boolean(selectedOption?.branches && selectedOption.branches.length > 0);
    const canSubmit = Boolean(selectedOption) && (!requiresBranch || Boolean(selectedBranch)) && !submitting;

    const handleAddPath = async () => {
        if (disabled || !selectedOption) return;
        if (requiresBranch && !selectedBranch) {
            toast.error("Veuillez sélectionner votre classe / groupe");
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
                    branch: requiresBranch ? selectedBranch : undefined,
                    academicYear: selectedOption.academicYear !== "Non spécifié" ? selectedOption.academicYear : undefined,
                    setAsActive: !isPastYear
                })
            });

            const data = await response.json();

            if (data.success) {
                setDialogOpen(false);
                setSelectedOption(null);
                setSelectedBranch("");
                toast.success("Parcours ajouté !");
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

    return (
        <Dialog
            open={dialogOpen}
            onOpenChange={(open) => {
                setDialogOpen(open);
                if (!open) {
                    setSelectedOption(null);
                    setSelectedBranch("");
                }
            }}
        >
            <DialogTrigger asChild>
                <Button size="default" className="w-full sm:w-auto cursor-pointer" disabled={disabled}>
                    <Plus className="h-4 w-4 md:h-5 md:w-5 mr-2"/>
                    Ajouter une année / parcours
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Ajouter une année / parcours</DialogTitle>
                    <DialogDescription>
                        Passez à l&apos;année suivante (ex: P2) ou ajoutez une année précédente (ex: P1 de l&apos;an dernier) pour saisir vos notes et réconcilier votre classement officiel.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                    {loadingTemplates ? (
                        <div className="text-center py-8">
                            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary"/>
                            <p className="text-muted-foreground">Chargement des parcours disponibles...</p>
                        </div>
                    ) : availableNewYearOptions.length === 0 ? (
                        <div className="text-center py-8 space-y-2">
                            {templateOptions.length > 0 ? (
                                <>
                                    <CheckCircle2 className="h-12 w-12 mx-auto mb-2 text-green-500"/>
                                    <p className="font-medium">
                                        Tu as déjà configuré toutes les années académiques disponibles !
                                    </p>
                                    <p className="text-sm text-muted-foreground max-w-md mx-auto">
                                        Si tu t&apos;es trompé de filière ou de spécialité sur l&apos;année actuelle, utilise le bouton « Changer mon parcours ».
                                    </p>
                                </>
                            ) : (
                                <>
                                    <BookOpen className="h-12 w-12 mx-auto mb-2 text-muted-foreground"/>
                                    <p className="text-muted-foreground">
                                        Aucun parcours disponible. Contactez un administrateur.
                                    </p>
                                </>
                            )}
                        </div>
                    ) : (
                        <Fragment>
                            <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                                {availableNewYearOptions.map((option) => {
                                    const isPast = isAcademicYearLocked(option.academicYear);
                                    const isSelected =
                                        selectedOption?.cursus === option.cursus &&
                                        selectedOption?.filiere === option.filiere &&
                                        selectedOption?.groupe === option.groupe &&
                                        selectedOption?.academicYear === option.academicYear;

                                    return (
                                        <Card
                                            key={`${option.cursus}_${option.filiere}_${option.groupe}_${option.academicYear}`}
                                            className={`cursor-pointer transition-all hover:shadow-md ${
                                                isSelected
                                                    ? "border-2 border-primary bg-primary/5"
                                                    : "border-2 border-transparent"
                                            }`}
                                            onClick={() => {
                                                if (!isSelected) {
                                                    setSelectedOption(option);
                                                    setSelectedBranch("");
                                                }
                                            }}
                                        >
                                            <CardContent className="p-4">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="flex-1 space-y-2">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Badge variant="secondary">{option.cursus}</Badge>
                                                            <Badge variant="default">{option.filiere}</Badge>
                                                            <Badge variant="outline">{option.groupe}</Badge>
                                                            <span className="text-sm text-muted-foreground">
                                                                • Année {option.academicYear}
                                                            </span>
                                                            {isPast && (
                                                                <Badge variant="outline" className="text-xs gap-1 text-amber-600 dark:text-amber-400 border-amber-500/40">
                                                                    <History className="h-3 w-3"/>
                                                                    Année passée
                                                                </Badge>
                                                            )}
                                                        </div>

                                                        {option.branches && option.branches.length > 0 && isSelected && (
                                                            <div
                                                                className="pt-1 max-w-xs"
                                                                onClick={(e) => e.stopPropagation()}
                                                            >
                                                                <Select value={selectedBranch} onValueChange={setSelectedBranch}>
                                                                    <SelectTrigger className="w-full cursor-pointer bg-background">
                                                                        <SelectValue placeholder="Choisis ta classe / ton groupe"/>
                                                                    </SelectTrigger>
                                                                    <SelectContent>
                                                                        {option.branches.map((branch) => (
                                                                            <SelectItem className="cursor-pointer" key={branch} value={branch}>
                                                                                {branch}
                                                                            </SelectItem>
                                                                        ))}
                                                                    </SelectContent>
                                                                </Select>
                                                            </div>
                                                        )}

                                                        <div className="flex flex-wrap gap-2">
                                                            {option.hasS1 ? (
                                                                <Badge className="bg-green-500 text-xs">{getDisplaySemesterShortLabel(option.filiere, 1)} ✓</Badge>
                                                            ) : (
                                                                <Badge variant="outline" className="text-xs text-muted-foreground">{getDisplaySemesterShortLabel(option.filiere, 1)} ✕</Badge>
                                                            )}
                                                            {option.hasS2 ? (
                                                                <Badge className="bg-blue-500 text-xs">{getDisplaySemesterShortLabel(option.filiere, 2)} ✓</Badge>
                                                            ) : (
                                                                <Badge variant="outline" className="text-xs text-muted-foreground">{getDisplaySemesterShortLabel(option.filiere, 2)} à venir</Badge>
                                                            )}
                                                            {option.branches && option.branches.length > 0 && (
                                                                <Badge variant="outline" className="text-xs">
                                                                    Classes : {option.branches.join(", ")}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    </div>
                                                    {isSelected && (
                                                        <Badge className="shrink-0">Sélectionné</Badge>
                                                    )}
                                                </div>
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                            </div>
                            <div className="flex justify-center pt-2">
                                <RequestNewPathDialog triggerVariant="link" />
                            </div>
                            <div className="flex gap-3 pt-4 border-t">
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        setDialogOpen(false);
                                        setSelectedOption(null);
                                        setSelectedBranch("");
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
                        </Fragment>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}

export default AddAcademicPath;
