"use client";

import React, {useEffect, useState} from "react";
import {
    MobilityDestination,
    MobilityMajor,
    MobilityMajorTrack,
    MobilityRegion,
    MobilitySelectivity,
} from "@lib/mobility/types";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Switch} from "@/components/ui/switch";
import {Tabs, TabsContent, TabsList, TabsTrigger} from "@/components/ui/tabs";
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
import {Globe, GraduationCap, Loader2, Pencil, Plus, RotateCcw, Trash2} from "lucide-react";
import {toast} from "@components/ui/ToastProvider";

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const EMPTY_DESTINATION: MobilityDestination = {
    slug: "",
    country: "",
    city: "",
    universityName: "",
    region: "Europe",
    flag: "🌍",
    isEU: false,
    isOpen: true,
    quotaMin: 20,
    quotaMax: 40,
    additionalCostEur: 0,
    minPassportExpiry: "2028-06-20",
    financialProofEur: 0,
    financialProofNote: "Non spécifiée",
    medicalExamRequired: false,
    englishRequirement: "Niveau B2 recommandé",
    selectivity: "moyenne",
    refAverage2029: 12.0,
    refRankMin: 100,
    refRankMax: 250,
    refNotes: "",
};

const EMPTY_MAJOR: MobilityMajor = {
    slug: "",
    name: "",
    shortName: "",
    track: "CLASSIQUE",
    startLevel: "I2",
    isEnglish: false,
    description: "",
    isOpen: true,
};

export default function AdminMobilityPage() {
    const [destinations, setDestinations] = useState<MobilityDestination[]>([]);
    const [majors, setMajors] = useState<MobilityMajor[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [editingDest, setEditingDest] = useState<MobilityDestination | null>(null);
    const [isNewDest, setIsNewDest] = useState(false);

    const [editingMajor, setEditingMajor] = useState<MobilityMajor | null>(null);
    const [isNewMajor, setIsNewMajor] = useState(false);

    const [confirmAction, setConfirmAction] = useState<{
        title: string;
        description: string;
        destructive?: boolean;
        onConfirm: () => Promise<void>;
    } | null>(null);

    useEffect(() => {
        let active = true;
        fetch("/api/admin/mobility")
            .then(async (res) => {
                const json = await res.json();
                if (!res.ok) throw new Error(json.error || "Erreur de chargement");
                return json as { destinations: MobilityDestination[]; majors: MobilityMajor[] };
            })
            .then((data) => {
                if (!active) return;
                setDestinations(data.destinations ?? []);
                setMajors(data.majors ?? []);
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

    const handleSaveDestination = async () => {
        if (!editingDest) return;
        const trimmedSlug = editingDest.slug.trim();
        if (!SLUG_REGEX.test(trimmedSlug)) {
            const msg = "Le slug doit être en minuscules avec tirets uniquement (ex: canada-montreal).";
            setError(msg);
            toast.error(msg);
            return;
        }
        if (editingDest.quotaMin < 0 || editingDest.quotaMax < 0 || editingDest.quotaMin > editingDest.quotaMax) {
            const msg = "Le quota minimum doit être inférieur ou égal au quota maximum.";
            setError(msg);
            toast.error(msg);
            return;
        }
        if (
            editingDest.refRankMin > 0 &&
            editingDest.refRankMax > 0 &&
            editingDest.refRankMin > editingDest.refRankMax
        ) {
            const msg = "Le rang min. de référence doit être inférieur ou égal au rang max.";
            setError(msg);
            toast.error(msg);
            return;
        }

        setSaving(true);
        setError(null);
        try {
            const res = await fetch("/api/admin/mobility", {
                method: "PUT",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({...editingDest, slug: trimmedSlug}),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Erreur de sauvegarde");
            setDestinations(json.destinations);
            setEditingDest(null);
            toast.success("Destination enregistrée !");
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Erreur";
            setError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const requestDeleteDestination = (slug: string) => {
        setConfirmAction({
            title: "Supprimer cette destination ?",
            description: `La destination "${slug}" sera définitivement supprimée.`,
            destructive: true,
            onConfirm: async () => {
                setError(null);
                try {
                    const res = await fetch(`/api/admin/mobility?slug=${encodeURIComponent(slug)}`, {
                        method: "DELETE",
                    });
                    const json = await res.json();
                    if (!res.ok) throw new Error(json.error || "Erreur de suppression");
                    setDestinations(json.destinations);
                    toast.success(`Destination "${slug}" supprimée.`);
                } catch (err) {
                    const msg = err instanceof Error ? err.message : "Erreur";
                    setError(msg);
                    toast.error(msg);
                }
            },
        });
    };

    const requestResetDefaultDestinations = () => {
        setConfirmAction({
            title: "Réinitialiser les destinations par défaut ?",
            description: "Les 10 destinations par défaut (2026-2027) seront restaurées.",
            destructive: false,
            onConfirm: async () => {
                setSaving(true);
                setError(null);
                try {
                    const res = await fetch("/api/admin/mobility", {
                        method: "PUT",
                        headers: {"Content-Type": "application/json"},
                        body: JSON.stringify({action: "reset"}),
                    });
                    const json = await res.json();
                    if (!res.ok) throw new Error(json.error || "Erreur de réinitialisation");
                    setDestinations(json.destinations);
                    toast.success("Destinations par défaut restaurées.");
                } catch (err) {
                    const msg = err instanceof Error ? err.message : "Erreur";
                    setError(msg);
                    toast.error(msg);
                } finally {
                    setSaving(false);
                }
            },
        });
    };

    const handleSaveMajor = async () => {
        if (!editingMajor) return;
        const trimmedSlug = editingMajor.slug.trim();
        if (!SLUG_REGEX.test(trimmedSlug)) {
            const msg = "Le slug doit être en minuscules avec tirets uniquement (ex: fise-data-ia).";
            setError(msg);
            toast.error(msg);
            return;
        }
        setSaving(true);
        setError(null);
        try {
            const res = await fetch("/api/admin/mobility", {
                method: "PUT",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({resource: "major", ...editingMajor, slug: trimmedSlug}),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Erreur de sauvegarde");
            setMajors(json.majors);
            setEditingMajor(null);
            toast.success("Majeure enregistrée !");
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Erreur";
            setError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const requestDeleteMajor = (slug: string) => {
        setConfirmAction({
            title: "Supprimer cette majeure ?",
            description: `La majeure "${slug}" sera définitivement supprimée.`,
            destructive: true,
            onConfirm: async () => {
                setError(null);
                try {
                    const res = await fetch(
                        `/api/admin/mobility?resource=major&slug=${encodeURIComponent(slug)}`,
                        {method: "DELETE"}
                    );
                    const json = await res.json();
                    if (!res.ok) throw new Error(json.error || "Erreur de suppression");
                    setMajors(json.majors);
                    toast.success(`Majeure "${slug}" supprimée.`);
                } catch (err) {
                    const msg = err instanceof Error ? err.message : "Erreur";
                    setError(msg);
                    toast.error(msg);
                }
            },
        });
    };

    const requestResetDefaultMajors = () => {
        setConfirmAction({
            title: "Réinitialiser les majeures par défaut ?",
            description: "Les 16 majeures par défaut (3 FISA I1 + 13 FISE I2) seront restaurées.",
            destructive: false,
            onConfirm: async () => {
                setSaving(true);
                setError(null);
                try {
                    const res = await fetch("/api/admin/mobility", {
                        method: "PUT",
                        headers: {"Content-Type": "application/json"},
                        body: JSON.stringify({resource: "major", action: "reset"}),
                    });
                    const json = await res.json();
                    if (!res.ok) throw new Error(json.error || "Erreur de réinitialisation");
                    setMajors(json.majors);
                    toast.success("Majeures par défaut restaurées.");
                } catch (err) {
                    const msg = err instanceof Error ? err.message : "Erreur";
                    setError(msg);
                    toast.error(msg);
                } finally {
                    setSaving(false);
                }
            },
        });
    };

    return (
        <div className="min-h-screen bg-background py-6 md:py-8">
            <div className="max-w-7xl mx-auto px-4 space-y-6">
                <div>
                    <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3">
                        <Globe className="h-7 w-7 text-primary"/>
                        Admin — Mobilité &amp; Majeures ING1/I2
                    </h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        Gère les destinations S5 (quotas, coûts, contraintes) ainsi que les majeures Apprentissage (I1) et Classique (I2).
                    </p>
                </div>

                {error && (
                    <div className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
                        {error}
                    </div>
                )}

                <Tabs defaultValue="destinations" className="space-y-4">
                    <TabsList className="grid w-full max-w-md grid-cols-2">
                        <TabsTrigger value="destinations" className="cursor-pointer">
                            Destinations S5 ({destinations.length})
                        </TabsTrigger>
                        <TabsTrigger value="majors" className="cursor-pointer">
                            Majeures I1/I2 ({majors.length})
                        </TabsTrigger>
                    </TabsList>

                    {/* DESTINATIONS TAB */}
                    <TabsContent value="destinations" className="space-y-4">
                        <div className="flex flex-wrap justify-end gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={requestResetDefaultDestinations}
                                disabled={saving}
                                className="gap-1.5 cursor-pointer"
                            >
                                <RotateCcw className="h-4 w-4"/>
                                Réinitialiser 2026-2027
                            </Button>
                            <Button
                                size="sm"
                                onClick={() => {
                                    setIsNewDest(true);
                                    setEditingDest({...EMPTY_DESTINATION});
                                }}
                                className="gap-1.5 cursor-pointer"
                            >
                                <Plus className="h-4 w-4"/>
                                Nouvelle destination
                            </Button>
                        </div>

                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-base">
                                    {destinations.length} destination{destinations.length > 1 ? "s" : ""} configurée{destinations.length > 1 ? "s" : ""}
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    Total places estimées : {destinations.filter((d) => d.isOpen).reduce((acc, d) => acc + d.quotaMin, 0)}–
                                    {destinations.filter((d) => d.isOpen).reduce((acc, d) => acc + d.quotaMax, 0)} places ouvertes
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="overflow-x-auto">
                                {loading ? (
                                    <div className="py-12 flex justify-center">
                                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground"/>
                                    </div>
                                ) : (
                                    <table className="w-full text-xs">
                                        <thead>
                                            <tr className="border-b text-left text-muted-foreground">
                                                <th className="py-2 pr-3">Destination</th>
                                                <th className="py-2 px-2">Statut</th>
                                                <th className="py-2 px-2 text-right">Places</th>
                                                <th className="py-2 px-2 text-right">Moy. ref</th>
                                                <th className="py-2 px-2 text-right">Surcoût</th>
                                                <th className="py-2 px-2 text-right">Preuve visa</th>
                                                <th className="py-2 px-2">Passeport min.</th>
                                                <th className="py-2 pl-2 text-right">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/50 tabular-nums">
                                            {destinations.map((dest) => (
                                                <tr key={dest.slug} className="hover:bg-muted/30">
                                                    <td className="py-2.5 pr-3">
                                                        <div className="font-semibold">
                                                            {dest.flag} {dest.country} — {dest.city}
                                                        </div>
                                                        <div className="text-[11px] text-muted-foreground">
                                                            {dest.universityName} ({dest.slug})
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-2">
                                                        <Badge variant={dest.isOpen ? "default" : "secondary"} className="text-[10px]">
                                                            {dest.isOpen ? "Ouverte" : "Fermée"}
                                                        </Badge>
                                                    </td>
                                                    <td className="py-2.5 px-2 text-right font-medium">
                                                        {dest.quotaMin}–{dest.quotaMax}
                                                    </td>
                                                    <td className="py-2.5 px-2 text-right font-semibold">
                                                        {dest.refAverage2029.toFixed(2)}
                                                    </td>
                                                    <td className="py-2.5 px-2 text-right">
                                                        {dest.additionalCostEur > 0 ? `+${dest.additionalCostEur} €` : "0 €"}
                                                    </td>
                                                    <td className="py-2.5 px-2 text-right">
                                                        {dest.financialProofEur > 0 ? `${dest.financialProofEur.toLocaleString("fr-FR")} €` : "–"}
                                                    </td>
                                                    <td className="py-2.5 px-2">
                                                        {dest.minPassportExpiry || "–"}
                                                    </td>
                                                    <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-7 w-7 cursor-pointer"
                                                            onClick={() => {
                                                                setIsNewDest(false);
                                                                setEditingDest({...dest});
                                                            }}
                                                        >
                                                            <Pencil className="h-3.5 w-3.5"/>
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-7 w-7 text-muted-foreground hover:text-destructive cursor-pointer"
                                                            onClick={() => requestDeleteDestination(dest.slug)}
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5"/>
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </CardContent>
                        </Card>
                    </TabsContent>

                    {/* MAJORS TAB */}
                    <TabsContent value="majors" className="space-y-4">
                        <div className="flex flex-wrap justify-end gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={requestResetDefaultMajors}
                                disabled={saving}
                                className="gap-1.5 cursor-pointer"
                            >
                                <RotateCcw className="h-4 w-4"/>
                                Réinitialiser (3 FISA + 13 FISE)
                            </Button>
                            <Button
                                size="sm"
                                onClick={() => {
                                    setIsNewMajor(true);
                                    setEditingMajor({...EMPTY_MAJOR});
                                }}
                                className="gap-1.5 cursor-pointer"
                            >
                                <Plus className="h-4 w-4"/>
                                Ajouter une majeure
                            </Button>
                        </div>

                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-base flex items-center gap-2">
                                    <GraduationCap className="h-4 w-4 text-primary"/>
                                    Majeures Apprentissage (I1) &amp; Classique (I2)
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    Ajoute ici les majeures du parcours Classique (I2) dès que tu as la liste — elles apparaîtront immédiatement sur /mobility.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="overflow-x-auto">
                                {loading ? (
                                    <div className="py-12 flex justify-center">
                                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground"/>
                                    </div>
                                ) : (
                                    <table className="w-full text-xs">
                                        <thead>
                                            <tr className="border-b text-left text-muted-foreground">
                                                <th className="py-2 pr-3">Majeure</th>
                                                <th className="py-2 px-2">Parcours</th>
                                                <th className="py-2 px-2">Niveau</th>
                                                <th className="py-2 px-2">Statut</th>
                                                <th className="py-2 pl-2 text-right">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/50">
                                            {majors.map((major) => (
                                                <tr key={major.slug} className="hover:bg-muted/30">
                                                    <td className="py-2.5 pr-3">
                                                        <div className="font-semibold">
                                                            {major.isEnglish ? "🇬🇧 " : ""}{major.name}
                                                        </div>
                                                        <div className="text-[11px] text-muted-foreground">
                                                            {major.slug}{major.description ? ` — ${major.description}` : ""}
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-2">
                                                        <Badge
                                                            variant="outline"
                                                            className={
                                                                major.track === "APPRENTISSAGE"
                                                                    ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                                                                    : "border-primary/40 text-primary"
                                                            }
                                                        >
                                                            {major.track === "APPRENTISSAGE" ? "Apprentissage" : "Classique"}
                                                        </Badge>
                                                    </td>
                                                    <td className="py-2.5 px-2">{major.startLevel}</td>
                                                    <td className="py-2.5 px-2">
                                                        <Badge variant={major.isOpen ? "default" : "secondary"} className="text-[10px]">
                                                            {major.isOpen ? "Ouverte" : "Fermée"}
                                                        </Badge>
                                                    </td>
                                                    <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-7 w-7 cursor-pointer"
                                                            onClick={() => {
                                                                setIsNewMajor(false);
                                                                setEditingMajor({...major});
                                                            }}
                                                        >
                                                            <Pencil className="h-3.5 w-3.5"/>
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-7 w-7 text-muted-foreground hover:text-destructive cursor-pointer"
                                                            onClick={() => requestDeleteMajor(major.slug)}
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5"/>
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </CardContent>
                        </Card>
                    </TabsContent>
                </Tabs>

                {/* Edit / Create Destination Dialog */}
                <Dialog open={editingDest !== null} onOpenChange={(open) => !open && setEditingDest(null)}>
                    <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle>
                                {isNewDest ? "Ajouter une destination" : `Modifier ${editingDest?.country} (${editingDest?.city})`}
                            </DialogTitle>
                            <DialogDescription>
                                Les changements sont immédiatement pris en compte par le simulateur étudiant.
                            </DialogDescription>
                        </DialogHeader>

                        {editingDest && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 text-xs">
                                <div className="space-y-1">
                                    <Label className="text-xs">Slug (identifiant unique)</Label>
                                    <Input
                                        value={editingDest.slug}
                                        disabled={!isNewDest}
                                        placeholder="ex: canada-montreal"
                                        onChange={(e) => setEditingDest({...editingDest, slug: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Drapeau (emoji)</Label>
                                    <Input
                                        value={editingDest.flag}
                                        onChange={(e) => setEditingDest({...editingDest, flag: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Pays</Label>
                                    <Input
                                        value={editingDest.country}
                                        onChange={(e) => setEditingDest({...editingDest, country: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Ville</Label>
                                    <Input
                                        value={editingDest.city}
                                        onChange={(e) => setEditingDest({...editingDest, city: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <Label className="text-xs">Université partenaire</Label>
                                    <Input
                                        value={editingDest.universityName}
                                        onChange={(e) => setEditingDest({...editingDest, universityName: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Zone géographique</Label>
                                    <Select
                                        value={editingDest.region}
                                        onValueChange={(v) => setEditingDest({...editingDest, region: v as MobilityRegion})}
                                    >
                                        <SelectTrigger><SelectValue/></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Amérique du Nord">Amérique du Nord</SelectItem>
                                            <SelectItem value="Europe">Europe</SelectItem>
                                            <SelectItem value="Asie">Asie</SelectItem>
                                            <SelectItem value="Afrique">Afrique</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Sélectivité</Label>
                                    <Select
                                        value={editingDest.selectivity}
                                        onValueChange={(v) => setEditingDest({...editingDest, selectivity: v as MobilitySelectivity})}
                                    >
                                        <SelectTrigger><SelectValue/></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="tres_haute">Très haute</SelectItem>
                                            <SelectItem value="haute">Haute</SelectItem>
                                            <SelectItem value="moyenne">Moyenne</SelectItem>
                                            <SelectItem value="accessible">Accessible</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Quota Min (places)</Label>
                                    <Input
                                        type="number"
                                        value={editingDest.quotaMin}
                                        onChange={(e) => setEditingDest({...editingDest, quotaMin: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Quota Max (places)</Label>
                                    <Input
                                        type="number"
                                        value={editingDest.quotaMax}
                                        onChange={(e) => setEditingDest({...editingDest, quotaMax: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Moyenne référence (ex. 2029)</Label>
                                    <Input
                                        type="number"
                                        step="0.01"
                                        value={editingDest.refAverage2029}
                                        onChange={(e) => setEditingDest({...editingDest, refAverage2029: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Surcoût additionnel (€)</Label>
                                    <Input
                                        type="number"
                                        value={editingDest.additionalCostEur}
                                        onChange={(e) => setEditingDest({...editingDest, additionalCostEur: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Rang min. référence (ex. 2029)</Label>
                                    <Input
                                        type="number"
                                        min="1"
                                        value={editingDest.refRankMin}
                                        onChange={(e) => setEditingDest({...editingDest, refRankMin: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Rang max. référence (ex. 2029)</Label>
                                    <Input
                                        type="number"
                                        min="1"
                                        value={editingDest.refRankMax}
                                        onChange={(e) => setEditingDest({...editingDest, refRankMax: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Preuve financière visa (€)</Label>
                                    <Input
                                        type="number"
                                        value={editingDest.financialProofEur}
                                        onChange={(e) => setEditingDest({...editingDest, financialProofEur: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Validité passeport min.</Label>
                                    <Input
                                        type="date"
                                        value={editingDest.minPassportExpiry}
                                        onChange={(e) => setEditingDest({...editingDest, minPassportExpiry: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <Label className="text-xs">Détail preuve financière</Label>
                                    <Input
                                        value={editingDest.financialProofNote}
                                        onChange={(e) => setEditingDest({...editingDest, financialProofNote: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <Label className="text-xs">Prérequis anglais</Label>
                                    <Input
                                        value={editingDest.englishRequirement}
                                        onChange={(e) => setEditingDest({...editingDest, englishRequirement: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <Label className="text-xs">Notes de sélectivité</Label>
                                    <Input
                                        value={editingDest.refNotes}
                                        onChange={(e) => setEditingDest({...editingDest, refNotes: e.target.value})}
                                    />
                                </div>
                                <div className="flex items-center justify-between pt-2">
                                    <Label className="text-xs">Destination ouverte</Label>
                                    <Switch
                                        checked={editingDest.isOpen}
                                        onCheckedChange={(v) => setEditingDest({...editingDest, isOpen: v})}
                                    />
                                </div>
                                <div className="flex items-center justify-between pt-2">
                                    <Label className="text-xs">Zone UE (fallback sans passeport)</Label>
                                    <Switch
                                        checked={editingDest.isEU}
                                        onCheckedChange={(v) => setEditingDest({...editingDest, isEU: v})}
                                    />
                                </div>
                                <div className="flex items-center justify-between pt-2 sm:col-span-2">
                                    <Label className="text-xs">Visite médicale éliminatoire requise</Label>
                                    <Switch
                                        checked={editingDest.medicalExamRequired}
                                        onCheckedChange={(v) => setEditingDest({...editingDest, medicalExamRequired: v})}
                                    />
                                </div>
                            </div>
                        )}

                        <DialogFooter>
                            <Button variant="outline" onClick={() => setEditingDest(null)} className="cursor-pointer">
                                Annuler
                            </Button>
                            <Button onClick={() => void handleSaveDestination()} disabled={saving} className="cursor-pointer">
                                {saving && <Loader2 className="h-4 w-4 animate-spin mr-2"/>}
                                Enregistrer
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* Edit / Create Major Dialog */}
                <Dialog open={editingMajor !== null} onOpenChange={(open) => !open && setEditingMajor(null)}>
                    <DialogContent className="max-w-lg">
                        <DialogHeader>
                            <DialogTitle>
                                {isNewMajor ? "Ajouter une majeure" : `Modifier ${editingMajor?.name}`}
                            </DialogTitle>
                            <DialogDescription>
                                Visible immédiatement sur la page /mobility pour le parcours correspondant.
                            </DialogDescription>
                        </DialogHeader>

                        {editingMajor && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 text-xs">
                                <div className="space-y-1">
                                    <Label className="text-xs">Slug (identifiant unique)</Label>
                                    <Input
                                        value={editingMajor.slug}
                                        disabled={!isNewMajor}
                                        placeholder="ex: fise-data-ia"
                                        onChange={(e) => setEditingMajor({...editingMajor, slug: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Nom court</Label>
                                    <Input
                                        value={editingMajor.shortName}
                                        placeholder="ex: Data & IA"
                                        onChange={(e) => setEditingMajor({...editingMajor, shortName: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <Label className="text-xs">Nom complet de la majeure</Label>
                                    <Input
                                        value={editingMajor.name}
                                        placeholder="ex: Data Engineering & IA"
                                        onChange={(e) => setEditingMajor({...editingMajor, name: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Parcours</Label>
                                    <Select
                                        value={editingMajor.track}
                                        onValueChange={(v) => {
                                            const track = v as MobilityMajorTrack;
                                            setEditingMajor({
                                                ...editingMajor,
                                                track,
                                                startLevel: track === "APPRENTISSAGE" ? "I1" : "I2",
                                            });
                                        }}
                                    >
                                        <SelectTrigger><SelectValue/></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="APPRENTISSAGE">Apprentissage (FISA — I1)</SelectItem>
                                            <SelectItem value="CLASSIQUE">Parcours Classique (FISE — I2)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Niveau de choix</Label>
                                    <Select
                                        value={editingMajor.startLevel}
                                        onValueChange={(v) => setEditingMajor({...editingMajor, startLevel: v as "I1" | "I2"})}
                                    >
                                        <SelectTrigger><SelectValue/></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="I1">I1</SelectItem>
                                            <SelectItem value="I2">I2</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <Label className="text-xs">Description courte</Label>
                                    <Input
                                        value={editingMajor.description}
                                        placeholder="Courte présentation des débouchés / thèmes"
                                        onChange={(e) => setEditingMajor({...editingMajor, description: e.target.value})}
                                    />
                                </div>
                                <div className="flex items-center justify-between pt-2">
                                    <Label className="text-xs">Parcours anglophone (🇬🇧)</Label>
                                    <Switch
                                        checked={Boolean(editingMajor.isEnglish)}
                                        onCheckedChange={(v) => setEditingMajor({...editingMajor, isEnglish: v})}
                                    />
                                </div>
                                <div className="flex items-center justify-between pt-2">
                                    <Label className="text-xs">Majeure ouverte au choix</Label>
                                    <Switch
                                        checked={editingMajor.isOpen}
                                        onCheckedChange={(v) => setEditingMajor({...editingMajor, isOpen: v})}
                                    />
                                </div>
                            </div>
                        )}

                        <DialogFooter>
                            <Button variant="outline" onClick={() => setEditingMajor(null)} className="cursor-pointer">
                                Annuler
                            </Button>
                            <Button onClick={() => void handleSaveMajor()} disabled={saving} className="cursor-pointer">
                                {saving && <Loader2 className="h-4 w-4 animate-spin mr-2"/>}
                                Enregistrer
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
                {/* Confirmation AlertDialog */}
                <AlertDialog
                    open={confirmAction !== null}
                    onOpenChange={(open) => !open && setConfirmAction(null)}
                >
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>{confirmAction?.title}</AlertDialogTitle>
                            <AlertDialogDescription>{confirmAction?.description}</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel className="cursor-pointer">Annuler</AlertDialogCancel>
                            <AlertDialogAction
                                onClick={() => {
                                    const fn = confirmAction?.onConfirm;
                                    setConfirmAction(null);
                                    if (fn) void fn();
                                }}
                                className={
                                    confirmAction?.destructive
                                        ? "bg-destructive text-destructive-foreground hover:bg-destructive/90 cursor-pointer"
                                        : "cursor-pointer"
                                }
                            >
                                Confirmer
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </div>
        </div>
    );
}
