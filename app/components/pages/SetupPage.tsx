"use client";

import {useState, useEffect, useMemo, useRef} from "react";
import {useRouter} from "next/navigation";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle
} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {Label} from "@/components/ui/label";
import RequestNewPathDialog from "@components/dialogs/RequestNewPathDialog";
import {toast} from "@components/ui/ToastProvider";
import {
    GraduationCap,
    Loader2,
    CheckCircle2,
    BookOpen,
    Users,
    Calendar,
    Sparkles,
    ArrowRight,
    Check,
    History,
    Layers
} from "lucide-react";
import {AcademicYearTemplate, Cursus, Filiere, Groupe} from "@lib/grades/types";
import {getCurrentAcademicYear, isAcademicYearLocked} from "@lib/grades/utils";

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

const getCursusLabel = (cursus: string) => {
    const labels: Record<string, { label: string; description: string; icon: string }> = {
        PGE: {
            label: "Programme Grande École",
            description: "Formation d'ingénieur en 5 ans",
            icon: "🎓"
        },
        PEX: {
            label: "Programmes Experts",
            description: "Formation spécialisée du numérique",
            icon: "💻"
        }
    };
    return labels[cursus] || {label: cursus, description: "", icon: "📚"};
};

const getFiliereLabel = (filiere: string) => {
    const labels: Record<string, { label: string; year: string }> = {
        P1: {label: "Prépa 1", year: "1ère année"},
        P2: {label: "Prépa 2", year: "2ème année"},
        I1: {label: "Ingénieur 1", year: "3ème année"},
        I2: {label: "Ingénieur 2", year: "4ème année"},
        I3: {label: "Ingénieur 3", year: "5ème année"},
        L1: {label: "Licence 1", year: "1ère année"},
        L2: {label: "Licence 2", year: "2ème année"},
        L3: {label: "Licence 3", year: "3ème année"},
        M1: {label: "Master 1", year: "4ème année"},
        M2: {label: "Master 2", year: "5ème année"},
        B1: {label: "Bachelor 1", year: "1ère année"},
        B2: {label: "Bachelor 2", year: "2ème année"},
        B3: {label: "Bachelor 3", year: "3ème année"},
    };
    return labels[filiere] || {label: filiere, year: ""};
};

export default function SetupPage() {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [checkingProfile, setCheckingProfile] = useState(true);
    const [loadingCatalog, setLoadingCatalog] = useState(true);
    const initialLoadRef = useRef(false);

    // User info
    const [userName, setUserName] = useState("");
    const [studentNumber, setStudentNumber] = useState("");

    // Full catalog of open (unlocked) year templates
    const [openTemplates, setOpenTemplates] = useState<AcademicYearTemplate[]>([]);

    // Selected values
    const [cursus, setCursus] = useState<Cursus | null>(null);
    const [filiere, setFiliere] = useState<Filiere | null>(null);
    const [groupe, setGroupe] = useState<Groupe | null>(null);
    const [academicYear, setAcademicYear] = useState<string | null>(null);
    const [selectedBranch, setSelectedBranch] = useState<string>("");

    const currentAcademicYear = useMemo(() => getCurrentAcademicYear(), []);
    const currentAcademicStartYear = useMemo(
        () => parseInt(currentAcademicYear.split("-")[0], 10),
        [currentAcademicYear]
    );

    const detectedEntryYear = useMemo(() => {
        const trimmed = studentNumber.trim();
        if (!/^\d{8}$/.test(trimmed)) return null;
        const year = parseInt(trimmed.slice(0, 4), 10);
        if (Number.isNaN(year) || year < 2000 || year > new Date().getFullYear() + 1) return null;
        return year;
    }, [studentNumber]);

    const isAncien = Boolean(detectedEntryYear && detectedEntryYear < currentAcademicStartYear);

    // Check if user already has an academic profile
    useEffect(() => {
        const checkExistingProfile = async () => {
            try {
                const response = await fetch("/api/grades/setup-profile");
                if (!response.ok) {
                    setCheckingProfile(false);
                    return;
                }
                const data = await response.json();
                if (data.exists === true) {
                    router.push("/grades");
                    return;
                }
            } catch (error) {
                console.error("Error checking profile:", error);
            } finally {
                setCheckingProfile(false);
            }
        };
        checkExistingProfile();
    }, [router]);

    // Single initial load: user profile + full year-templates catalog
    useEffect(() => {
        if (initialLoadRef.current) return;
        initialLoadRef.current = true;

        const loadInitialData = async () => {
            setLoadingCatalog(true);
            try {
                const [profileRes, templatesRes] = await Promise.all([
                    fetch("/api/user/profile"),
                    fetch("/api/admin/year-templates?summary=true")
                ]);

                if (profileRes.ok) {
                    const profileData = await profileRes.json();
                    if (profileData.firstName && profileData.lastName) {
                        setUserName(`${profileData.firstName} ${profileData.lastName}`);
                    }
                    if (profileData.studentNumber) {
                        setStudentNumber(profileData.studentNumber);
                    }
                }

                if (templatesRes.ok) {
                    const templatesData = await templatesRes.json();
                    if (templatesData.success && Array.isArray(templatesData.templates)) {
                        const unlocked = (templatesData.templates as AcademicYearTemplate[]).filter(
                            (t) => !isAcademicYearLocked(t.academicYear)
                        );
                        setOpenTemplates(unlocked);
                    }
                }
            } catch (error) {
                console.error("Error loading initial data:", error);
                toast.error("Erreur lors du chargement des parcours disponibles");
            } finally {
                setLoadingCatalog(false);
            }
        };
        loadInitialData();
    }, []);

    // Instant client-side cascading options (zero dead-ends)
    const availableCursus = useMemo(() => {
        const set = new Set(openTemplates.map((t) => t.cursus));
        return Array.from(set).sort();
    }, [openTemplates]);

    const availableFilieres = useMemo(() => {
        if (!cursus) return [];
        const set = new Set(
            openTemplates.filter((t) => t.cursus === cursus).map((t) => t.filiere)
        );
        return sortFilieres(Array.from(set));
    }, [openTemplates, cursus]);

    const availableGroupes = useMemo(() => {
        if (!cursus || !filiere) return [];
        const set = new Set(
            openTemplates
                .filter((t) => t.cursus === cursus && t.filiere === filiere)
                .map((t) => t.groupe)
        );
        return Array.from(set).sort();
    }, [openTemplates, cursus, filiere]);

    const availableYears = useMemo(() => {
        if (!cursus || !filiere || !groupe) return [];
        const set = new Set(
            openTemplates
                .filter((t) => t.cursus === cursus && t.filiere === filiere && t.groupe === groupe)
                .map((t) => t.academicYear)
        );
        return Array.from(set).sort((a, b) => b.localeCompare(a));
    }, [openTemplates, cursus, filiere, groupe]);

    const selectedTemplate = useMemo(() => {
        if (!cursus || !filiere || !groupe || !academicYear) return null;
        return (
            openTemplates.find(
                (t) =>
                    t.cursus === cursus &&
                    t.filiere === filiere &&
                    t.groupe === groupe &&
                    t.academicYear === academicYear
            ) ?? null
        );
    }, [openTemplates, cursus, filiere, groupe, academicYear]);

    const availableBranches = useMemo(
        () => (selectedTemplate?.branches ?? []).filter((b) => Boolean(b && b.trim())),
        [selectedTemplate]
    );

    // Only show Classe selector when there are multiple classes to choose from
    const requiresBranchSelection = availableBranches.length > 1;
    const effectiveBranch =
        availableBranches.length === 1 ? availableBranches[0] : selectedBranch;

    const handleCursusChange = (value: string) => {
        setCursus(value as Cursus);
        setFiliere(null);
        setGroupe(null);
        setAcademicYear(null);
        setSelectedBranch("");
    };

    const handleFiliereChange = (value: string) => {
        setFiliere(value as Filiere);
        setGroupe(null);
        setAcademicYear(null);
        setSelectedBranch("");
    };

    const handleGroupeChange = (value: string) => {
        const nextGroupe = value as Groupe;
        setGroupe(nextGroupe);

        // Auto-select academic year if only 1 open year exists for this combination
        const matchingTemplates = openTemplates.filter(
            (t) => t.cursus === cursus && t.filiere === filiere && t.groupe === nextGroupe
        );
        const years = Array.from(new Set(matchingTemplates.map((t) => t.academicYear))).sort((a, b) =>
            b.localeCompare(a)
        );

        if (years.length === 1) {
            const onlyYear = years[0];
            setAcademicYear(onlyYear);
            const tpl = matchingTemplates.find((t) => t.academicYear === onlyYear);
            const branches = (tpl?.branches ?? []).filter((b) => Boolean(b && b.trim()));
            setSelectedBranch(branches.length === 1 ? branches[0] : "");
        } else {
            setAcademicYear(null);
            setSelectedBranch("");
        }
    };

    const handleYearChange = (value: string) => {
        setAcademicYear(value);
        const tpl = openTemplates.find(
            (t) =>
                t.cursus === cursus &&
                t.filiere === filiere &&
                t.groupe === groupe &&
                t.academicYear === value
        );
        const branches = (tpl?.branches ?? []).filter((b) => Boolean(b && b.trim()));
        setSelectedBranch(branches.length === 1 ? branches[0] : "");
    };

    const handleBranchChange = (value: string) => {
        setSelectedBranch(value);
    };

    const handleSubmit = async () => {
        if (!cursus || !filiere || !groupe || !academicYear) return;
        if (requiresBranchSelection && !effectiveBranch) return;
        setLoading(true);
        try {
            const response = await fetch("/api/grades/setup-profile", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    cursus,
                    filiere,
                    groupe,
                    academicYear,
                    branch: effectiveBranch || undefined
                })
            });

            const data = await response.json();

            if (response.ok || response.status === 409) {
                router.push("/grades");
            } else {
                toast.error(data.error || "Erreur lors de la configuration du profil");
            }
        } catch (error) {
            console.error("Error setting up profile:", error);
            toast.error("Erreur lors de la configuration du profil");
        } finally {
            setLoading(false);
        }
    };

    const steps = requiresBranchSelection ? [1, 2, 3, 4, 5] : [1, 2, 3, 4];
    const completedSteps = [
        Boolean(cursus),
        Boolean(filiere),
        Boolean(groupe),
        Boolean(academicYear),
        ...(requiresBranchSelection ? [Boolean(effectiveBranch)] : [])
    ].filter(Boolean).length;

    const isFormComplete =
        Boolean(cursus) &&
        Boolean(filiere) &&
        Boolean(groupe) &&
        Boolean(academicYear) &&
        (!requiresBranchSelection || Boolean(effectiveBranch));

    if (checkingProfile) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-linear-to-b from-background to-muted">
                <div className="text-center space-y-4">
                    <Loader2 className="h-12 w-12 animate-spin mx-auto text-primary"/>
                    <p className="text-muted-foreground">Vérification de votre profil...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-linear-to-b from-background via-background to-muted/50">
            <div className="px-4 py-8 md:py-12 max-w-2xl mx-auto">
                {/* 2-Step Onboarding Stepper */}
                <div className="mb-6 md:mb-8">
                    <div className="flex items-center justify-center gap-2 sm:gap-4 text-xs sm:text-sm">
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-green-500/15 text-green-700 dark:text-green-400 font-medium">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-green-500 text-white text-xs">
                                <Check className="h-3 w-3"/>
                            </span>
                            <span>Étape 1/2 : Tes informations</span>
                        </div>
                        <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0"/>
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary text-primary-foreground font-medium shadow-sm">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-foreground/20 text-xs font-bold">
                                2
                            </span>
                            <span>Étape 2/2 : Ton parcours</span>
                        </div>
                    </div>
                </div>

                {/* Header */}
                <div className="text-center space-y-4 mb-8 md:mb-10">
                    <div className="inline-flex items-center justify-center p-4 bg-primary/10 rounded-full">
                        <GraduationCap className="h-10 w-10 md:h-12 md:w-12 text-primary"/>
                    </div>
                    <div className="space-y-2">
                        <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
                            {userName ? `Bienvenue ${userName} !` : "Configuration"}
                        </h1>
                        <p className="text-muted-foreground text-base md:text-lg max-w-md mx-auto">
                            Configure ton parcours actuel pour commencer à suivre tes notes 📊
                        </p>
                    </div>

                    {/* Progress indicator */}
                    <div className="flex items-center justify-center gap-2 pt-2">
                        {steps.map((step) => (
                            <div
                                key={step}
                                className={`h-2 w-12 md:w-16 rounded-full transition-all duration-300 ${
                                    step <= completedSteps
                                        ? "bg-primary"
                                        : "bg-muted-foreground/20"
                                }`}
                            />
                        ))}
                    </div>
                    <p className="text-sm text-muted-foreground">
                        {completedSteps}/{steps.length} étapes complétées
                    </p>
                </div>

                {/* Hint for senior students ("anciens") */}
                {isAncien && (
                    <div className="mb-6 p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 flex items-start gap-3">
                        <History className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"/>
                        <div className="text-sm space-y-1">
                            <p className="font-medium text-amber-900 dark:text-amber-200">
                                Tu es déjà à l&apos;EFREI depuis {detectedEntryYear} !
                            </p>
                            <p className="text-amber-800/90 dark:text-amber-300/90">
                                Sélectionne d&apos;abord ton parcours de cette année ({currentAcademicYear}) ci-dessous. Tu pourras ensuite ajouter tes années précédentes en un clic depuis « Mes Notes » pour importer ton historique et tes classements.
                            </p>
                        </div>
                    </div>
                )}

                {/* Main Form Card */}
                <Card className="border-2 shadow-lg">
                    <CardHeader className="pb-4">
                        <CardTitle className="flex items-center gap-2 text-xl">
                            <Sparkles className="h-5 w-5 text-primary"/>
                            Ton parcours académique
                        </CardTitle>
                        <CardDescription>
                            Sélectionne les informations correspondant à ta situation actuelle
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6">
                        {/* Cursus Selection */}
                        <div className="space-y-3">
                            <Label className="flex items-center gap-2 text-sm font-medium">
                                <BookOpen className="h-4 w-4 text-muted-foreground"/>
                                Cursus
                                {cursus && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                            </Label>
                            {loadingCatalog ? (
                                <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/50">
                                    <Loader2 className="h-4 w-4 animate-spin"/>
                                    <span className="text-sm text-muted-foreground">Chargement des parcours...</span>
                                </div>
                            ) : availableCursus.length === 0 ? (
                                <div className="p-4 rounded-lg bg-muted/50 text-sm text-muted-foreground">
                                    Aucun parcours ouvert n&apos;est disponible pour le moment. Contacte un administrateur ou fais une demande ci-dessous.
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {availableCursus.map((c) => {
                                        const info = getCursusLabel(c);
                                        const isSelected = cursus === c;
                                        return (
                                            <button
                                                type="button"
                                                key={c}
                                                onClick={() => handleCursusChange(c)}
                                                className={`p-4 rounded-xl border-2 text-left transition-all duration-200 hover:shadow-md cursor-pointer ${
                                                    isSelected
                                                        ? "border-primary bg-primary/5 shadow-md"
                                                        : "border-border hover:border-primary/50"
                                                }`}
                                            >
                                                <div className="flex items-start gap-3">
                                                    <span className="text-2xl">{info.icon}</span>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="font-semibold text-sm">{c}</p>
                                                        <p className="text-xs text-muted-foreground truncate">
                                                            {info.label}
                                                        </p>
                                                    </div>
                                                    {isSelected && (
                                                        <CheckCircle2 className="h-5 w-5 text-primary shrink-0"/>
                                                    )}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Promo / Niveau (Filiere) Selection */}
                        <div className="space-y-3">
                            <Label className="flex items-center gap-2 text-sm font-medium">
                                <GraduationCap className="h-4 w-4 text-muted-foreground"/>
                                Promo / Niveau
                                {filiere && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                            </Label>
                            <Select
                                value={filiere || ""}
                                onValueChange={handleFiliereChange}
                                disabled={!cursus || availableFilieres.length === 0}
                            >
                                <SelectTrigger className={`h-12 ${!cursus ? "opacity-50" : ""} cursor-pointer`}>
                                    <SelectValue placeholder={
                                        !cursus
                                            ? "Sélectionne d'abord un cursus"
                                            : "Choisis ta promo / ton niveau"
                                    }/>
                                </SelectTrigger>
                                <SelectContent>
                                    {availableFilieres.map((f) => {
                                        const info = getFiliereLabel(f);
                                        return (
                                            <SelectItem key={f} value={f} className="py-3 cursor-pointer">
                                                <div className="flex items-center gap-3">
                                                    <Badge variant="outline" className="font-mono">
                                                        {f}
                                                    </Badge>
                                                    <span>{info.label}</span>
                                                    {info.year && (
                                                        <span className="text-muted-foreground text-xs">
                                                            ({info.year})
                                                        </span>
                                                    )}
                                                </div>
                                            </SelectItem>
                                        );
                                    })}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Cohorte / Filiere (Groupe) Selection */}
                        <div className="space-y-3">
                            <Label className="flex items-center gap-2 text-sm font-medium">
                                <Users className="h-4 w-4 text-muted-foreground"/>
                                Cohorte / Filière
                                {groupe && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                            </Label>
                            <Select
                                value={groupe || ""}
                                onValueChange={handleGroupeChange}
                                disabled={!filiere || availableGroupes.length === 0}
                            >
                                <SelectTrigger className={`h-12 ${!filiere ? "opacity-50" : ""} cursor-pointer`}>
                                    <SelectValue placeholder={
                                        !filiere
                                            ? "Sélectionne d'abord ta promo / niveau"
                                            : "Choisis ta cohorte / filière"
                                    }/>
                                </SelectTrigger>
                                <SelectContent>
                                    {availableGroupes.map((g) => (
                                        <SelectItem key={g} value={g} className="py-3 cursor-pointer">
                                            <div className="flex items-center gap-2">
                                                <Badge variant="secondary">{g}</Badge>
                                            </div>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Academic Year Selection */}
                        <div className="space-y-3">
                            <Label className="flex items-center gap-2 text-sm font-medium">
                                <Calendar className="h-4 w-4 text-muted-foreground"/>
                                Année académique
                                {academicYear && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                            </Label>
                            <Select
                                value={academicYear || ""}
                                onValueChange={handleYearChange}
                                disabled={!groupe || availableYears.length === 0}
                            >
                                <SelectTrigger className={`h-12 ${!groupe ? "opacity-50" : ""} cursor-pointer`}>
                                    <SelectValue placeholder={
                                        !groupe
                                            ? "Sélectionne d'abord ta cohorte"
                                            : "Choisis l'année académique"
                                    }/>
                                </SelectTrigger>
                                <SelectContent>
                                    {availableYears.map((year) => (
                                        <SelectItem key={year} value={year} className="py-3 cursor-pointer">
                                            <div className="flex items-center gap-2">
                                                <Calendar className="h-4 w-4 text-muted-foreground"/>
                                                <span className="font-medium">{year}</span>
                                            </div>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Classe (Branch) Selection - only shown if > 1 branch exists */}
                        {requiresBranchSelection && (
                            <div className="space-y-3">
                                <Label className="flex items-center gap-2 text-sm font-medium">
                                    <Layers className="h-4 w-4 text-muted-foreground"/>
                                    Classe
                                    {effectiveBranch && <CheckCircle2 className="h-4 w-4 text-green-500"/>}
                                </Label>
                                <Select
                                    value={selectedBranch}
                                    onValueChange={handleBranchChange}
                                >
                                    <SelectTrigger className="h-12 cursor-pointer">
                                        <SelectValue placeholder="Choisis ta classe"/>
                                    </SelectTrigger>
                                    <SelectContent>
                                        {availableBranches.map((branch) => (
                                            <SelectItem key={branch} value={branch} className="py-3 cursor-pointer">
                                                <div className="flex items-center gap-2">
                                                    <Badge variant="secondary">{branch}</Badge>
                                                </div>
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        {/* Summary */}
                        {completedSteps > 0 && (
                            <div className="p-4 rounded-xl bg-muted/50 border space-y-3">
                                <p className="text-sm font-medium text-muted-foreground">
                                    Récapitulatif de ta sélection
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {cursus && (
                                        <Badge variant="secondary" className="gap-1">
                                            <BookOpen className="h-3 w-3"/>
                                            {cursus}
                                        </Badge>
                                    )}
                                    {filiere && (
                                        <Badge variant="secondary" className="gap-1">
                                            <GraduationCap className="h-3 w-3"/>
                                            {filiere}
                                        </Badge>
                                    )}
                                    {groupe && (
                                        <Badge variant="secondary" className="gap-1">
                                            <Users className="h-3 w-3"/>
                                            {groupe}
                                        </Badge>
                                    )}
                                    {academicYear && (
                                        <Badge variant="secondary" className="gap-1">
                                            <Calendar className="h-3 w-3"/>
                                            {academicYear}
                                        </Badge>
                                    )}
                                    {effectiveBranch && (
                                        <Badge variant="secondary" className="gap-1">
                                            <Layers className="h-3 w-3"/>
                                            Classe : {effectiveBranch}
                                        </Badge>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Submit Button */}
                        <Button
                            size="lg"
                            className="w-full h-14 text-base font-semibold gap-2 cursor-pointer"
                            disabled={!isFormComplete || loading}
                            onClick={handleSubmit}
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="h-5 w-5 animate-spin"/>
                                    Configuration en cours...
                                </>
                            ) : isFormComplete ? (
                                <>
                                    C&apos;est parti ! 🚀
                                    <ArrowRight className="h-5 w-5"/>
                                </>
                            ) : (
                                <>
                                    Complète ta sélection
                                    <span className="text-sm opacity-70">({completedSteps}/{steps.length})</span>
                                </>
                            )}
                        </Button>
                    </CardContent>
                </Card>

                {/* Help text */}
                <div className="text-center mt-6 px-4 space-y-2">
                    <p className="text-sm text-muted-foreground">
                        Tu pourras modifier ton parcours ou ajouter tes années précédentes plus tard dans « Mes Notes »
                    </p>
                    <div>
                        <RequestNewPathDialog triggerVariant="outline"/>
                    </div>
                </div>
            </div>
        </div>
    );
}
