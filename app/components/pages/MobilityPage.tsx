"use client";

import React, {useCallback, useEffect, useMemo, useState} from "react";
import {toast} from "@components/ui/ToastProvider";
import {
    MobilityDestination,
    MobilityEntryTrack,
    MobilityOrientation,
    MobilityOverviewResponse,
    MobilityProbabilityLevel,
    MobilityProfile,
    MobilityRegion,
    MobilitySelectivity,
} from "@lib/mobility/types";
import {evaluateUserMobility} from "@lib/mobility/simulator";
import {MobilityDemandChart} from "@components/mobility/MobilityDemandChart";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Switch} from "@/components/ui/switch";
import {Tabs, TabsContent, TabsList, TabsTrigger} from "@/components/ui/tabs";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    Briefcase,
    CheckCircle2,
    Compass,
    Globe,
    GraduationCap,
    HelpCircle,
    Info,
    Loader2,
    Plus,
    Save,
    Search,
    ShieldAlert,
    Sparkles,
    Trash2,
    Users,
    X,
    XCircle,
} from "lucide-react";

const SELECTIVITY_BADGE: Record<MobilitySelectivity, { label: string; className: string }> = {
    tres_haute: {label: "Très haute", className: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30"},
    haute: {label: "Haute", className: "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30"},
    moyenne: {label: "Moyenne", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"},
    accessible: {label: "Accessible", className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"},
};

const PROBABILITY_BADGE: Record<MobilityProbabilityLevel, { label: string; className: string }> = {
    elevee: {label: "Élevée", className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"},
    moyenne: {label: "Moyenne", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400"},
    faible: {label: "Faible", className: "bg-rose-500/15 text-rose-600 dark:text-rose-400"},
    ineligible: {label: "Inéligible", className: "bg-destructive/15 text-destructive"},
};

const REGIONS: ("Toutes" | MobilityRegion)[] = [
    "Toutes",
    "Amérique du Nord",
    "Europe",
    "Asie",
    "Afrique",
];

function formatDateFr(isoDate: string): string {
    if (!isoDate) return "–";
    const d = new Date(`${isoDate}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString("fr-FR", {day: "2-digit", month: "2-digit", year: "numeric"});
}

export default function MobilityPage() {
    const [data, setData] = useState<MobilityOverviewResponse | null>(null);
    const [draft, setDraft] = useState<MobilityProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [regionFilter, setRegionFilter] = useState<"Toutes" | MobilityRegion>("Toutes");
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [probabilityFilter, setProbabilityFilter] = useState<"all" | "elevee" | "accessible" | "eligible">("all");
    const [sortBy, setSortBy] = useState<"default" | "probability" | "capacity" | "name">("default");
    const [isDirty, setIsDirty] = useState(false);
    const [avgInputs, setAvgInputs] = useState<{ s1: string; s2: string; s3: string }>({
        s1: "",
        s2: "",
        s3: "",
    });

    const syncAvgInputsFromProfile = (prof: MobilityProfile) => {
        setAvgInputs({
            s1: prof.customAverages.s1 !== null ? String(prof.customAverages.s1) : "",
            s2: prof.customAverages.s2 !== null ? String(prof.customAverages.s2) : "",
            s3: prof.customAverages.s3 !== null ? String(prof.customAverages.s3) : "",
        });
    };

    useEffect(() => {
        let active = true;
        fetch("/api/mobility")
            .then(async (res) => {
                const json = await res.json();
                if (!res.ok) throw new Error(json.error || "Erreur de chargement");
                return json as MobilityOverviewResponse;
            })
            .then((overview) => {
                if (!active) return;
                setData(overview);
                setDraft(overview.profile);
                syncAvgInputsFromProfile(overview.profile);
                setLoading(false);
            })
            .catch((err) => {
                if (!active) return;
                setError(err instanceof Error ? err.message : "Erreur inconnue");
                setLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    const destBySlug = useMemo(() => {
        const map = new Map<string, MobilityDestination>();
        for (const d of data?.destinations ?? []) {
            map.set(d.slug, d);
        }
        return map;
    }, [data?.destinations]);

    // Real-time local evaluation as user edits grades, constraints, or wishes
    const liveEval = useMemo(() => {
        if (!data || !draft) return null;
        return evaluateUserMobility(draft, data.autoAverages, data.destinations, {
            assignments: data.evaluation.liveAssignedSlug && data.evaluation.liveAssignedWishIndex !== null
                ? new Map([
                    [
                        draft.userId,
                        {
                            slug: data.evaluation.liveAssignedSlug,
                            wishIndex: data.evaluation.liveAssignedWishIndex,
                        },
                    ],
                ])
                : new Map(),
            rankByUserId: data.evaluation.livePoolRank !== null
                ? new Map([[draft.userId, data.evaluation.livePoolRank]])
                : new Map(),
            liveStats: data.liveStats,
            poolSize: data.evaluation.livePoolSize,
        });
    }, [data, draft]);

    const updateDraft = (updater: (prev: MobilityProfile) => MobilityProfile) => {
        setDraft((prev) => (prev ? updater(prev) : prev));
        setIsDirty(true);
        setSaveMessage(null);
    };

    const handleSave = useCallback(async (overrideDraft?: MobilityProfile) => {
        const toSave = overrideDraft ?? draft;
        if (!toSave) return;
        setSaving(true);
        setSaveMessage(null);
        setError(null);
        try {
            const res = await fetch("/api/mobility", {
                method: "PUT",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify(toSave),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Erreur lors de la sauvegarde");
            const overview = json as MobilityOverviewResponse;
            setData(overview);
            setDraft(overview.profile);
            syncAvgInputsFromProfile(overview.profile);
            setIsDirty(false);
            setSaveMessage("Vœux et profil enregistrés !");
            toast.success("Vœux et profil de mobilité enregistrés !");
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Erreur de sauvegarde";
            setError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    }, [draft]);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                if (isDirty && !saving) {
                    void handleSave();
                } else if (!isDirty) {
                    toast.info("Aucune modification à enregistrer.");
                }
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [isDirty, saving, handleSave]);

    useEffect(() => {
        if (!isDirty) return;
        const onBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, [isDirty]);

    const handleOrientationSelect = (orientation: MobilityOrientation) => {
        if (!draft) return;
        const selectedMajor = data?.majors.find((m) => m.slug === draft.majorSlug);
        const keepMajor = selectedMajor && selectedMajor.track === orientation;
        updateDraft((prev) => ({
            ...prev,
            orientation,
            majorSlug: keepMajor ? prev.majorSlug : null,
            minorSlug: orientation === "CLASSIQUE" ? prev.minorSlug : null,
        }));
    };

    const handleMajorSelect = (majorSlug: string | null) => {
        updateDraft((prev) => ({
            ...prev,
            majorSlug: prev.majorSlug === majorSlug ? null : majorSlug,
        }));
    };

    const handleMinorSelect = (minorSlug: string) => {
        updateDraft((prev) => ({
            ...prev,
            minorSlug: minorSlug === "__none__" ? null : minorSlug,
        }));
    };

    const handleAverageInputChange = (field: "s1" | "s2" | "s3", rawValue: string) => {
        const normalized = rawValue.replace(",", ".");
        if (normalized !== "" && !/^\d{0,2}(\.\d{0,2})?$/.test(normalized)) {
            return;
        }
        setAvgInputs((prev) => ({...prev, [field]: normalized}));

        if (normalized === "" || normalized === ".") {
            updateDraft((prev) => ({
                ...prev,
                customAverages: {...prev.customAverages, [field]: null},
            }));
            return;
        }

        const parsed = Number(normalized);
        if (!Number.isFinite(parsed)) return;
        const clamped = Math.max(0, Math.min(20, parsed));
        if (clamped !== parsed) {
            setAvgInputs((prev) => ({...prev, [field]: String(clamped)}));
        }
        updateDraft((prev) => ({
            ...prev,
            customAverages: {...prev.customAverages, [field]: clamped},
        }));
    };

    const handleAverageInputBlur = (field: "s1" | "s2" | "s3") => {
        const raw = avgInputs[field].trim();
        if (raw === "" || raw === ".") {
            setAvgInputs((prev) => ({...prev, [field]: ""}));
            return;
        }
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) {
            setAvgInputs((prev) => ({...prev, [field]: ""}));
            return;
        }
        const clamped = Math.max(0, Math.min(20, Math.round(parsed * 100) / 100));
        setAvgInputs((prev) => ({...prev, [field]: String(clamped)}));
    };

    const addWish = (slug: string) => {
        updateDraft((prev) => {
            if (prev.wishes.includes(slug)) return prev;
            return {...prev, wishes: [...prev.wishes, slug]};
        });
    };

    const removeWish = (slug: string) => {
        updateDraft((prev) => ({
            ...prev,
            wishes: prev.wishes.filter((w) => w !== slug),
        }));
    };

    const moveWish = (index: number, direction: -1 | 1) => {
        updateDraft((prev) => {
            const target = index + direction;
            if (target < 0 || target >= prev.wishes.length) return prev;
            const next = [...prev.wishes];
            [next[index], next[target]] = [next[target], next[index]];
            return {...prev, wishes: next};
        });
    };

    const autoFillWishes = () => {
        if (!data || !liveEval) return;
        const statusRank = (slug: string): number => {
            const st = liveEval.destinations[slug]?.eligibility.status;
            if (st === "eligible") return 0;
            if (st === "warning") return 1;
            return 2;
        };
        const prioritizedSlugs = data.destinations
            .filter((d) => d.isOpen)
            .sort((a, b) => statusRank(a.slug) - statusRank(b.slug))
            .map((d) => d.slug);
        updateDraft((prev) => ({...prev, wishes: prioritizedSlugs.slice(0, 8)}));
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary"/>
            </div>
        );
    }

    if (error && !data) {
        return (
            <div className="max-w-4xl mx-auto p-6">
                <Card className="border-destructive">
                    <CardContent className="p-6 text-center text-destructive">{error}</CardContent>
                </Card>
            </div>
        );
    }

    if (!data || !draft || !liveEval) return null;

    const {orientationBreakdown, autoAverages, destinations, majors, minors, majorBreakdown, minorBreakdown, liveStats} = data;
    const openDestinationsCount = destinations.filter((d) => d.isOpen).length;
    const isUsingLocalSimulation =
        draft.customAverages.s1 !== null ||
        draft.customAverages.s2 !== null ||
        draft.customAverages.s3 !== null;
    const fisaMajors = majors.filter((m) => m.track === "APPRENTISSAGE" && m.isOpen);
    const classiqueMajors = majors.filter((m) => m.track === "CLASSIQUE" && m.isOpen);
    const majorCountBySlug = new Map(majorBreakdown.map((item) => [item.slug, item.count]));
    const minorCountBySlug = new Map(minorBreakdown.map((item) => [item.slug, item.count]));
    const totalFisaMajorVotes = fisaMajors.reduce((acc, m) => acc + (majorCountBySlug.get(m.slug) ?? 0), 0);
    const totalClassiqueMajorVotes = classiqueMajors.reduce((acc, m) => acc + (majorCountBySlug.get(m.slug) ?? 0), 0);
    const totalMinorVotes = minorBreakdown.reduce((acc, m) => acc + m.count, 0);
    const remainingDestinations = destinations.filter(
        (d) => d.isOpen && !draft.wishes.includes(d.slug)
    );
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const probOrder: Record<MobilityProbabilityLevel, number> = {
        elevee: 3,
        moyenne: 2,
        faible: 1,
        ineligible: 0,
    };
    const filteredDestinations = destinations
        .filter((d) => {
            if (regionFilter !== "Toutes" && d.region !== regionFilter) return false;
            if (normalizedQuery) {
                const haystack = `${d.country} ${d.city} ${d.universityName} ${d.region}`.toLowerCase();
                if (!haystack.includes(normalizedQuery)) return false;
            }
            if (probabilityFilter !== "all") {
                const level = liveEval.destinations[d.slug]?.probability.level ?? "ineligible";
                if (probabilityFilter === "elevee" && level !== "elevee") return false;
                if (probabilityFilter === "accessible" && level !== "elevee" && level !== "moyenne") return false;
                if (probabilityFilter === "eligible" && (!d.isOpen || level === "ineligible")) return false;
            }
            return true;
        })
        .sort((a, b) => {
            if (sortBy === "probability") {
                const pa = probOrder[liveEval.destinations[a.slug]?.probability.level ?? "ineligible"];
                const pb = probOrder[liveEval.destinations[b.slug]?.probability.level ?? "ineligible"];
                if (pb !== pa) return pb - pa;
                return b.quotaMax - a.quotaMax;
            }
            if (sortBy === "capacity") {
                return b.quotaMax - a.quotaMax;
            }
            if (sortBy === "name") {
                return a.country.localeCompare(b.country, "fr");
            }
            return 0;
        });

    const predictedBestDest = liveEval.predictedBestSlug
        ? destBySlug.get(liveEval.predictedBestSlug)
        : null;
    const liveAssignedDest = liveEval.liveAssignedSlug
        ? destBySlug.get(liveEval.liveAssignedSlug)
        : null;

    const totalResponses = Math.max(1, orientationBreakdown.total);
    const pctClassique = Math.round((orientationBreakdown.classique / totalResponses) * 100);
    const pctApprentissage = Math.round((orientationBreakdown.apprentissage / totalResponses) * 100);
    const pctUndecided = Math.max(0, 100 - pctClassique - pctApprentissage);

    return (
        <div className="min-h-screen bg-background py-4 md:py-8">
            <div className="px-3 md:px-4 max-w-7xl mx-auto space-y-6">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <h1 className="text-2xl md:text-4xl font-bold flex items-center gap-3">
                                <Globe className="h-6 w-6 md:h-8 md:w-8 text-primary"/>
                                Mobilité &amp; Vœux ING1
                            </h1>
                            <Badge variant={autoAverages.isP2 ? "default" : "secondary"}>
                                {autoAverages.isP2
                                    ? "Pool P2 actif"
                                    : `Mode projection (${autoAverages.latestLevel ?? "P1"})`}
                            </Badge>
                        </div>
                        <p className="text-sm md:text-base text-muted-foreground mt-1">
                            Choisis ton parcours ING1 (Classique S5 ou Apprentissage) et simule tes chances d&apos;obtenir chaque destination.
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        {saveMessage && (
                            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5"/>
                                {saveMessage}
                            </span>
                        )}
                        <Button
                            onClick={() => void handleSave()}
                            disabled={saving || !isDirty}
                            className="gap-2 cursor-pointer"
                        >
                            {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Save className="h-4 w-4"/>}
                            Enregistrer
                        </Button>
                    </div>
                </div>

                {error && (
                    <div className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
                        {error}
                    </div>
                )}

                {/* Orientation Choice Card */}
                <Card>
                    <CardHeader className="pb-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <CardTitle className="text-base">Ton vœu d&apos;orientation pour l&apos;ING1</CardTitle>
                                <CardDescription>
                                    Modifiable à tout moment — les étudiants en apprentissage (FISA) sont automatiquement exclus du pool mobilité S5.
                                </CardDescription>
                            </div>
                            <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                                <Users className="h-3.5 w-3.5"/>
                                {orientationBreakdown.total} réponse{orientationBreakdown.total > 1 ? "s" : ""} · {orientationBreakdown.p2PoolCount} dans le pool P2
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <button
                                type="button"
                                onClick={() => handleOrientationSelect("CLASSIQUE")}
                                className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer ${
                                    draft.orientation === "CLASSIQUE"
                                        ? "border-primary bg-primary/10 shadow-sm"
                                        : "border-border hover:border-primary/40 bg-muted/20"
                                }`}
                            >
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="font-semibold flex items-center gap-2 text-sm">
                                        <Compass className="h-4 w-4 text-primary"/>
                                        Parcours Classique
                                    </span>
                                    {draft.orientation === "CLASSIQUE" && (
                                        <Badge className="text-[10px]">Sélectionné</Badge>
                                    )}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    Départ en mobilité de groupe au Semestre 5 parmi les {openDestinationsCount} destination{openDestinationsCount > 1 ? "s" : ""} partenaire{openDestinationsCount > 1 ? "s" : ""}.
                                </p>
                            </button>

                            <button
                                type="button"
                                onClick={() => handleOrientationSelect("APPRENTISSAGE")}
                                className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer ${
                                    draft.orientation === "APPRENTISSAGE"
                                        ? "border-emerald-500 bg-emerald-500/10 shadow-sm"
                                        : "border-border hover:border-emerald-500/40 bg-muted/20"
                                }`}
                            >
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="font-semibold flex items-center gap-2 text-sm">
                                        <Briefcase className="h-4 w-4 text-emerald-500"/>
                                        Apprentissage (FISA)
                                    </span>
                                    {draft.orientation === "APPRENTISSAGE" && (
                                        <Badge className="bg-emerald-600 text-[10px]">Sélectionné</Badge>
                                    )}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    Cycle ingénieur en alternance : hors classement S5, mobilité de 3 mois min. avec l&apos;entreprise.
                                </p>
                            </button>

                            <button
                                type="button"
                                onClick={() => handleOrientationSelect("UNDECIDED")}
                                className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer ${
                                    draft.orientation === "UNDECIDED"
                                        ? "border-amber-500 bg-amber-500/10 shadow-sm"
                                        : "border-border hover:border-amber-500/40 bg-muted/20"
                                }`}
                            >
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="font-semibold flex items-center gap-2 text-sm">
                                        <HelpCircle className="h-4 w-4 text-amber-500"/>
                                        Pas encore décidé
                                    </span>
                                    {draft.orientation === "UNDECIDED" && (
                                        <Badge className="bg-amber-600 text-[10px]">Sélectionné</Badge>
                                    )}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    Tu peux quand même simuler tes vœux librement sans entrer dans le pool officiel.
                                </p>
                            </button>
                        </div>

                        {orientationBreakdown.total > 0 && (
                            <div className="space-y-1.5">
                                <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden flex">
                                    <div className="bg-primary h-full" style={{width: `${pctClassique}%`}}/>
                                    <div className="bg-emerald-500 h-full" style={{width: `${pctApprentissage}%`}}/>
                                    <div className="bg-amber-500 h-full" style={{width: `${pctUndecided}%`}}/>
                                </div>
                                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                    <span className="flex items-center gap-1.5">
                                        <span className="h-2 w-2 rounded-full bg-primary"/>
                                        Classique : <strong className="text-foreground">{pctClassique}%</strong> ({orientationBreakdown.classique})
                                    </span>
                                    <span className="flex items-center gap-1.5">
                                        <span className="h-2 w-2 rounded-full bg-emerald-500"/>
                                        Apprentissage : <strong className="text-foreground">{pctApprentissage}%</strong> ({orientationBreakdown.apprentissage})
                                    </span>
                                    <span className="flex items-center gap-1.5">
                                        <span className="h-2 w-2 rounded-full bg-amber-500"/>
                                        Indécis : <strong className="text-foreground">{pctUndecided}%</strong> ({orientationBreakdown.undecided})
                                    </span>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Major Choice Card (FISA I1 or Classique I2) */}
                {draft.orientation === "APPRENTISSAGE" && (
                    <Card className="border-emerald-500/40 bg-emerald-500/5">
                        <CardHeader className="pb-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                    <CardTitle className="text-base flex items-center gap-2">
                                        <Briefcase className="h-4 w-4 text-emerald-500"/>
                                        Ta majeure en Apprentissage (dès l&apos;I1)
                                    </CardTitle>
                                    <CardDescription className="text-xs mt-0.5">
                                        En apprentissage (FISA), tu ne participes pas au pool mobilité S5 (mobilité de 3 mois min. avec ton entreprise) et tu choisis ta majeure dès l&apos;I1.
                                    </CardDescription>
                                </div>
                                <Badge variant="outline" className="text-xs self-start sm:self-auto">
                                    {totalFisaMajorVotes} choix enregistrés
                                </Badge>
                            </div>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {fisaMajors.map((major) => {
                                    const isSelected = draft.majorSlug === major.slug;
                                    const count = majorCountBySlug.get(major.slug) ?? 0;
                                    const pct = totalFisaMajorVotes > 0 ? Math.round((count / totalFisaMajorVotes) * 100) : 0;
                                    return (
                                        <button
                                            key={major.slug}
                                            type="button"
                                            onClick={() => handleMajorSelect(major.slug)}
                                            className={`text-left p-3.5 rounded-xl border-2 transition-all cursor-pointer ${
                                                isSelected
                                                    ? "border-emerald-500 bg-emerald-500/10 shadow-sm"
                                                    : "border-border bg-background/70 hover:border-emerald-500/40"
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2 mb-1">
                                                <span className="font-semibold text-sm leading-snug">{major.name}</span>
                                                {isSelected && (
                                                    <Badge className="bg-emerald-600 text-[10px] shrink-0">Choisi</Badge>
                                                )}
                                            </div>
                                            {major.description && (
                                                <p className="text-xs text-muted-foreground mb-2.5">{major.description}</p>
                                            )}
                                            <div className="space-y-1">
                                                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                                    <div className="h-full bg-emerald-500" style={{width: `${pct}%`}}/>
                                                </div>
                                                <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
                                                    <span>{count} étudiant{count > 1 ? "s" : ""}</span>
                                                    <span>{pct}%</span>
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </CardContent>
                    </Card>
                )}

                {draft.orientation === "CLASSIQUE" && (
                    <Card>
                        <CardHeader className="pb-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                    <CardTitle className="text-base flex items-center gap-2">
                                        <GraduationCap className="h-4 w-4 text-primary"/>
                                        Majeure &amp; Mineure envisagées (FISE — choix en I2)
                                    </CardTitle>
                                    <CardDescription className="text-xs mt-0.5">
                                        Majeure : 336h sur 2 semestres (🇬🇧 = parcours anglophone) · Mineure : électif de 56h (1 au choix).
                                    </CardDescription>
                                </div>
                                {classiqueMajors.length > 0 && (
                                    <Badge variant="outline" className="text-xs self-start sm:self-auto">
                                        {totalClassiqueMajorVotes} choix majeure
                                    </Badge>
                                )}
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {classiqueMajors.length === 0 ? (
                                <p className="text-xs text-muted-foreground italic">
                                    La liste officielle des majeures du parcours classique (I2) sera ajoutée très prochainement.
                                </p>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {classiqueMajors.map((major) => {
                                        const isSelected = draft.majorSlug === major.slug;
                                        const count = majorCountBySlug.get(major.slug) ?? 0;
                                        const pct = totalClassiqueMajorVotes > 0 ? Math.round((count / totalClassiqueMajorVotes) * 100) : 0;
                                        return (
                                            <button
                                                key={major.slug}
                                                type="button"
                                                onClick={() => handleMajorSelect(major.slug)}
                                                className={`text-left p-3 rounded-lg border-2 transition-all cursor-pointer ${
                                                    isSelected
                                                        ? "border-primary bg-primary/10"
                                                        : "border-border bg-muted/20 hover:border-primary/40"
                                                }`}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <span className="font-semibold text-xs md:text-sm">
                                                        {major.isEnglish ? "🇬🇧 " : ""}{major.name}
                                                    </span>
                                                    {isSelected && <Badge className="text-[10px] shrink-0">Choisi</Badge>}
                                                </div>
                                                {major.description && (
                                                    <p className="text-[11px] text-muted-foreground mt-1 line-clamp-2">{major.description}</p>
                                                )}
                                                <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                                                    <span>{count} étudiant{count > 1 ? "s" : ""}</span>
                                                    <span>{pct}%</span>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}

                            {/* Mineure FISE (56h) */}
                            {minors.length > 0 && (
                                <div className="pt-3 border-t border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="space-y-0.5">
                                        <Label className="text-xs font-semibold">Mineure envisagée (Électif de 56h — 1 par étudiant)</Label>
                                        <p className="text-[11px] text-muted-foreground">
                                            {totalMinorVotes} choix enregistrés sur la promo
                                        </p>
                                    </div>
                                    <Select
                                        value={draft.minorSlug ?? "__none__"}
                                        onValueChange={handleMinorSelect}
                                    >
                                        <SelectTrigger className="w-full sm:w-96 cursor-pointer text-xs">
                                            <SelectValue placeholder="Choisir une mineure (optionnel)"/>
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="__none__">Aucune mineure sélectionnée</SelectItem>
                                            {minors.map((minor) => {
                                                const count = minorCountBySlug.get(minor.slug) ?? 0;
                                                return (
                                                    <SelectItem key={minor.slug} value={minor.slug}>
                                                        {minor.name} ({count})
                                                    </SelectItem>
                                                );
                                            })}
                                        </SelectContent>
                                    </Select>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                )}

                {/* Main Tabs */}
                <Tabs defaultValue={draft.orientation === "APPRENTISSAGE" ? "destinations" : "simulator"} className="space-y-4">
                    <TabsList className="grid w-full grid-cols-3">
                        <TabsTrigger value="simulator" className="text-xs md:text-sm cursor-pointer">
                            Mes Vœux &amp; Simulateur
                        </TabsTrigger>
                        <TabsTrigger value="destinations" className="text-xs md:text-sm cursor-pointer">
                            Les {destinations.length} Destinations
                        </TabsTrigger>
                        <TabsTrigger value="demand" className="text-xs md:text-sm cursor-pointer">
                            Demande &amp; Stats Live
                        </TabsTrigger>
                    </TabsList>

                    {/* TAB 1: SIMULATOR & WISHES */}
                    <TabsContent value="simulator" className="space-y-4">
                        {/* KPI Summary Strip */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                            <Card className="bg-linear-to-br from-primary/10 to-primary/5">
                                <CardContent className="p-4">
                                    <div className="text-xs text-muted-foreground flex items-center justify-between">
                                        <span>Score académique</span>
                                        <Badge variant="outline" className="text-[10px]">
                                            {liveEval.usedSemesters.length > 0
                                                ? liveEval.usedSemesters.join("+")
                                                : draft.entryTrack}
                                        </Badge>
                                    </div>
                                    <div className="text-2xl font-bold mt-1 tabular-nums">
                                        {liveEval.academicScore !== null
                                            ? `${liveEval.academicScore.toFixed(2)}/20`
                                            : "–"}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground mt-0.5">
                                        Formule {draft.entryTrack === "P1" ? "(S1+S2+S3)/3" : draft.entryTrack === "P1D" ? "(S2+S3)/2" : "S3"}
                                    </div>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardContent className="p-4">
                                    <div className="text-xs text-muted-foreground">Rang estimé (Promo ~{liveEval.estimatedPromoSize})</div>
                                    <div className="text-2xl font-bold mt-1 tabular-nums text-indigo-500">
                                        {liveEval.estimatedPromoRank !== null
                                            ? `#${liveEval.estimatedPromoRank}/${liveEval.estimatedPromoSize}`
                                            : "–"}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground mt-0.5">
                                        {liveEval.estimatedTopPercent !== null
                                            ? `Top ${liveEval.estimatedTopPercent}% (calibration 2029)`
                                            : "Renseigne tes moyennes"}
                                    </div>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardContent className="p-4">
                                    <div className="text-xs text-muted-foreground">Meilleur vœu probable</div>
                                    <div className="text-lg font-bold mt-1 truncate">
                                        {predictedBestDest
                                            ? `${predictedBestDest.flag} ${predictedBestDest.city}`
                                            : "–"}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground mt-0.5">
                                        {predictedBestDest && liveEval.predictedBestWishIndex !== null
                                            ? `Vœu #${liveEval.predictedBestWishIndex + 1} · ${liveEval.destinations[predictedBestDest.slug]?.probability.percent ?? 0}% estimé`
                                            : "Ajoute des vœux ci-dessous"}
                                    </div>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardContent className="p-4">
                                    <div className="text-xs text-muted-foreground flex items-center justify-between gap-1">
                                        <span>Simulation Pool P2 Live</span>
                                        {isDirty && (
                                            <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600 dark:text-amber-400 shrink-0">
                                                Basé sur tes vœux enregistrés
                                            </Badge>
                                        )}
                                    </div>
                                    <div className="text-lg font-bold mt-1 truncate text-emerald-600 dark:text-emerald-400">
                                        {liveAssignedDest
                                            ? `${liveAssignedDest.flag} ${liveAssignedDest.city}`
                                            : autoAverages.isP2
                                                ? "En attente"
                                                : "Mode projection"}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground mt-0.5">
                                        {liveEval.livePoolRank !== null
                                            ? `Rang #${liveEval.livePoolRank}/${liveEval.livePoolSize} inscrits P2`
                                            : `${liveEval.livePoolSize} étudiant${liveEval.livePoolSize > 1 ? "s" : ""} dans le pool P2`}
                                    </div>
                                </CardContent>
                            </Card>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                            {/* Left Column: Profile & Simulation Inputs */}
                            <div className="lg:col-span-4 space-y-4">
                                <Card>
                                    <CardHeader className="pb-3">
                                        <CardTitle className="text-base flex items-center gap-2">
                                            <GraduationCap className="h-4 w-4 text-primary"/>
                                            Parcours &amp; Moyennes
                                        </CardTitle>
                                        <CardDescription className="text-xs">
                                            Pré-rempli depuis tes notes MyEFREI Grades. Modifie une moyenne pour simuler localement (n&apos;affecte pas le Pool Live P2).
                                        </CardDescription>
                                        {isUsingLocalSimulation && (
                                            <Badge variant="outline" className="w-fit mt-1.5 text-[10px] border-indigo-500/40 text-indigo-600 dark:text-indigo-400">
                                                Mode simulation personnel — n&apos;affecte pas le Pool Live P2
                                            </Badge>
                                        )}
                                    </CardHeader>
                                    <CardContent className="space-y-3">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs">Parcours d&apos;entrée</Label>
                                            <Select
                                                value={draft.entryTrack}
                                                onValueChange={(v) =>
                                                    updateDraft((prev) => ({...prev, entryTrack: v as MobilityEntryTrack}))
                                                }
                                            >
                                                <SelectTrigger className="cursor-pointer">
                                                    <SelectValue/>
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="P1">P1 Classique — (S1 + S2 + S3) / 3</SelectItem>
                                                    <SelectItem value="P1D">P1D Rentrée décalée — (S2 + S3) / 2</SelectItem>
                                                    <SelectItem value="P2_NEW">P2-New Admission parallèle — S3 seul</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <div className="grid grid-cols-3 gap-2">
                                            {draft.entryTrack === "P1" && (
                                                <div className="space-y-1">
                                                    <Label className="text-xs">Moy. S1</Label>
                                                    <Input
                                                        type="text"
                                                        inputMode="decimal"
                                                        placeholder={autoAverages.s1 !== null ? autoAverages.s1.toFixed(2) : "Ex: 13.5"}
                                                        value={avgInputs.s1}
                                                        onChange={(e) => handleAverageInputChange("s1", e.target.value)}
                                                        onBlur={() => handleAverageInputBlur("s1")}
                                                    />
                                                </div>
                                            )}

                                            {(draft.entryTrack === "P1" || draft.entryTrack === "P1D") && (
                                                <div className="space-y-1">
                                                    <Label className="text-xs">Moy. S2</Label>
                                                    <Input
                                                        type="text"
                                                        inputMode="decimal"
                                                        placeholder={autoAverages.s2 !== null ? autoAverages.s2.toFixed(2) : "Ex: 13.2"}
                                                        value={avgInputs.s2}
                                                        onChange={(e) => handleAverageInputChange("s2", e.target.value)}
                                                        onBlur={() => handleAverageInputBlur("s2")}
                                                    />
                                                </div>
                                            )}

                                            <div className="space-y-1">
                                                <Label className="text-xs">Moy. S3</Label>
                                                <Input
                                                    type="text"
                                                    inputMode="decimal"
                                                    placeholder={autoAverages.s3 !== null ? autoAverages.s3.toFixed(2) : "Simuler"}
                                                    value={avgInputs.s3}
                                                    onChange={(e) => handleAverageInputChange("s3", e.target.value)}
                                                    onBlur={() => handleAverageInputBlur("s3")}
                                                />
                                            </div>
                                        </div>

                                        {isUsingLocalSimulation && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 text-xs w-full cursor-pointer"
                                                onClick={() => {
                                                    setAvgInputs({s1: "", s2: "", s3: ""});
                                                    updateDraft((prev) => ({
                                                        ...prev,
                                                        customAverages: {s1: null, s2: null, s3: null},
                                                    }));
                                                }}
                                            >
                                                Réutiliser mes moyennes automatiques
                                            </Button>
                                        )}
                                    </CardContent>
                                </Card>

                                <Card>
                                    <CardHeader className="pb-3">
                                        <CardTitle className="text-base flex items-center gap-2">
                                            <ShieldAlert className="h-4 w-4 text-primary"/>
                                            Critères &amp; Éligibilité Visa
                                        </CardTitle>
                                        <CardDescription className="text-xs">
                                            Vérifie automatiquement les conditions éliminatoires des destinations.
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <Label htmlFor="passport-switch" className="text-xs">
                                                Passeport valide
                                            </Label>
                                            <Switch
                                                id="passport-switch"
                                                checked={draft.hasValidPassport}
                                                onCheckedChange={(checked) =>
                                                    updateDraft((prev) => ({...prev, hasValidPassport: checked}))
                                                }
                                            />
                                        </div>

                                        {draft.hasValidPassport && (
                                            <div className="space-y-1">
                                                <Label className="text-xs">Date d&apos;expiration du passeport</Label>
                                                <Input
                                                    type="date"
                                                    value={draft.passportExpiry ?? ""}
                                                    onChange={(e) =>
                                                        updateDraft((prev) => ({
                                                            ...prev,
                                                            passportExpiry: e.target.value || null,
                                                        }))
                                                    }
                                                />
                                            </div>
                                        )}

                                        <div className="space-y-1">
                                            <Label className="text-xs">Capacité / justificatif financier (€)</Label>
                                            <Input
                                                type="number"
                                                step="500"
                                                min="0"
                                                placeholder="Ex: 6000 ou 17000 (laisser vide = non vérifié)"
                                                value={draft.financialCapacityEur ?? ""}
                                                onChange={(e) =>
                                                    updateDraft((prev) => ({
                                                        ...prev,
                                                        financialCapacityEur:
                                                            e.target.value === "" ? null : Number(e.target.value),
                                                    }))
                                                }
                                            />
                                        </div>

                                        <div className="flex items-center justify-between">
                                            <Label htmlFor="medical-switch" className="text-xs">
                                                Visite médicale OK (Chine, Malaisie, Af. du Sud)
                                            </Label>
                                            <Switch
                                                id="medical-switch"
                                                checked={draft.medicalOk}
                                                onCheckedChange={(checked) =>
                                                    updateDraft((prev) => ({...prev, medicalOk: checked}))
                                                }
                                            />
                                        </div>

                                        <div className="grid grid-cols-2 gap-2">
                                            <div className="space-y-1">
                                                <Label className="text-xs">Test d&apos;anglais</Label>
                                                <Select
                                                    value={draft.englishTest}
                                                    onValueChange={(v) =>
                                                        updateDraft((prev) => ({
                                                            ...prev,
                                                            englishTest: v as MobilityProfile["englishTest"],
                                                        }))
                                                    }
                                                >
                                                    <SelectTrigger className="cursor-pointer">
                                                        <SelectValue/>
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="NONE">Aucun encore</SelectItem>
                                                        <SelectItem value="TOEIC">TOEIC</SelectItem>
                                                        <SelectItem value="IELTS">IELTS</SelectItem>
                                                        <SelectItem value="TOEFL">TOEFL</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-1">
                                                <Label className="text-xs">Score</Label>
                                                <Input
                                                    type="number"
                                                    step="0.5"
                                                    min="0"
                                                    disabled={draft.englishTest === "NONE"}
                                                    placeholder={draft.englishTest === "IELTS" ? "6.5" : "785"}
                                                    value={draft.englishScore ?? ""}
                                                    onChange={(e) =>
                                                        updateDraft((prev) => ({
                                                            ...prev,
                                                            englishScore: e.target.value === "" ? null : Number(e.target.value),
                                                        }))
                                                    }
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-1">
                                            <Label className="text-xs">Absences non excusées (ex-æquo)</Label>
                                            <Input
                                                type="number"
                                                min="0"
                                                value={draft.unexcusedAbsences}
                                                onChange={(e) =>
                                                    updateDraft((prev) => ({
                                                        ...prev,
                                                        unexcusedAbsences: Math.max(0, Number(e.target.value) || 0),
                                                    }))
                                                }
                                            />
                                        </div>
                                    </CardContent>
                                </Card>
                            </div>

                            {/* Right Column: Ordered Wish List */}
                            <div className="lg:col-span-8 space-y-4">
                                <Card>
                                    <CardHeader className="pb-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                            <div>
                                                <CardTitle className="text-base flex items-center gap-2">
                                                    <Sparkles className="h-4 w-4 text-primary"/>
                                                    Ma liste de vœux classée
                                                    <Badge variant={draft.wishes.length >= 8 ? "default" : "secondary"}>
                                                        {draft.wishes.length} / 8+ requis
                                                    </Badge>
                                                </CardTitle>
                                                <CardDescription className="text-xs mt-0.5">
                                                    Le jury applique la règle « au meilleur, son meilleur choix » sur au moins 8 destinations distinctes.
                                                </CardDescription>
                                            </div>
                                            {draft.wishes.length === 0 && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="text-xs cursor-pointer"
                                                    onClick={autoFillWishes}
                                                >
                                                    Pré-remplir 8 vœux
                                                </Button>
                                            )}
                                        </div>
                                    </CardHeader>
                                    <CardContent className="space-y-2.5">
                                        {draft.wishes.length === 0 ? (
                                            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                                                Aucun vœu sélectionné. Ajoute tes destinations préférées ci-dessous dans l&apos;ordre !
                                            </div>
                                        ) : (
                                            draft.wishes.map((slug, idx) => {
                                                const dest = destBySlug.get(slug);
                                                if (!dest) return null;
                                                const ev = liveEval.destinations[slug];
                                                const stats = liveStats[slug];
                                                const probStyle = ev
                                                    ? PROBABILITY_BADGE[ev.probability.level]
                                                    : PROBABILITY_BADGE.moyenne;
                                                const isPredicted = liveEval.predictedBestSlug === slug;

                                                return (
                                                    <div
                                                        key={slug}
                                                        className={`p-3 rounded-lg border transition-colors ${
                                                            ev?.eligibility.status === "ineligible"
                                                                ? "border-destructive/40 bg-destructive/5"
                                                                : isPredicted
                                                                    ? "border-primary/50 bg-primary/5"
                                                                    : "border-border bg-muted/20"
                                                        }`}
                                                    >
                                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                                                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary font-bold text-xs">
                                                                    #{idx + 1}
                                                                </span>
                                                                <div className="min-w-0">
                                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                                        <span className="font-semibold text-sm">
                                                                            {dest.flag} {dest.country} — {dest.city}
                                                                        </span>
                                                                        {dest.additionalCostEur > 0 && (
                                                                            <Badge variant="outline" className="text-[10px]">
                                                                                +{dest.additionalCostEur.toLocaleString("fr-FR")} €
                                                                            </Badge>
                                                                        )}
                                                                        {isPredicted && (
                                                                            <Badge className="text-[10px]">
                                                                                Affectation probable
                                                                            </Badge>
                                                                        )}
                                                                    </div>
                                                                    <div className="text-[11px] text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                                                                        <span>Moy. 2029 : <strong>{dest.refAverage2029.toFixed(2)}</strong></span>
                                                                        <span>Places : {dest.quotaMin}–{dest.quotaMax}</span>
                                                                        {stats && (
                                                                            <span>
                                                                                Live : {stats.firstChoiceCount} vœu{stats.firstChoiceCount > 1 ? "x" : ""} #1
                                                                                {stats.userQueueRank ? ` · Ton rang file : #${stats.userQueueRank}` : ""}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                                                {ev && (
                                                                    <Badge variant="secondary" className={`text-xs tabular-nums ${probStyle.className}`}>
                                                                        {probStyle.label}
                                                                        {ev.probability.level !== "ineligible" && ` (${ev.probability.percent}%)`}
                                                                    </Badge>
                                                                )}

                                                                <div className="flex items-center gap-1">
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-9 w-9 cursor-pointer"
                                                                        disabled={idx === 0}
                                                                        onClick={() => moveWish(idx, -1)}
                                                                        title="Monter"
                                                                    >
                                                                        <ArrowUp className="h-4 w-4"/>
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-9 w-9 cursor-pointer"
                                                                        disabled={idx === draft.wishes.length - 1}
                                                                        onClick={() => moveWish(idx, 1)}
                                                                        title="Descendre"
                                                                    >
                                                                        <ArrowDown className="h-4 w-4"/>
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-9 w-9 text-muted-foreground hover:text-destructive cursor-pointer"
                                                                        onClick={() => removeWish(slug)}
                                                                        title="Retirer"
                                                                    >
                                                                        <Trash2 className="h-4 w-4"/>
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {ev && ev.eligibility.reasons.length > 0 && (
                                                            <div className="mt-2 pt-2 border-t border-border/50 flex flex-wrap gap-2 text-[11px]">
                                                                {ev.eligibility.reasons.map((reason, rIdx) => (
                                                                    <span
                                                                        key={rIdx}
                                                                        className={`flex items-center gap-1 ${
                                                                            ev.eligibility.status === "ineligible"
                                                                                ? "text-destructive"
                                                                                : "text-amber-600 dark:text-amber-400"
                                                                        }`}
                                                                    >
                                                                        {ev.eligibility.status === "ineligible" ? (
                                                                            <XCircle className="h-3 w-3 shrink-0"/>
                                                                        ) : (
                                                                            <AlertTriangle className="h-3 w-3 shrink-0"/>
                                                                        )}
                                                                        {reason}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })
                                        )}

                                        {/* Add remaining destinations */}
                                        {remainingDestinations.length > 0 && (
                                            <div className="pt-3 border-t border-border/60 space-y-2">
                                                <p className="text-xs font-medium text-muted-foreground">
                                                    Ajouter une destination à ta liste :
                                                </p>
                                                <div className="flex flex-wrap gap-2">
                                                    {remainingDestinations.map((dest) => {
                                                        const ev = liveEval.destinations[dest.slug];
                                                        return (
                                                            <Button
                                                                key={dest.slug}
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                className="h-8 text-xs gap-1.5 cursor-pointer"
                                                                onClick={() => addWish(dest.slug)}
                                                            >
                                                                <Plus className="h-3.5 w-3.5"/>
                                                                {dest.flag} {dest.city}
                                                                {ev && ev.eligibility.status === "ineligible" && (
                                                                    <XCircle className="h-3 w-3 text-destructive"/>
                                                                )}
                                                            </Button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    </CardContent>
                                </Card>

                                <div className="rounded-lg bg-muted/40 border border-border/60 p-3 text-xs text-muted-foreground flex items-start gap-2">
                                    <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary"/>
                                    <span>
                                        <strong>Note Promo 2026-2027 :</strong> Suite à la fermeture de Toronto (~40 places en 2029), la concurrence se reporte en partie sur <strong>Montréal, Budapest, Cracovie et Manipal</strong>. Les probabilités intègrent déjà cet effet de report.
                                    </span>
                                </div>
                            </div>
                        </div>
                    </TabsContent>

                    {/* TAB 2: DESTINATIONS CATALOG */}
                    <TabsContent value="destinations" className="space-y-4">
                        {/* Search, Probability filter & Sort bar */}
                        <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center">
                            <div className="relative flex-1">
                                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <Input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Rechercher un pays, une ville ou une université..."
                                    className="pl-9 pr-8 h-9 text-sm"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery("")}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                        aria-label="Effacer la recherche"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </div>

                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                                <Select
                                    value={probabilityFilter}
                                    onValueChange={(v) =>
                                        setProbabilityFilter(v as "all" | "elevee" | "accessible" | "eligible")
                                    }
                                >
                                    <SelectTrigger className="w-full sm:w-44 h-9 text-xs cursor-pointer">
                                        <SelectValue placeholder="Chances d'accès" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all" className="cursor-pointer">Toutes les chances</SelectItem>
                                        <SelectItem value="elevee" className="cursor-pointer">Chances élevées</SelectItem>
                                        <SelectItem value="accessible" className="cursor-pointer">Élevées ou moyennes</SelectItem>
                                        <SelectItem value="eligible" className="cursor-pointer">Éligibles uniquement</SelectItem>
                                    </SelectContent>
                                </Select>

                                <Select
                                    value={sortBy}
                                    onValueChange={(v) =>
                                        setSortBy(v as "default" | "probability" | "capacity" | "name")
                                    }
                                >
                                    <SelectTrigger className="w-full sm:w-44 h-9 text-xs cursor-pointer">
                                        <SelectValue placeholder="Trier par" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="default" className="cursor-pointer">Ordre par défaut</SelectItem>
                                        <SelectItem value="probability" className="cursor-pointer">Meilleures chances</SelectItem>
                                        <SelectItem value="capacity" className="cursor-pointer">Plus de places</SelectItem>
                                        <SelectItem value="name" className="cursor-pointer">Pays (A → Z)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                {REGIONS.map((region) => (
                                    <Button
                                        key={region}
                                        type="button"
                                        size="sm"
                                        variant={regionFilter === region ? "default" : "outline"}
                                        className="h-8 text-xs cursor-pointer"
                                        onClick={() => setRegionFilter(region)}
                                    >
                                        {region}
                                    </Button>
                                ))}
                            </div>
                            <Badge variant="secondary" className="text-xs">
                                {filteredDestinations.length} / {destinations.length} destinations
                            </Badge>
                        </div>

                        {filteredDestinations.length === 0 ? (
                            <Card className="border-dashed">
                                <CardContent className="p-8 text-center space-y-2">
                                    <Globe className="h-8 w-8 mx-auto text-muted-foreground opacity-50" />
                                    <p className="text-sm font-medium">Aucune destination ne correspond à ces filtres</p>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                            setRegionFilter("Toutes");
                                            setSearchQuery("");
                                            setProbabilityFilter("all");
                                            setSortBy("default");
                                        }}
                                        className="cursor-pointer"
                                    >
                                        Réinitialiser les filtres
                                    </Button>
                                </CardContent>
                            </Card>
                        ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {filteredDestinations.map((dest) => {
                                const ev = liveEval.destinations[dest.slug];
                                const stats = liveStats[dest.slug];
                                const sel = SELECTIVITY_BADGE[dest.selectivity];
                                const prob = ev ? PROBABILITY_BADGE[ev.probability.level] : PROBABILITY_BADGE.moyenne;
                                const wishIdx = draft.wishes.indexOf(dest.slug);

                                return (
                                    <Card key={dest.slug} className={!dest.isOpen ? "opacity-60" : ""}>
                                        <CardHeader className="pb-2">
                                            <div className="flex items-start justify-between gap-2">
                                                <div>
                                                    <CardTitle className="text-base flex items-center gap-2">
                                                        <span>{dest.flag}</span>
                                                        <span>{dest.country} — {dest.city}</span>
                                                    </CardTitle>
                                                    <CardDescription className="text-xs mt-0.5">
                                                        {dest.universityName} · {dest.region}
                                                    </CardDescription>
                                                </div>
                                                <Badge variant="outline" className={`text-[11px] shrink-0 ${sel.className}`}>
                                                    Sélectivité {sel.label}
                                                </Badge>
                                            </div>
                                        </CardHeader>
                                        <CardContent className="space-y-3 text-xs">
                                            <div className="grid grid-cols-3 gap-2 text-center">
                                                <div className="p-2 rounded-lg bg-muted/50">
                                                    <div className="text-[10px] text-muted-foreground">Moy. ref 2029</div>
                                                    <div className="font-bold text-sm tabular-nums">{dest.refAverage2029.toFixed(2)}</div>
                                                </div>
                                                <div className="p-2 rounded-lg bg-muted/50">
                                                    <div className="text-[10px] text-muted-foreground">Places (est.)</div>
                                                    <div className="font-bold text-sm tabular-nums">{dest.quotaMin}–{dest.quotaMax}</div>
                                                </div>
                                                <div className="p-2 rounded-lg bg-muted/50">
                                                    <div className="text-[10px] text-muted-foreground">Surcoût</div>
                                                    <div className="font-bold text-sm tabular-nums">
                                                        {dest.additionalCostEur > 0 ? `+${dest.additionalCostEur.toLocaleString("fr-FR")} €` : "0 €"}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="space-y-1 text-muted-foreground">
                                                <div className="flex justify-between gap-2">
                                                    <span>Passeport min. :</span>
                                                    <strong className="text-foreground">
                                                        {formatDateFr(dest.minPassportExpiry)} {dest.isEU ? "(UE)" : ""}
                                                    </strong>
                                                </div>
                                                <div className="flex justify-between gap-2">
                                                    <span>Justificatif financier :</span>
                                                    <strong className="text-foreground text-right">{dest.financialProofNote}</strong>
                                                </div>
                                                <div className="flex justify-between gap-2">
                                                    <span>Visite médicale :</span>
                                                    <strong className={dest.medicalExamRequired ? "text-amber-600 dark:text-amber-400" : "text-foreground"}>
                                                        {dest.medicalExamRequired ? "Oui (éliminatoire)" : "Non"}
                                                    </strong>
                                                </div>
                                                {dest.englishRequirement && (
                                                    <div className="flex justify-between gap-2">
                                                        <span>Anglais :</span>
                                                        <strong className="text-foreground text-right">{dest.englishRequirement}</strong>
                                                    </div>
                                                )}
                                            </div>

                                            <p className="text-[11px] text-muted-foreground bg-muted/40 rounded-md px-2.5 py-1.5">
                                                {dest.refNotes}
                                            </p>

                                            {dest.rankBands2029 && (
                                                <div className="space-y-1">
                                                    <div className="text-[10px] text-muted-foreground flex justify-between">
                                                        <span>Répartition par rang (Promo 2029)</span>
                                                        {dest.placed2029 !== undefined && (
                                                            <span>
                                                                {dest.placed2029} placés {dest.quotaReached2029 ? "· Quota atteint" : dest.remaining2029 ? `· ${dest.remaining2029} restantes` : ""}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="grid grid-cols-4 gap-1 text-center text-[10px] tabular-nums">
                                                        <div className="rounded bg-muted/60 py-1">
                                                            <div className="text-muted-foreground">1–100</div>
                                                            <div className="font-bold">{dest.rankBands2029.r1_100}</div>
                                                        </div>
                                                        <div className="rounded bg-muted/60 py-1">
                                                            <div className="text-muted-foreground">101–200</div>
                                                            <div className="font-bold">{dest.rankBands2029.r101_200}</div>
                                                        </div>
                                                        <div className="rounded bg-muted/60 py-1">
                                                            <div className="text-muted-foreground">201–300</div>
                                                            <div className="font-bold">{dest.rankBands2029.r201_300}</div>
                                                        </div>
                                                        <div className="rounded bg-muted/60 py-1">
                                                            <div className="text-muted-foreground">301+</div>
                                                            <div className="font-bold">{dest.rankBands2029.r301_plus}</div>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="flex items-center justify-between pt-1 border-t border-border/60 gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {ev && (
                                                        <Badge variant="secondary" className={`text-[11px] ${prob.className}`}>
                                                            Chances : {prob.label}
                                                            {ev.probability.level !== "ineligible" && ` (${ev.probability.percent}%)`}
                                                        </Badge>
                                                    )}
                                                    {stats && (
                                                        <span className="text-[11px] text-muted-foreground">
                                                            {stats.firstChoiceCount} vœu{stats.firstChoiceCount > 1 ? "x" : ""} #1
                                                        </span>
                                                    )}
                                                </div>

                                                {wishIdx !== -1 ? (
                                                    <Badge variant="outline" className="text-xs">
                                                        Vœu #{wishIdx + 1}
                                                    </Badge>
                                                ) : (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={!dest.isOpen}
                                                        className="h-7 text-xs gap-1 cursor-pointer"
                                                        onClick={() => addWish(dest.slug)}
                                                    >
                                                        <Plus className="h-3.5 w-3.5"/>
                                                        Ajouter
                                                    </Button>
                                                )}
                                            </div>
                                        </CardContent>
                                    </Card>
                                );
                            })}
                        </div>
                        )}
                    </TabsContent>

                    {/* TAB 3: LIVE DEMAND & STATS */}
                    <TabsContent value="demand" className="space-y-4">
                        <MobilityDemandChart destinations={destinations} liveStats={liveStats}/>

                        {majors.length > 0 && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <Card>
                                    <CardHeader className="pb-2">
                                        <CardTitle className="text-base flex items-center gap-2">
                                            <Briefcase className="h-4 w-4 text-emerald-500"/>
                                            Majeures Apprentissage (I1)
                                        </CardTitle>
                                        <CardDescription className="text-xs">
                                            Répartition anonyme ({totalFisaMajorVotes} réponse{totalFisaMajorVotes > 1 ? "s" : ""})
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-2.5">
                                        {fisaMajors.map((m) => {
                                            const count = majorCountBySlug.get(m.slug) ?? 0;
                                            const pct = totalFisaMajorVotes > 0 ? Math.round((count / totalFisaMajorVotes) * 100) : 0;
                                            return (
                                                <div key={m.slug} className="space-y-1 text-xs">
                                                    <div className="flex justify-between">
                                                        <span className="font-medium">{m.name}</span>
                                                        <span className="text-muted-foreground tabular-nums">
                                                            {count} ({pct}%)
                                                        </span>
                                                    </div>
                                                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                                                        <div className="h-full bg-emerald-500" style={{width: `${pct}%`}}/>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </CardContent>
                                </Card>

                                <Card>
                                    <CardHeader className="pb-2">
                                        <CardTitle className="text-base flex items-center gap-2">
                                            <GraduationCap className="h-4 w-4 text-primary"/>
                                            Majeures Parcours Classique (I2)
                                        </CardTitle>
                                        <CardDescription className="text-xs">
                                            Répartition anonyme ({totalClassiqueMajorVotes} réponse{totalClassiqueMajorVotes > 1 ? "s" : ""})
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-2.5">
                                        {classiqueMajors.length === 0 ? (
                                            <p className="text-xs text-muted-foreground italic">
                                                Aucune majeure classique configurée pour le moment.
                                            </p>
                                        ) : (
                                            classiqueMajors.map((m) => {
                                                const count = majorCountBySlug.get(m.slug) ?? 0;
                                                const pct = totalClassiqueMajorVotes > 0 ? Math.round((count / totalClassiqueMajorVotes) * 100) : 0;
                                                return (
                                                    <div key={m.slug} className="space-y-1 text-xs">
                                                        <div className="flex justify-between">
                                                            <span className="font-medium">
                                                                {m.isEnglish ? "🇬🇧 " : ""}{m.name}
                                                            </span>
                                                            <span className="text-muted-foreground tabular-nums">
                                                                {count} ({pct}%)
                                                            </span>
                                                        </div>
                                                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                                                            <div className="h-full bg-primary" style={{width: `${pct}%`}}/>
                                                        </div>
                                                    </div>
                                                );
                                            })
                                        )}
                                    </CardContent>
                                </Card>
                            </div>
                        )}

                        {minorBreakdown.length > 0 && (
                            <Card>
                                <CardHeader className="pb-2">
                                    <CardTitle className="text-base">Mineures FISE (Électif 56h)</CardTitle>
                                    <CardDescription className="text-xs">
                                        Répartition anonyme ({totalMinorVotes} réponse{totalMinorVotes > 1 ? "s" : ""})
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {minorBreakdown.map((m) => {
                                        const pct = totalMinorVotes > 0 ? Math.round((m.count / totalMinorVotes) * 100) : 0;
                                        return (
                                            <div key={m.slug} className="space-y-1 text-xs">
                                                <div className="flex justify-between gap-2">
                                                    <span className="font-medium truncate">{m.name}</span>
                                                    <span className="text-muted-foreground tabular-nums shrink-0">
                                                        {m.count} ({pct}%)
                                                    </span>
                                                </div>
                                                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                                                    <div className="h-full bg-indigo-500" style={{width: `${pct}%`}}/>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </CardContent>
                            </Card>
                        )}

                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-base">Tableau récapitulatif anonyme</CardTitle>
                                <CardDescription className="text-xs">
                                    Comparaison des références Promo 2029 et de la demande actuelle sur la plateforme ({orientationBreakdown.p2PoolCount} étudiants P2 classés)
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead>
                                        <tr className="border-b text-muted-foreground text-left">
                                            <th className="py-2 pr-3">Destination</th>
                                            <th className="py-2 px-2 text-right">Places</th>
                                            <th className="py-2 px-2 text-right">Moy. 2029</th>
                                            <th className="py-2 px-2 text-right">Vœux #1</th>
                                            <th className="py-2 px-2 text-right">Top 3</th>
                                            <th className="py-2 px-2 text-right">Total vœux</th>
                                            <th className="py-2 pl-2 text-right">Moy. candidats</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/50 tabular-nums">
                                        {destinations.map((dest) => {
                                            const stats = liveStats[dest.slug];
                                            return (
                                                <tr key={dest.slug} className="hover:bg-muted/30">
                                                    <td className="py-2 pr-3 font-medium whitespace-nowrap">
                                                        {dest.flag} {dest.country} ({dest.city})
                                                    </td>
                                                    <td className="py-2 px-2 text-right">{dest.quotaMin}–{dest.quotaMax}</td>
                                                    <td className="py-2 px-2 text-right font-semibold">{dest.refAverage2029.toFixed(2)}</td>
                                                    <td className="py-2 px-2 text-right font-bold text-indigo-500">
                                                        {stats?.firstChoiceCount ?? 0}
                                                    </td>
                                                    <td className="py-2 px-2 text-right">{stats?.top3Count ?? 0}</td>
                                                    <td className="py-2 px-2 text-right">{stats?.totalWishCount ?? 0}</td>
                                                    <td className="py-2 pl-2 text-right">
                                                        {stats?.avgApplicantScore !== null && stats?.avgApplicantScore !== undefined
                                                            ? stats.avgApplicantScore.toFixed(2)
                                                            : "–"}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}
