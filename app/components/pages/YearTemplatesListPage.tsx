"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Plus, Trash2, Shield, Loader2, Calendar, BookOpen, Pencil, Lock, LockOpen } from "lucide-react";
import { AcademicYearTemplate } from "@lib/grades/types";
import { getDisplaySemesterShortLabel, isAcademicYearLocked } from "@lib/grades/utils";
import { toast } from "@components/ui/ToastProvider";
import Link from "next/link";

export default function YearTemplatesListPage() {
    const [templates, setTemplates] = useState<AcademicYearTemplate[]>([]);
    const [loading, setLoading] = useState(true);
    const [lockingKey, setLockingKey] = useState<string | null>(null);

    const handleToggleSemesterLock = async (templateId: string, semester: 1 | 2, nextLocked: boolean) => {
        const key = `${templateId}:${semester}`;
        setLockingKey(key);
        try {
            const response = await fetch(`/api/admin/year-templates/${templateId}/lock`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ semester, locked: nextLocked }),
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
                toast.error(data.error || "Erreur lors du changement de verrouillage");
                return;
            }
            toast.success(data.message || "Statut mis à jour");
            await loadTemplates();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setLockingKey(null);
        }
    };

    const loadTemplates = async () => {
        try {
            const response = await fetch("/api/admin/year-templates");
            const data = await response.json();

            if (data.success) {
                setTemplates(data.templates);
            }
        } catch (error) {
            console.error("Error loading templates:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        let cancelled = false;
        const fetchInitialTemplates = async () => {
            try {
                const response = await fetch("/api/admin/year-templates");
                const data = await response.json();

                if (!cancelled && data.success) {
                    setTemplates(data.templates);
                }
            } catch (error) {
                console.error("Error loading templates:", error);
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };
        void fetchInitialTemplates();
        return () => {
            cancelled = true;
        };
    }, []);

    const handleDeleteTemplate = async (templateId: string, name: string) => {
        if (!confirm(`Êtes-vous sûr de vouloir supprimer le template "${name}" ?\n\nCette action est irréversible.`)) {
            return;
        }

        try {
            const response = await fetch(`/api/admin/year-templates?templateId=${templateId}`, {
                method: "DELETE"
            });

            const data = await response.json();

            if (data.success) {
                alert("✅ Template supprimé avec succès");
                await loadTemplates();
            } else {
                alert(`❌ Erreur : ${data.error}`);
            }
        } catch (error) {
            console.error("Error deleting template:", error);
            alert("❌ Erreur lors de la suppression");
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="text-center">
                    <Loader2 className="h-12 w-12 animate-spin mx-auto mb-4 text-primary" />
                    <p className="text-muted-foreground">Chargement des templates...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background py-8">
            <div className="px-4 max-w-7xl mx-auto">
                {/* Header */}
                <div className="mb-8">
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-3">
                            <Shield className="h-8 w-8 text-primary" />
                            <div>
                                <h1 className="text-4xl font-bold">Templates d&apos;Année</h1>
                                <p className="text-muted-foreground">
                                    Gérer les templates avec S1 et S2
                                </p>
                            </div>
                        </div>
                        <Link href="/admin/year-templates/create">
                            <Button size="lg">
                                <Plus className="mr-2 h-5 w-5" />
                                Créer un template
                            </Button>
                        </Link>
                    </div>
                </div>

                {/* Templates List */}
                <Card>
                    <CardHeader>
                        <CardTitle>Liste des Templates ({templates.length})</CardTitle>
                    </CardHeader>
                    <CardContent>
                        {templates.length === 0 ? (
                            <div className="text-center py-12">
                                <Calendar className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                                <h3 className="text-xl font-bold mb-2">Aucun template</h3>
                                <p className="text-muted-foreground mb-6">
                                    Créez votre premier template d&apos;année pour commencer
                                </p>
                                <Link href="/admin/year-templates/create">
                                    <Button size="lg">
                                        <Plus className="mr-2 h-5 w-5" />
                                        Créer un template
                                    </Button>
                                </Link>
                            </div>
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Nom</TableHead>
                                        <TableHead>Cursus</TableHead>
                                        <TableHead>Filière</TableHead>
                                        <TableHead>Groupe</TableHead>
                                        <TableHead>Année</TableHead>
                                        <TableHead>Semestres</TableHead>
                                        <TableHead>Version</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {templates.map((template) => {
                                        const hasS1 = template.semesters.some(s => s.semester === 1);
                                        const hasS2 = template.semesters.some(s => s.semester === 2);
                                        const s1 = template.semesters.find(s => s.semester === 1);
                                        const s2 = template.semesters.find(s => s.semester === 2);

                                        return (
                                            <TableRow key={template._id}>
                                                <TableCell className="font-medium">{template.name}</TableCell>
                                                <TableCell>
                                                    <Badge variant="outline">{template.cursus}</Badge>
                                                </TableCell>
                                                <TableCell>
                                                    <Badge variant="secondary">{template.filiere}</Badge>
                                                </TableCell>
                                                <TableCell>
                                                    <Badge variant="secondary">{template.groupe}</Badge>
                                                </TableCell>
                                                <TableCell>{template.academicYear}</TableCell>
                                                <TableCell>
                                                    <div className="flex flex-wrap gap-2">
                                                        {hasS1 ? (
                                                            (() => {
                                                                const yearAutoLocked = isAcademicYearLocked(template.academicYear);
                                                                const locked = Boolean(s1?.locked) || yearAutoLocked;
                                                                const busy = lockingKey === `${template._id}:1`;
                                                                return (
                                                                    <button
                                                                        type="button"
                                                                        disabled={busy || yearAutoLocked}
                                                                        onClick={() => handleToggleSemesterLock(template._id, 1, !s1?.locked)}
                                                                        title={
                                                                            yearAutoLocked
                                                                                ? "Année passée (verrouillée automatiquement pour les délégués)"
                                                                                : s1?.locked
                                                                                ? "Verrouillé pour les délégués — cliquer pour déverrouiller"
                                                                                : "Ouvert aux délégués — cliquer pour verrouiller"
                                                                        }
                                                                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium text-white transition-opacity cursor-pointer disabled:cursor-not-allowed disabled:opacity-75 ${
                                                                            locked ? "bg-amber-600 hover:bg-amber-700" : "bg-green-600 hover:bg-green-700"
                                                                        }`}
                                                                    >
                                                                        {locked ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
                                                                        {getDisplaySemesterShortLabel(template.filiere, 1)} ({s1?.ues.length} UEs)
                                                                    </button>
                                                                );
                                                            })()
                                                        ) : (
                                                            <Badge variant="outline" className="text-muted-foreground">
                                                                {getDisplaySemesterShortLabel(template.filiere, 1)} ✕
                                                            </Badge>
                                                        )}
                                                        {hasS2 ? (
                                                            (() => {
                                                                const yearAutoLocked = isAcademicYearLocked(template.academicYear);
                                                                const locked = Boolean(s2?.locked) || yearAutoLocked;
                                                                const busy = lockingKey === `${template._id}:2`;
                                                                return (
                                                                    <button
                                                                        type="button"
                                                                        disabled={busy || yearAutoLocked}
                                                                        onClick={() => handleToggleSemesterLock(template._id, 2, !s2?.locked)}
                                                                        title={
                                                                            yearAutoLocked
                                                                                ? "Année passée (verrouillée automatiquement pour les délégués)"
                                                                                : s2?.locked
                                                                                ? "Verrouillé pour les délégués — cliquer pour déverrouiller"
                                                                                : "Ouvert aux délégués — cliquer pour verrouiller"
                                                                        }
                                                                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium text-white transition-opacity cursor-pointer disabled:cursor-not-allowed disabled:opacity-75 ${
                                                                            locked ? "bg-amber-600 hover:bg-amber-700" : "bg-blue-600 hover:bg-blue-700"
                                                                        }`}
                                                                    >
                                                                        {locked ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
                                                                        {getDisplaySemesterShortLabel(template.filiere, 2)} ({s2?.ues.length} UEs)
                                                                    </button>
                                                                );
                                                            })()
                                                        ) : (
                                                            <Badge variant="outline" className="text-muted-foreground">
                                                                {getDisplaySemesterShortLabel(template.filiere, 2)} ✕
                                                            </Badge>
                                                        )}
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    <Badge variant="outline">v{template.version}</Badge>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <div className="flex justify-end gap-2">
                                                        <Link href={`/admin/year-templates/edit/${template._id}`}>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                title="Modifier"
                                                                className={"cursor-pointer"}
                                                            >
                                                                <Pencil className="h-4 w-4" />
                                                            </Button>
                                                        </Link>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            title="Supprimer"
                                                            className={"cursor-pointer"}
                                                            onClick={() => handleDeleteTemplate(template._id, template.name)}
                                                        >
                                                            <Trash2 className="h-4 w-4 text-destructive" />
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        )}
                    </CardContent>
                </Card>

                {/* Stats */}
                {templates.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
                        <Card>
                            <CardContent className="p-6">
                                <div className="flex items-center gap-4">
                                    <Calendar className="h-10 w-10 text-primary" />
                                    <div>
                                        <p className="text-sm text-muted-foreground">Total Templates</p>
                                        <p className="text-3xl font-bold">{templates.length}</p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardContent className="p-6">
                                <div className="flex items-center gap-4">
                                    <BookOpen className="h-10 w-10 text-green-500" />
                                    <div>
                                        <p className="text-sm text-muted-foreground">Avec S1</p>
                                        <p className="text-3xl font-bold">
                                            {templates.filter(t => t.semesters.some(s => s.semester === 1)).length}
                                        </p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardContent className="p-6">
                                <div className="flex items-center gap-4">
                                    <BookOpen className="h-10 w-10 text-blue-500" />
                                    <div>
                                        <p className="text-sm text-muted-foreground">Avec S2</p>
                                        <p className="text-3xl font-bold">
                                            {templates.filter(t => t.semesters.some(s => s.semester === 2)).length}
                                        </p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                )}
            </div>
        </div>
    );
}
