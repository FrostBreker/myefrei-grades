"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    ArrowRight,
    CheckCircle2,
    GraduationCap,
    Loader2,
    RotateCcw,
    Sparkles,
    Compass,
} from "lucide-react";
import { getSuggestedNextFiliere } from "@lib/email/types";
import { toast } from "@components/ui/ToastProvider";

export interface ReactivateTemplateOption {
    id: string;
    cursus: string;
    filiere: string;
    groupe: string;
    branches: string[];
    academicYear: string;
}

interface ReactivatePageProps {
    firstName: string;
    currentAcademicYear: string;
    hasExistingProfile: boolean;
    alreadyHasCurrentYear: boolean;
    currentYearPathLabel?: string;
    latestPastPath: {
        cursus: string;
        filiere: string;
        groupe: string;
        branch?: string;
        academicYear: string;
    } | null;
    initialMode: string;
    fromFiliereParam?: string;
    toFiliereParam?: string;
    templates: ReactivateTemplateOption[];
}

type ChoiceMode = "upgrade" | "repeat" | "other";

export default function ReactivatePage({
    firstName,
    currentAcademicYear,
    hasExistingProfile,
    alreadyHasCurrentYear,
    currentYearPathLabel,
    latestPastPath,
    initialMode,
    toFiliereParam,
    templates,
}: ReactivatePageProps) {
    const router = useRouter();

    const suggestedNextFiliere =
        toFiliereParam ||
        getSuggestedNextFiliere(latestPastPath?.filiere);

    const hasUpgradeTemplates = useMemo(() => {
        if (!suggestedNextFiliere) return false;
        return templates.some(
            (t) => t.filiere.toUpperCase() === suggestedNextFiliere.toUpperCase()
        );
    }, [templates, suggestedNextFiliere]);

    const hasRepeatTemplates = useMemo(() => {
        if (!latestPastPath?.filiere) return false;
        return templates.some(
            (t) => t.filiere.toUpperCase() === latestPastPath.filiere.toUpperCase()
        );
    }, [templates, latestPastPath]);

    const resolveInitialChoice = (): ChoiceMode => {
        if (!latestPastPath || initialMode === "missing_path" || initialMode === "other") {
            return "other";
        }
        if (initialMode === "repeat" && hasRepeatTemplates) return "repeat";
        if (hasUpgradeTemplates) return "upgrade";
        if (hasRepeatTemplates) return "repeat";
        return "other";
    };

    const [choice, setChoice] = useState<ChoiceMode>(resolveInitialChoice);

    const pickDefaultForMode = (mode: ChoiceMode) => {
        if (mode === "upgrade" && suggestedNextFiliere) {
            const matching = templates.filter(
                (t) => t.filiere.toUpperCase() === suggestedNextFiliere.toUpperCase()
            );
            const sameGroupe = matching.find(
                (t) =>
                    t.cursus === latestPastPath?.cursus &&
                    t.groupe.toUpperCase() === latestPastPath?.groupe.toUpperCase()
            );
            const picked = sameGroupe ?? matching[0];
            if (picked) {
                return {
                    cursus: picked.cursus,
                    filiere: picked.filiere,
                    groupe: picked.groupe,
                    branch: picked.branches.length === 1 ? picked.branches[0] : "",
                };
            }
        }

        if (mode === "repeat" && latestPastPath) {
            const matching = templates.filter(
                (t) => t.filiere.toUpperCase() === latestPastPath.filiere.toUpperCase()
            );
            const sameGroupe = matching.find(
                (t) =>
                    t.cursus === latestPastPath.cursus &&
                    t.groupe.toUpperCase() === latestPastPath.groupe.toUpperCase()
            );
            const picked = sameGroupe ?? matching[0];
            if (picked) {
                return {
                    cursus: picked.cursus,
                    filiere: picked.filiere,
                    groupe: picked.groupe,
                    branch: picked.branches.length === 1 ? picked.branches[0] : "",
                };
            }
        }

        const first = templates[0];
        return {
            cursus: first?.cursus ?? "",
            filiere: first?.filiere ?? "",
            groupe: first?.groupe ?? "",
            branch: first && first.branches.length === 1 ? first.branches[0] : "",
        };
    };

    const initialDefaults = useMemo(() => pickDefaultForMode(choice), []); // eslint-disable-line react-hooks/exhaustive-deps

    const [selectedCursus, setSelectedCursus] = useState(initialDefaults.cursus);
    const [selectedFiliere, setSelectedFiliere] = useState(initialDefaults.filiere);
    const [selectedGroupe, setSelectedGroupe] = useState(initialDefaults.groupe);
    const [selectedBranch, setSelectedBranch] = useState(initialDefaults.branch);
    const [submitting, setSubmitting] = useState(false);

    const handleSelectMode = (nextMode: ChoiceMode) => {
        setChoice(nextMode);
        const defs = pickDefaultForMode(nextMode);
        setSelectedCursus(defs.cursus);
        setSelectedFiliere(defs.filiere);
        setSelectedGroupe(defs.groupe);
        setSelectedBranch(defs.branch);
    };

    const availableCursus = useMemo(
        () => Array.from(new Set(templates.map((t) => t.cursus))).sort(),
        [templates]
    );

    const availableFilieres = useMemo(
        () =>
            Array.from(
                new Set(
                    templates
                        .filter((t) => !selectedCursus || t.cursus === selectedCursus)
                        .map((t) => t.filiere)
                )
            ).sort(),
        [templates, selectedCursus]
    );

    const availableGroupes = useMemo(
        () =>
            Array.from(
                new Set(
                    templates
                        .filter(
                            (t) =>
                                (!selectedCursus || t.cursus === selectedCursus) &&
                                (!selectedFiliere || t.filiere === selectedFiliere)
                        )
                        .map((t) => t.groupe)
                )
            ).sort(),
        [templates, selectedCursus, selectedFiliere]
    );

    const matchedTemplate = useMemo(
        () =>
            templates.find(
                (t) =>
                    t.cursus === selectedCursus &&
                    t.filiere === selectedFiliere &&
                    t.groupe === selectedGroupe
            ) ?? null,
        [templates, selectedCursus, selectedFiliere, selectedGroupe]
    );

    const availableBranches = matchedTemplate?.branches ?? [];

    const handleCursusChange = (val: string) => {
        setSelectedCursus(val);
        const firstForCursus = templates.find((t) => t.cursus === val);
        setSelectedFiliere(firstForCursus?.filiere ?? "");
        setSelectedGroupe(firstForCursus?.groupe ?? "");
        setSelectedBranch(
            firstForCursus && firstForCursus.branches.length === 1
                ? firstForCursus.branches[0]
                : ""
        );
    };

    const handleFiliereChange = (val: string) => {
        setSelectedFiliere(val);
        const firstForFiliere = templates.find(
            (t) => t.cursus === selectedCursus && t.filiere === val
        );
        setSelectedGroupe(firstForFiliere?.groupe ?? "");
        setSelectedBranch(
            firstForFiliere && firstForFiliere.branches.length === 1
                ? firstForFiliere.branches[0]
                : ""
        );
    };

    const handleGroupeChange = (val: string) => {
        setSelectedGroupe(val);
        const tpl = templates.find(
            (t) =>
                t.cursus === selectedCursus &&
                t.filiere === selectedFiliere &&
                t.groupe === val
        );
        setSelectedBranch(tpl && tpl.branches.length === 1 ? tpl.branches[0] : "");
    };

    const handleSubmit = async () => {
        if (!selectedCursus || !selectedFiliere || !selectedGroupe) {
            toast.error("Sélectionne un cursus, une promo et une cohorte.");
            return;
        }
        if (availableBranches.length > 0 && !selectedBranch) {
            toast.error("Sélectionne ta classe.");
            return;
        }

        setSubmitting(true);
        try {
            const endpoint = hasExistingProfile
                ? "/api/grades/paths"
                : "/api/grades/setup-profile";

            const res = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    cursus: selectedCursus,
                    filiere: selectedFiliere,
                    groupe: selectedGroupe,
                    branch: selectedBranch,
                    academicYear: currentAcademicYear,
                    setAsActive: true,
                }),
            });

            const data = await res.json();
            if (res.ok && data.success) {
                toast.success(
                    `Parcours ${selectedFiliere} ${selectedGroupe} (${currentAcademicYear}) activé !`
                );
                router.push("/grades");
                router.refresh();
            } else {
                toast.error(data.error || "Impossible d'ajouter ce parcours.");
            }
        } catch {
            toast.error("Erreur réseau lors de l'activation du parcours.");
        } finally {
            setSubmitting(false);
        }
    };

    if (alreadyHasCurrentYear) {
        return (
            <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
                <Card className="w-full max-w-md text-center">
                    <CardHeader className="space-y-2">
                        <CheckCircle2 className="h-12 w-12 mx-auto text-emerald-600" />
                        <CardTitle>Tu es déjà à jour, {firstName} !</CardTitle>
                        <CardDescription>
                            Ton parcours <strong>{currentYearPathLabel}</strong> pour l&apos;année{" "}
                            <strong>{currentAcademicYear}</strong> est déjà actif.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button asChild className="w-full cursor-pointer">
                            <Link href="/grades">
                                Accéder à mes notes
                                <ArrowRight className="h-4 w-4 ml-2" />
                            </Link>
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto px-4 py-8 sm:py-12 space-y-6">
            <div className="text-center space-y-2">
                <Badge variant="secondary" className="gap-1.5 text-xs">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Rentrée {currentAcademicYear}
                </Badge>
                <h1 className="text-2xl sm:text-3xl font-bold">
                    Content de te revoir, {firstName} !
                </h1>
                {latestPastPath ? (
                    <p className="text-sm sm:text-base text-muted-foreground">
                        En <strong>{latestPastPath.academicYear}</strong>, tu étais en{" "}
                        <strong>
                            {latestPastPath.cursus} {latestPastPath.filiere} {latestPastPath.groupe}
                        </strong>
                        . Choisis ton parcours pour <strong>{currentAcademicYear}</strong> (ton historique reste conservé).
                    </p>
                ) : (
                    <p className="text-sm sm:text-base text-muted-foreground">
                        Choisis ton parcours pour <strong>{currentAcademicYear}</strong> afin d&apos;accéder à tes notes et classements.
                    </p>
                )}
            </div>

            {latestPastPath && (hasUpgradeTemplates || hasRepeatTemplates) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {hasUpgradeTemplates && suggestedNextFiliere && (
                        <button
                            type="button"
                            onClick={() => handleSelectMode("upgrade")}
                            className={`text-left rounded-xl border-2 p-4 transition-all cursor-pointer ${
                                choice === "upgrade"
                                    ? "border-primary bg-primary/5 shadow-sm"
                                    : "border-border hover:border-primary/40"
                            }`}
                        >
                            <GraduationCap className="h-5 w-5 text-primary mb-2" />
                            <div className="font-semibold text-sm">
                                Passer en {suggestedNextFiliere}
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">
                                Passage en année supérieure ({currentAcademicYear})
                            </p>
                        </button>
                    )}

                    {hasRepeatTemplates && (
                        <button
                            type="button"
                            onClick={() => handleSelectMode("repeat")}
                            className={`text-left rounded-xl border-2 p-4 transition-all cursor-pointer ${
                                choice === "repeat"
                                    ? "border-primary bg-primary/5 shadow-sm"
                                    : "border-border hover:border-primary/40"
                            }`}
                        >
                            <RotateCcw className="h-5 w-5 text-amber-600 mb-2" />
                            <div className="font-semibold text-sm">
                                Redoubler en {latestPastPath.filiere}
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">
                                Continuer en {latestPastPath.filiere} sur {currentAcademicYear}
                            </p>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => handleSelectMode("other")}
                        className={`text-left rounded-xl border-2 p-4 transition-all cursor-pointer ${
                            choice === "other"
                                ? "border-primary bg-primary/5 shadow-sm"
                                : "border-border hover:border-primary/40"
                        }`}
                    >
                        <Compass className="h-5 w-5 text-muted-foreground mb-2" />
                        <div className="font-semibold text-sm">Autre parcours</div>
                        <p className="text-xs text-muted-foreground mt-1">
                            Réorientation ou choix manuel
                        </p>
                    </button>
                </div>
            )}

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">
                        Confirme ton parcours ({currentAcademicYear})
                    </CardTitle>
                    <CardDescription>
                        {templates.length === 0
                            ? `Aucune maquette n'est encore publiée pour ${currentAcademicYear}.`
                            : "Vérifie ta cohorte et ta classe avant de valider."}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {templates.length > 0 ? (
                        <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label>Cursus</Label>
                                    <Select value={selectedCursus} onValueChange={handleCursusChange}>
                                        <SelectTrigger className="cursor-pointer">
                                            <SelectValue placeholder="Choisir un cursus" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {availableCursus.map((c) => (
                                                <SelectItem key={c} value={c} className="cursor-pointer">
                                                    {c}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-1.5">
                                    <Label>Promo / Niveau</Label>
                                    <Select value={selectedFiliere} onValueChange={handleFiliereChange}>
                                        <SelectTrigger className="cursor-pointer">
                                            <SelectValue placeholder="Choisir une promo" />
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

                                <div className="space-y-1.5">
                                    <Label>Cohorte / Spécialité</Label>
                                    <Select value={selectedGroupe} onValueChange={handleGroupeChange}>
                                        <SelectTrigger className="cursor-pointer">
                                            <SelectValue placeholder="Choisir une cohorte" />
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

                                {availableBranches.length > 0 && (
                                    <div className="space-y-1.5">
                                        <Label>Classe</Label>
                                        <Select value={selectedBranch} onValueChange={setSelectedBranch}>
                                            <SelectTrigger className="cursor-pointer">
                                                <SelectValue placeholder="Choisir ta classe" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {availableBranches.map((b) => (
                                                    <SelectItem key={b} value={b} className="cursor-pointer">
                                                        {b}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                            </div>

                            <Button
                                type="button"
                                onClick={() => void handleSubmit()}
                                disabled={
                                    submitting ||
                                    !selectedCursus ||
                                    !selectedFiliere ||
                                    !selectedGroupe ||
                                    (availableBranches.length > 0 && !selectedBranch)
                                }
                                className="w-full cursor-pointer"
                                size="lg"
                            >
                                {submitting ? (
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                ) : (
                                    <CheckCircle2 className="h-4 w-4 mr-2" />
                                )}
                                Activer {selectedFiliere} {selectedGroupe} ({currentAcademicYear})
                            </Button>
                        </>
                    ) : (
                        <Button asChild variant="outline" className="w-full cursor-pointer">
                            <Link href="/grades">Aller sur mes notes</Link>
                        </Button>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
