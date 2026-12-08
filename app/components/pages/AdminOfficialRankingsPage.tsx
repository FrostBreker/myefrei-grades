"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    const [academicYear, setAcademicYear] = useState("2025-2026");
    const [label, setLabel] = useState("");
    const [source, setSource] = useState("");
    const [rawData, setRawData] = useState("");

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
            alert("Veuillez remplir le cursus, la filière, l'année et coller les données du classement.");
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
                alert(`✅ Classement importé avec succès (${data.importedCount} étudiants) !`);
                setRawData("");
                setLabel("");
                setSource("");
                await loadCohorts();
            } else {
                alert(`❌ Erreur : ${data.error}`);
            }
        } catch (err) {
            console.error("Error importing ranking:", err);
            alert("❌ Erreur lors de l'import");
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (id: string, cohortLabel: string) => {
        if (!confirm(`Supprimer le classement officiel "${cohortLabel}" ?`)) return;
        try {
            const res = await fetch(`/api/admin/official-rankings?id=${id}`, {
                method: "DELETE"
            });
            const data = await res.json();
            if (data.success) {
                await loadCohorts();
            } else {
                alert(`❌ Erreur : ${data.error}`);
            }
        } catch (err) {
            console.error("Error deleting ranking:", err);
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

                        <Button
                            onClick={handleImport}
                            disabled={submitting || !rawData.trim()}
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
                                                    onClick={() => handleDelete(c._id, c.label)}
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
            </div>
        </div>
    );
}
