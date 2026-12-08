"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { CheckCircle2, Loader2, Send, Trophy } from "lucide-react";
import { PromoScope } from "@lib/governance/types";
import { OfficialRankingCohortStats } from "@lib/grades/types";
import { toast } from "@components/ui/ToastProvider";

export default function DelegateOfficialRankingsTab({
    promoScopes,
    onSubmitted,
}: {
    promoScopes: PromoScope[];
    onSubmitted?: () => void;
}) {
    const [selectedPromoKey, setSelectedPromoKey] = useState(
        promoScopes[0]
            ? `${promoScopes[0].academicYear}::${promoScopes[0].cursus}::${promoScopes[0].filiere}`
            : ""
    );
    const [label, setLabel] = useState("");
    const [source, setSource] = useState("");
    const [rawText, setRawText] = useState("");
    const [reason, setReason] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [lastPreview, setLastPreview] = useState<{
        entriesCount: number;
        stats: OfficialRankingCohortStats;
    } | null>(null);

    const activePromo = promoScopes.find(
        (p) => `${p.academicYear}::${p.cursus}::${p.filiere}` === selectedPromoKey
    );

    const handleSubmit = async () => {
        if (!activePromo) {
            toast.error("Sélectionnez une promotion");
            return;
        }
        if (!rawText.trim()) {
            toast.error("Collez les données du classement (Excel/TSV, CSV ou JSON)");
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch("/api/governance/requests", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    type: "official_ranking_submission",
                    cursus: activePromo.cursus,
                    filiere: activePromo.filiere,
                    academicYear: activePromo.academicYear,
                    label: label.trim() || `Décisions du jury ${activePromo.filiere} ${activePromo.academicYear}`,
                    source: source.trim() || undefined,
                    rawText,
                    reason: reason.trim() || undefined,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de l'analyse ou de la soumission");
                return;
            }
            setLastPreview({ entriesCount: data.entriesCount, stats: data.stats });
            setRawText("");
            setReason("");
            toast.success(
                `Classement préparé (${data.entriesCount} étudiants) et envoyé à l'administrateur pour validation en 1 clic !`
            );
            onSubmitted?.();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="space-y-4">
            <Card>
                <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                        <Trophy className="h-5 w-5 text-amber-500" />
                        Soumettre un classement officiel de promo
                    </CardTitle>
                    <CardDescription>
                        Préparez l&apos;import du jury officiel (copier-coller Excel/TSV, CSV ou JSON). Un administrateur n&apos;aura plus qu&apos;à le valider en 1 clic pour le publier.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <Select value={selectedPromoKey} onValueChange={setSelectedPromoKey}>
                            <SelectTrigger>
                                <SelectValue placeholder="Choisir la promotion..." />
                            </SelectTrigger>
                            <SelectContent>
                                {promoScopes.map((p) => {
                                    const key = `${p.academicYear}::${p.cursus}::${p.filiere}`;
                                    return (
                                        <SelectItem key={key} value={key}>
                                            {p.cursus} {p.filiere} ({p.academicYear})
                                        </SelectItem>
                                    );
                                })}
                            </SelectContent>
                        </Select>

                        <Input
                            value={label}
                            onChange={(e) => setLabel(e.target.value)}
                            placeholder="Libellé (ex: Jury P1 2025-2026)"
                        />

                        <Input
                            value={source}
                            onChange={(e) => setSource(e.target.value)}
                            placeholder="Source (ex: PDF Jury Juillet 2026)"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                            Données (colonnes attendues : Numéro étudiant | Moyenne annuelle | Rang officiel | Décision jury | Programme suivant)
                        </label>
                        <textarea
                            value={rawText}
                            onChange={(e) => setRawText(e.target.value)}
                            rows={10}
                            placeholder={"20250123\t14.52\t42\tPassage en P2\tPGE P2\n20250456\t13.10\t120\tPassage en P2\tPGE P2"}
                            className="w-full rounded-md border bg-background p-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                        <Input
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="Note pour l'administrateur (optionnel)..."
                            className="flex-1"
                        />
                        <Button onClick={handleSubmit} disabled={submitting || !activePromo} className="cursor-pointer">
                            {submitting ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                            ) : (
                                <Send className="h-4 w-4 mr-1.5" />
                            )}
                            Soumettre pour validation Admin
                        </Button>
                    </div>
                </CardContent>
            </Card>

            {lastPreview && (
                <Card className="border-emerald-500/40 bg-emerald-500/5">
                    <CardContent className="p-4 flex items-start gap-3">
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="text-sm space-y-1">
                            <p className="font-medium">Soumission transmise avec succès !</p>
                            <p className="text-xs text-muted-foreground">
                                {lastPreview.entriesCount} étudiants analysés · Classés :{" "}
                                {lastPreview.stats.rankedStudentsCount} · Médiane :{" "}
                                {lastPreview.stats.medianAverage ?? "–"}/20 · Min/Max :{" "}
                                {lastPreview.stats.minAverage ?? "–"} / {lastPreview.stats.maxAverage ?? "–"}
                            </p>
                        </div>
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
