"use client";

import React, {useEffect, useState} from "react";
import {
    MobilityDestination,
    MobilityRegion,
    MobilitySelectivity,
} from "@lib/mobility/types";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Switch} from "@/components/ui/switch";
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
import {Globe, Loader2, Pencil, Plus, RotateCcw, Trash2} from "lucide-react";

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

export default function AdminMobilityPage() {
    const [destinations, setDestinations] = useState<MobilityDestination[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState<MobilityDestination | null>(null);
    const [isNew, setIsNew] = useState(false);

    useEffect(() => {
        let active = true;
        fetch("/api/admin/mobility")
            .then(async (res) => {
                const json = await res.json();
                if (!res.ok) throw new Error(json.error || "Erreur de chargement");
                return json.destinations as MobilityDestination[];
            })
            .then((list) => {
                if (!active) return;
                setDestinations(list);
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
        if (!editing) return;
        setSaving(true);
        setError(null);
        try {
            const res = await fetch("/api/admin/mobility", {
                method: "PUT",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify(editing),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Erreur de sauvegarde");
            setDestinations(json.destinations);
            setEditing(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Erreur");
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (slug: string) => {
        if (!confirm(`Supprimer la destination "${slug}" ?`)) return;
        setError(null);
        try {
            const res = await fetch(`/api/admin/mobility?slug=${encodeURIComponent(slug)}`, {
                method: "DELETE",
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Erreur de suppression");
            setDestinations(json.destinations);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Erreur");
        }
    };

    const handleResetDefaults = async () => {
        if (!confirm("Réinitialiser les 10 destinations par défaut (2026-2027) ?")) return;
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
        } catch (err) {
            setError(err instanceof Error ? err.message : "Erreur");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="min-h-screen bg-background py-6 md:py-8">
            <div className="max-w-7xl mx-auto px-4 space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3">
                            <Globe className="h-7 w-7 text-primary"/>
                            Admin — Destinations Mobilité ING1
                        </h1>
                        <p className="text-sm text-muted-foreground mt-1">
                            Ajuste les quotas (places min/max), coûts, dates passeport et moyennes de référence dès que les chiffres officiels sortent.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void handleResetDefaults()}
                            disabled={saving}
                            className="gap-1.5 cursor-pointer"
                        >
                            <RotateCcw className="h-4 w-4"/>
                            Réinitialiser 2026-2027
                        </Button>
                        <Button
                            size="sm"
                            onClick={() => {
                                setIsNew(true);
                                setEditing({...EMPTY_DESTINATION});
                            }}
                            className="gap-1.5 cursor-pointer"
                        >
                            <Plus className="h-4 w-4"/>
                            Nouvelle destination
                        </Button>
                    </div>
                </div>

                {error && (
                    <div className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
                        {error}
                    </div>
                )}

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
                                                        setIsNew(false);
                                                        setEditing({...dest});
                                                    }}
                                                >
                                                    <Pencil className="h-3.5 w-3.5"/>
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7 text-muted-foreground hover:text-destructive cursor-pointer"
                                                    onClick={() => void handleDelete(dest.slug)}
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

                {/* Edit / Create Dialog */}
                <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
                    <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle>
                                {isNew ? "Ajouter une destination" : `Modifier ${editing?.country} (${editing?.city})`}
                            </DialogTitle>
                            <DialogDescription>
                                Les changements sont immédiatement pris en compte par le simulateur étudiant.
                            </DialogDescription>
                        </DialogHeader>

                        {editing && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 text-xs">
                                <div className="space-y-1">
                                    <Label className="text-xs">Slug (identifiant unique)</Label>
                                    <Input
                                        value={editing.slug}
                                        disabled={!isNew}
                                        placeholder="ex: canada-montreal"
                                        onChange={(e) => setEditing({...editing, slug: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Drapeau (emoji)</Label>
                                    <Input
                                        value={editing.flag}
                                        onChange={(e) => setEditing({...editing, flag: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Pays</Label>
                                    <Input
                                        value={editing.country}
                                        onChange={(e) => setEditing({...editing, country: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Ville</Label>
                                    <Input
                                        value={editing.city}
                                        onChange={(e) => setEditing({...editing, city: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <Label className="text-xs">Université partenaire</Label>
                                    <Input
                                        value={editing.universityName}
                                        onChange={(e) => setEditing({...editing, universityName: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Zone géographique</Label>
                                    <Select
                                        value={editing.region}
                                        onValueChange={(v) => setEditing({...editing, region: v as MobilityRegion})}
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
                                        value={editing.selectivity}
                                        onValueChange={(v) => setEditing({...editing, selectivity: v as MobilitySelectivity})}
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
                                        value={editing.quotaMin}
                                        onChange={(e) => setEditing({...editing, quotaMin: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Quota Max (places)</Label>
                                    <Input
                                        type="number"
                                        value={editing.quotaMax}
                                        onChange={(e) => setEditing({...editing, quotaMax: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Moyenne référence (ex. 2029)</Label>
                                    <Input
                                        type="number"
                                        step="0.01"
                                        value={editing.refAverage2029}
                                        onChange={(e) => setEditing({...editing, refAverage2029: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Surcoût additionnel (€)</Label>
                                    <Input
                                        type="number"
                                        value={editing.additionalCostEur}
                                        onChange={(e) => setEditing({...editing, additionalCostEur: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Preuve financière visa (€)</Label>
                                    <Input
                                        type="number"
                                        value={editing.financialProofEur}
                                        onChange={(e) => setEditing({...editing, financialProofEur: Number(e.target.value)})}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Validité passeport min.</Label>
                                    <Input
                                        type="date"
                                        value={editing.minPassportExpiry}
                                        onChange={(e) => setEditing({...editing, minPassportExpiry: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <Label className="text-xs">Détail preuve financière</Label>
                                    <Input
                                        value={editing.financialProofNote}
                                        onChange={(e) => setEditing({...editing, financialProofNote: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <Label className="text-xs">Prérequis anglais</Label>
                                    <Input
                                        value={editing.englishRequirement}
                                        onChange={(e) => setEditing({...editing, englishRequirement: e.target.value})}
                                    />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <Label className="text-xs">Notes de sélectivité</Label>
                                    <Input
                                        value={editing.refNotes}
                                        onChange={(e) => setEditing({...editing, refNotes: e.target.value})}
                                    />
                                </div>
                                <div className="flex items-center justify-between pt-2">
                                    <Label className="text-xs">Destination ouverte</Label>
                                    <Switch
                                        checked={editing.isOpen}
                                        onCheckedChange={(v) => setEditing({...editing, isOpen: v})}
                                    />
                                </div>
                                <div className="flex items-center justify-between pt-2">
                                    <Label className="text-xs">Zone UE (fallback sans passeport)</Label>
                                    <Switch
                                        checked={editing.isEU}
                                        onCheckedChange={(v) => setEditing({...editing, isEU: v})}
                                    />
                                </div>
                                <div className="flex items-center justify-between pt-2 sm:col-span-2">
                                    <Label className="text-xs">Visite médicale éliminatoire requise</Label>
                                    <Switch
                                        checked={editing.medicalExamRequired}
                                        onCheckedChange={(v) => setEditing({...editing, medicalExamRequired: v})}
                                    />
                                </div>
                            </div>
                        )}

                        <DialogFooter>
                            <Button variant="outline" onClick={() => setEditing(null)} className="cursor-pointer">
                                Annuler
                            </Button>
                            <Button onClick={() => void handleSaveDestination()} disabled={saving} className="cursor-pointer">
                                {saving && <Loader2 className="h-4 w-4 animate-spin mr-2"/>}
                                Enregistrer
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </div>
    );
}
