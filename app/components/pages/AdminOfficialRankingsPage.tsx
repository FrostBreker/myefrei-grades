"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Loader2, Plus, Trash2, Trophy, Upload } from "lucide-react";
import { OfficialRankingCohortStats } from "@lib/grades/types";
import { getCurrentAcademicYear } from "@lib/grades/utils";
import { toast } from "@components/ui/ToastProvider";

interface PreviewRow {
    studentNumber: string;
    annualAverage: number | null;
    officialRank: number | null;
    juryDecision: string;
    nextProgram: string;
}

function parsePreviewNumber(val: unknown): number | null {
    if (val === null || val === undefined || val === "") return null;
    const cleaned = String(val).trim().replace(",", ".");
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
}

function parseRawPreview(rawText: string): { rows: PreviewRow[]; error: string | null } {
    const trimmed = rawText.trim();
    if (!trimmed) return { rows: [], error: null };

    if (trimmed.startsWith("[")) {
        try {
            const parsed = JSON.parse(trimmed);
            if (!Array.isArray(parsed)) {
                return { rows: [], error: "Format JSON invalide : tableau attendu" };
            }
            const rows: PreviewRow[] = parsed
                .map((item: Record<string, unknown>) => ({
                    studentNumber: String(item.studentNumber ?? item.numeroEtudiant ?? item.id ?? "").trim(),
                    annualAverage: parsePreviewNumber(item.annualAverage ?? item.moyenne ?? item.average),
                    officialRank: parsePreviewNumber(item.officialRank ?? item.rang ?? item.rank),
                    juryDecision: String(item.juryDecision ?? item.decision ?? "").trim(),
                    nextProgram: String(item.nextProgram ?? item.programme ?? item.program ?? "").trim(),
                }))
                .filter((r) => r.studentNumber.length > 0);
            return { rows, error: null };
        } catch {
            return { rows: [], error: "JSON invalide : vérifie la syntaxe avant d'importer." };
        }
    }

    const lines = trimmed
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
    if (lines.length === 0) return { rows: [], error: null };

    const sample = lines.slice(0, 5).join("\n");
    const delimiter = sample.includes("\t") ? "\t" : sample.includes(";") ? ";" : ",";

    const rows: PreviewRow[] = [];
    for (let i = 0; i < lines.length; i++) {
        const cols = lines[i].split(delimiter).map((c) => c.trim().replace(/^["']|["']$/g, ""));
        const firstCol = cols[0] || "";
        if (i === 0 && !/^\d{4,}$/.test(firstCol)) continue;
        if (!firstCol) continue;
        rows.push({
            studentNumber: firstCol,
            annualAverage: parsePreviewNumber(cols[1]),
            officialRank: parsePreviewNumber(cols[2]),
            juryDecision: cols[3] || "",
            nextProgram: cols[4] || "",
        });
    }
    return { rows, error: null };
}

interface CohortSummary {
    _id: string;
    cursus: string;
    filiere: string;
    academicYear: string;
    label: string;
    source?: string;
    stats: OfficialRankingCohortStats;
    updatedAt: string;
}

export default function AdminOfficialRankingsPage() {
    const [cohorts, setCohorts] = useState<CohortSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);

    const [cursus, setCursus] = useState("PGE");
    const [filiere, setFiliere] = useState("P1");
    const [academicYear, setAcademicYear] = useState(() => getCurrentAcademicYear());
    const [label, setLabel] = useState("");
    const [source, setSource] = useState("");
    const [rawData, setRawData] = useState("");
    const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);

    const preview = useMemo(() => parseRawPreview(rawData), [rawData]);

    const loadCohorts = useCallback(async () => {
        try {
            const res = await fetch("/api/admin/official-rankings");
            const data = await res.json();
            if (data.success) {
                setCohorts(data.cohorts);
            }
        } catch (err) {
            console.error("Error loading official rankings:", err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        fetch("/api/admin/official-rankings")
            .then((res) => res.json())
            .then((data) => {
                if (active && data.success) {
                    setCohorts(data.cohorts);
                }
            })
            .catch((err) => console.error("Error loading official rankings:", err))
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    const handleImport = async () => {
        if (!cursus || !filiere || !academicYear || !rawData.trim()) {
            toast.error("Veuillez remplir le cursus, la filière, l'année et coller les données du classement.");
            return;
        }
        if (preview.error) {
            toast.error(preview.error);
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch("/api/admin/official-rankings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    cursus,
                    filiere: filiere.trim().toUpperCase(),
                    academicYear: academicYear.trim(),
                    label: label.trim() || undefined,
                    source: source.trim() || undefined,
                    rawData
                })
            });
            const data = await res.json();
            if (data.success) {
                toast.success(`Classement importé avec succès (${data.importedCount} étudiants) !`);
                setRawData("");
                setLabel("");
                setSource("");
                await loadCohorts();
            } else {
                toast.error(data.error || "Erreur lors de l'import");
            }
        } catch (err) {
            console.error("Error importing ranking:", err);
            toast.error("Erreur lors de l'import");
        } finally {
            setSubmitting(false);
        }
    };

    const confirmDelete = async () => {
        if (!deleteTarget) return;
        try {
            const res = await fetch(`/api/admin/official-rankings?id=${deleteTarget.id}`, {
                method: "DELETE"
            });
            const data = await res.json();
            if (data.success) {
                toast.success(`Classement "${deleteTarget.label}" supprimé.`);
                await loadCohorts();
            } else {
                toast.error(data.error || "Erreur lors de la suppression");
            }
        } catch (err) {
            console.error("Error deleting ranking:", err);
            toast.error("Erreur lors de la suppression");
        } finally {
            setDeleteTarget(null);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="text-center">
                    <Loader2 className="h-12 w-12 animate-spin mx-auto mb-4 text-primary" />
                    <p className="text-muted-foreground">Chargement des classements officiels...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background py-8">
            <div className="px-4 max-w-7xl mx-auto space-y-8">
                <div className="flex items-center gap-3">
                    <Trophy className="h-8 w-8 text-primary" />
                    <div>
                        <h1 className="text-3xl md:text-4xl font-bold">Classements Officiels (Jury)</h1>
                        <p className="text-muted-foreground">
                            Importez les décisions et rangs officiels du jury par année/filière. Chaque étudiant retrouve automatiquement son rang via son numéro étudiant.
                        </p>
                    </div>
                </div>

                {/* Import Form */}
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <Upload className="h-5 w-5 text-primary" />
                            Importer ou mettre à jour un classement officiel
                        </CardTitle>
                        <CardDescription>
                            Collez directement les colonnes depuis Excel (TSV), un CSV (`;` ou `,`) ou un tableau JSON :
                            <code className="ml-1 text-xs bg-muted px-1.5 py-0.5 rounded">
                                N° étudiant | Moyenne annuelle | Rang officiel | Décision jury | Programme suivant
                            </code>
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-3">
                            <div className="space-y-1.5">
                                <Label className="text-xs">Cursus</Label>
                                <Select value={cursus} onValueChange={setCursus}>
                                    <SelectTrigger className="cursor-pointer">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="PGE">PGE</SelectItem>
                                        <SelectItem value="PEX">PEX</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">Filière / Niveau</Label>
                                <Input
                                    value={filiere}
                                    onChange={(e) => setFiliere(e.target.value)}
                                    placeholder="ex: P1, P2..."
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">Année académique</Label>
                                <Input
                                    value={academicYear}
                                    onChange={(e) => setAcademicYear(e.target.value)}
                                    placeholder="ex: 2025-2026"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">Titre (optionnel)</Label>
                                <Input
                                    value={label}
                                    onChange={(e) => setLabel(e.target.value)}
                                    placeholder="ex: Décisions du jury P1"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">Source (optionnel)</Label>
                                <Input
                                    value={source}
                                    onChange={(e) => setSource(e.target.value)}
                                    placeholder="ex: Decisions_Jury_P1.pdf"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs">Données (copier-coller Excel, CSV ou JSON)</Label>
                            <textarea
                                value={rawData}
                                onChange={(e) => setRawData(e.target.value)}
                                rows={7}
                                placeholder={"20252280\t17,19\t1\tPassage de plein droit\tP2\n20250145\t13,98\t49\tPassage de plein droit\tP2-PLUS"}
                                className="w-full rounded-md border bg-background px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                        </div>

                        {preview.error && (
                            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                                {preview.error}
                            </div>
                        )}

                        {preview.rows.length > 0 && !preview.error && (
                            <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-semibold">
                                        Aperçu avant import ({preview.rows.length} ligne{preview.rows.length > 1 ? "s" : ""} détectée{preview.rows.length > 1 ? "s" : ""})
                                    </span>
                                    <div className="flex flex-wrap gap-2 text-muted-foreground">
                                        <span>
                                            Avec moyenne :{" "}
                                            <strong>{preview.rows.filter((r) => r.annualAverage !== null).length}</strong>
                                        </span>
                                        <span>
                                            Avec rang :{" "}
                                            <strong>{preview.rows.filter((r) => r.officialRank !== null).length}</strong>
                                        </span>
                                    </div>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-xs">
                                        <thead>
                                            <tr className="border-b text-left text-muted-foreground">
                                                <th className="py-1 pr-2">N° Étudiant</th>
                                                <th className="py-1 px-2">Moyenne</th>
                                                <th className="py-1 px-2">Rang</th>
                                                <th className="py-1 px-2">Décision</th>
                                                <th className="py-1 pl-2">Programme</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/50 font-mono">
                                            {preview.rows.slice(0, 5).map((row, idx) => (
                                                <tr key={`${row.studentNumber}-${idx}`}>
                                                    <td className="py-1 pr-2">{row.studentNumber}</td>
                                                    <td className="py-1 px-2">
                                                        {row.annualAverage !== null ? row.annualAverage.toFixed(2) : "—"}
                                                    </td>
                                                    <td className="py-1 px-2">{row.officialRank ?? "—"}</td>
                                                    <td className="py-1 px-2 font-sans">{row.juryDecision || "—"}</td>
                                                    <td className="py-1 pl-2 font-sans">{row.nextProgram || "—"}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                {preview.rows.length > 5 && (
                                    <p className="text-[11px] text-muted-foreground">
                                        … et {preview.rows.length - 5} autre{preview.rows.length - 5 > 1 ? "s" : ""} ligne{preview.rows.length - 5 > 1 ? "s" : ""}.
                                    </p>
                                )}
                            </div>
                        )}

                        <Button
                            onClick={handleImport}
                            disabled={submitting || !rawData.trim() || Boolean(preview.error)}
                            className="cursor-pointer"
                        >
                            {submitting ? (
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            ) : (
                                <Plus className="h-4 w-4 mr-2" />
                            )}
                            Enregistrer le classement officiel
                        </Button>
                    </CardContent>
                </Card>

                {/* Existing cohorts */}
                <Card>
                    <CardHeader>
                        <CardTitle>Classements officiels enregistrés ({cohorts.length})</CardTitle>
                    </CardHeader>
                    <CardContent>
                        {cohorts.length === 0 ? (
                            <p className="text-center py-8 text-muted-foreground">
                                Aucun classement officiel importé pour le moment.
                            </p>
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Intitulé</TableHead>
                                        <TableHead>Promotion</TableHead>
                                        <TableHead className="text-center">Classés / Total</TableHead>
                                        <TableHead className="text-center">Passages</TableHead>
                                        <TableHead className="text-center">Médiane</TableHead>
                                        <TableHead className="text-center">Top 15% / 40%</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {cohorts.map((c) => (
                                        <TableRow key={c._id}>
                                            <TableCell>
                                                <div className="font-medium">{c.label}</div>
                                                {c.source && (
                                                    <div className="text-xs text-muted-foreground">{c.source}</div>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-1.5">
                                                    <Badge variant="outline">{c.cursus}</Badge>
                                                    <Badge variant="secondary">{c.filiere}</Badge>
                                                    <span className="text-sm">{c.academicYear}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-center">
                                                <span className="font-semibold">{c.stats.rankedStudentsCount}</span>
                                                <span className="text-muted-foreground text-xs"> / {c.stats.totalStudentsCount}</span>
                                            </TableCell>
                                            <TableCell className="text-center">
                                                {c.stats.passedStudentsCount}
                                            </TableCell>
                                            <TableCell className="text-center">
                                                {c.stats.medianAverage !== null ? `${c.stats.medianAverage.toFixed(2)}/20` : "-"}
                                            </TableCell>
                                            <TableCell className="text-center text-xs">
                                                {c.stats.top15Threshold !== null ? `≥ ${c.stats.top15Threshold.toFixed(2)}` : "-"}
                                                {" / "}
                                                {c.stats.top40Threshold !== null ? `≥ ${c.stats.top40Threshold.toFixed(2)}` : "-"}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => setDeleteTarget({ id: c._id, label: c.label })}
                                                    className="cursor-pointer"
                                                    title="Supprimer"
                                                >
                                                    <Trash2 className="h-4 w-4 text-destructive" />
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                    </CardContent>
                </Card>
                <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Supprimer ce classement officiel ?</AlertDialogTitle>
                            <AlertDialogDescription>
                                Le classement &laquo;&nbsp;{deleteTarget?.label}&nbsp;&raquo; sera définitivement supprimé. Cette action est irréversible.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel className="cursor-pointer">Annuler</AlertDialogCancel>
                            <AlertDialogAction
                                onClick={() => void confirmDelete()}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90 cursor-pointer"
                            >
                                Supprimer
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </div>
        </div>
    );
}
