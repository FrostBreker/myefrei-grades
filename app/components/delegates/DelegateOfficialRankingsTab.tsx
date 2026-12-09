"use client";

import { useMemo, useState } from "react";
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
import { AlertTriangle, CheckCircle2, Eye, Loader2, Send, Trophy } from "lucide-react";
import { PromoScope } from "@lib/governance/types";
import { OfficialRankingCohortStats, OfficialRankingEntry } from "@lib/grades/types";
import { toast } from "@components/ui/ToastProvider";

interface LiveParsePreview {
    entries: OfficialRankingEntry[];
    ignoredLines: number;
    error: string | null;
    stats: {
        total: number;
        ranked: number;
        median: number | null;
        min: number | null;
        max: number | null;
    };
}

function parseNullableNum(val: unknown): number | null {
    if (val === null || val === undefined) return null;
    const cleaned = String(val).trim().replace(",", ".");
    if (!cleaned || cleaned === "-" || cleaned.toLowerCase() === "n/a") return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function parseNullableInt(val: unknown): number | null {
    if (val === null || val === undefined) return null;
    const cleaned = String(val).trim();
    if (!cleaned || !/^\d+$/.test(cleaned)) return null;
    return parseInt(cleaned, 10);
}

function parseClientPreview(rawText: string): LiveParsePreview | null {
    const trimmed = rawText.trim();
    if (!trimmed) return null;

    try {
        const entries: OfficialRankingEntry[] = [];
        let ignoredLines = 0;

        if (trimmed.startsWith("[")) {
            const parsed = JSON.parse(trimmed);
            if (!Array.isArray(parsed)) {
                return {
                    entries: [],
                    ignoredLines: 0,
                    error: "Format JSON invalide : un tableau est attendu.",
                    stats: { total: 0, ranked: 0, median: null, min: null, max: null },
                };
            }
            for (const item of parsed) {
                const sn = String(item.studentNumber ?? item.numeroEtudiant ?? item.id ?? "").trim();
                if (!sn) {
                    ignoredLines++;
                    continue;
                }
                entries.push({
                    studentNumber: sn,
                    annualAverage: parseNullableNum(item.annualAverage ?? item.moyenne ?? item.average),
                    officialRank: parseNullableInt(item.officialRank ?? item.rang ?? item.rank),
                    juryDecision: String(item.juryDecision ?? item.decision ?? "").trim(),
                    nextProgram: String(item.nextProgram ?? item.programme ?? item.program ?? "").trim(),
                });
            }
        } else {
            const lines = trimmed
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter((l) => l.length > 0);
            const sample = lines.slice(0, 5).join("\n");
            const delimiter = sample.includes("\t") ? "\t" : sample.includes(";") ? ";" : ",";

            for (let i = 0; i < lines.length; i++) {
                const cols = lines[i].split(delimiter).map((c) => c.trim().replace(/^["']|["']$/g, ""));
                const firstCol = cols[0] || "";
                if (i === 0 && !/^\d{4,}$/.test(firstCol)) {
                    ignoredLines++;
                    continue;
                }
                if (!firstCol) {
                    ignoredLines++;
                    continue;
                }
                entries.push({
                    studentNumber: firstCol,
                    annualAverage: parseNullableNum(cols[1]),
                    officialRank: parseNullableInt(cols[2]),
                    juryDecision: cols[3] || "",
                    nextProgram: cols[4] || "",
                });
            }
        }

        const avgs = entries
            .map((e) => e.annualAverage)
            .filter((v): v is number => v !== null && !Number.isNaN(v))
            .sort((a, b) => a - b);

        let median: number | null = null;
        if (avgs.length > 0) {
            const mid = Math.floor(avgs.length / 2);
            median =
                avgs.length % 2 === 0
                    ? Math.round(((avgs[mid - 1] + avgs[mid]) / 2) * 100) / 100
                    : avgs[mid];
        }

        return {
            entries,
            ignoredLines,
            error: null,
            stats: {
                total: entries.length,
                ranked: avgs.length,
                median,
                min: avgs.length > 0 ? avgs[0] : null,
                max: avgs.length > 0 ? avgs[avgs.length - 1] : null,
            },
        };
    } catch (err) {
        return {
            entries: [],
            ignoredLines: 0,
            error: err instanceof Error ? err.message : "Erreur de syntaxe dans les données collées",
            stats: { total: 0, ranked: 0, median: null, min: null, max: null },
        };
    }
}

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

    const livePreview = useMemo(() => parseClientPreview(rawText), [rawText]);

    const handleSubmit = async () => {
        if (!activePromo) {
            toast.error("Sélectionnez une promotion");
            return;
        }
        if (!rawText.trim()) {
            toast.error("Collez les données du classement (Excel/TSV, CSV ou JSON)");
            return;
        }
        if (livePreview && (livePreview.error || livePreview.entries.length === 0)) {
            toast.error(livePreview.error || "Aucune ligne valide détectée");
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
                    label:
                        label.trim() ||
                        `Décisions du jury ${activePromo.filiere} ${activePromo.academicYear}`,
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
                        Préparez l&apos;import du jury officiel (copier-coller Excel/TSV, CSV ou JSON). Vérifiez
                        l&apos;aperçu instantané ci-dessous avant de soumettre pour validation Admin.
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
                            Données (colonnes attendues : Numéro étudiant | Moyenne annuelle | Rang officiel |
                            Décision jury | Programme suivant)
                        </label>
                        <textarea
                            value={rawText}
                            onChange={(e) => setRawText(e.target.value)}
                            rows={8}
                            placeholder={
                                "20250123\t14.52\t42\tPassage en P2\tPGE P2\n20250456\t13.10\t120\tPassage en P2\tPGE P2"
                            }
                            className="w-full rounded-md border bg-background p-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                    </div>

                    {/* Client-side live preview */}
                    {livePreview && (
                        <div className="rounded-lg border p-3.5 bg-muted/20 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold flex items-center gap-1.5">
                                    <Eye className="h-3.5 w-3.5 text-primary" />
                                    Aperçu en direct avant soumission
                                </span>
                                {livePreview.error ? (
                                    <Badge variant="destructive" className="text-xs gap-1">
                                        <AlertTriangle className="h-3 w-3" />
                                        Erreur de format
                                    </Badge>
                                ) : (
                                    <div className="flex flex-wrap gap-1.5">
                                        <Badge variant="secondary" className="text-xs">
                                            {livePreview.stats.total} étudiants détectés
                                        </Badge>
                                        {livePreview.ignoredLines > 0 && (
                                            <Badge variant="outline" className="text-xs">
                                                {livePreview.ignoredLines} ligne(s) ignorée(s)
                                            </Badge>
                                        )}
                                        <Badge variant="outline" className="text-xs font-mono">
                                            Médiane : {livePreview.stats.median ?? "–"}/20
                                        </Badge>
                                        <Badge variant="outline" className="text-xs font-mono">
                                            Min/Max : {livePreview.stats.min ?? "–"} / {livePreview.stats.max ?? "–"}
                                        </Badge>
                                    </div>
                                )}
                            </div>

                            {livePreview.error ? (
                                <p className="text-xs text-destructive">{livePreview.error}</p>
                            ) : livePreview.entries.length === 0 ? (
                                <p className="text-xs text-muted-foreground">
                                    Aucune ligne valide détectée pour le moment.
                                </p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-xs border-collapse">
                                        <thead>
                                            <tr className="border-b text-muted-foreground text-left">
                                                <th className="py-1.5 pr-3">N° Étudiant</th>
                                                <th className="py-1.5 pr-3">Moyenne</th>
                                                <th className="py-1.5 pr-3">Rang</th>
                                                <th className="py-1.5 pr-3">Décision</th>
                                                <th className="py-1.5">Programme suivant</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {livePreview.entries.slice(0, 5).map((row, idx) => (
                                                <tr key={`${row.studentNumber}-${idx}`}>
                                                    <td className="py-1.5 pr-3 font-mono">{row.studentNumber}</td>
                                                    <td className="py-1.5 pr-3 font-mono">
                                                        {row.annualAverage !== null
                                                            ? `${row.annualAverage.toFixed(2)}/20`
                                                            : "–"}
                                                    </td>
                                                    <td className="py-1.5 pr-3 font-mono">
                                                        {row.officialRank ?? "–"}
                                                    </td>
                                                    <td className="py-1.5 pr-3">{row.juryDecision || "–"}</td>
                                                    <td className="py-1.5">{row.nextProgram || "–"}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                    {livePreview.entries.length > 5 && (
                                        <p className="text-[11px] text-muted-foreground mt-1.5">
                                            + {livePreview.entries.length - 5} autre(s) ligne(s)…
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                        <Input
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="Note pour l'administrateur (optionnel)..."
                            className="flex-1"
                        />
                        <Button
                            onClick={handleSubmit}
                            disabled={
                                submitting ||
                                !activePromo ||
                                !livePreview ||
                                Boolean(livePreview.error) ||
                                livePreview.entries.length === 0
                            }
                            className="cursor-pointer"
                        >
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
