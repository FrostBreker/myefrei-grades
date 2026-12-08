"use client";

import { useCallback, useEffect, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Loader2, PlusCircle, Send } from "lucide-react";
import { Cursus } from "@lib/grades/types";
import { GovernanceRequest } from "@lib/governance/types";
import { getCurrentAcademicYear } from "@lib/grades/utils";
import { toast } from "@components/ui/ToastProvider";

interface RequestNewPathDialogProps {
    triggerLabel?: string;
    triggerVariant?: "outline" | "ghost" | "link" | "secondary" | "default";
    triggerSize?: "sm" | "default";
    onSubmitted?: () => void;
}

export default function RequestNewPathDialog({
    triggerLabel = "Mon parcours n'existe pas ? Demander son ajout",
    triggerVariant = "outline",
    triggerSize = "sm",
    onSubmitted,
}: RequestNewPathDialogProps) {
    const [open, setOpen] = useState(false);
    const [cursus, setCursus] = useState<Cursus>("PGE");
    const [filiere, setFiliere] = useState("");
    const [groupe, setGroupe] = useState("");
    const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear());
    const [branchesText, setBranchesText] = useState("A, B");
    const [syllabusNotes, setSyllabusNotes] = useState("");
    const [volunteerAsDelegate, setVolunteerAsDelegate] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const [myRequests, setMyRequests] = useState<GovernanceRequest[]>([]);
    const [loadingMine, setLoadingMine] = useState(false);

    const loadMyPathRequests = useCallback(async () => {
        try {
            const res = await fetch("/api/governance/requests?mine=true&type=path_request");
            const data = await res.json();
            if (data.success) {
                setMyRequests(data.requests || []);
            }
        } catch {
            // ignore
        } finally {
            setLoadingMine(false);
        }
    }, []);

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        const run = async () => {
            if (!cancelled) await loadMyPathRequests();
        };
        void run();
        return () => {
            cancelled = true;
        };
    }, [open, loadMyPathRequests]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!filiere.trim() || !groupe.trim() || !academicYear.trim()) {
            toast.error("Veuillez renseigner la filière, le groupe et l'année académique");
            return;
        }
        setSubmitting(true);
        try {
            const branches = branchesText
                .split(/[,;]+/)
                .map((b) => b.trim().toUpperCase())
                .filter(Boolean);

            const res = await fetch("/api/governance/requests", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    type: "path_request",
                    cursus,
                    filiere: filiere.trim().toUpperCase(),
                    groupe: groupe.trim().toUpperCase(),
                    academicYear: academicYear.trim(),
                    branches,
                    syllabusNotes: syllabusNotes.trim(),
                    reason: syllabusNotes.trim(),
                    volunteerAsDelegate,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de l'envoi de la demande");
                return;
            }
            toast.success("Demande d'ajout de parcours envoyée aux administrateurs !");
            setFiliere("");
            setGroupe("");
            setSyllabusNotes("");
            setVolunteerAsDelegate(false);
            await loadMyPathRequests();
            onSubmitted?.();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant={triggerVariant} size={triggerSize} className="cursor-pointer gap-1.5">
                    <PlusCircle className="h-4 w-4" />
                    {triggerLabel}
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Demander l&apos;ajout d&apos;un parcours</DialogTitle>
                    <DialogDescription>
                        Votre promo, filière (ex. PEX, I1, M1...) ou année n&apos;est pas encore disponible ? Soumettez une demande et nous l&apos;ajouterons rapidement.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className="text-xs font-medium">Cursus</label>
                            <Select value={cursus} onValueChange={(v) => setCursus(v as Cursus)}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="PGE">PGE (Programme Grande École)</SelectItem>
                                    <SelectItem value="PEX">PEX (Programmes Experts)</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs font-medium">Année académique</label>
                            <Input
                                value={academicYear}
                                onChange={(e) => setAcademicYear(e.target.value)}
                                placeholder="2026-2027"
                                required
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className="text-xs font-medium">Filière / Promo</label>
                            <Input
                                value={filiere}
                                onChange={(e) => setFiliere(e.target.value)}
                                placeholder="ex: P1, P2, I1, B1, M1..."
                                required
                            />
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs font-medium">Groupe</label>
                            <Input
                                value={groupe}
                                onChange={(e) => setGroupe(e.target.value)}
                                placeholder="ex: SC1, PLUS1, DEV1..."
                                required
                            />
                        </div>
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs font-medium">Classes / Branches (optionnel)</label>
                        <Input
                            value={branchesText}
                            onChange={(e) => setBranchesText(e.target.value)}
                            placeholder="ex: A, B, C"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs font-medium">Infos / Maquette / Commentaire (optionnel)</label>
                        <textarea
                            value={syllabusNotes}
                            onChange={(e) => setSyllabusNotes(e.target.value)}
                            rows={3}
                            placeholder="Précisez les modules ou toute info utile pour créer votre parcours..."
                            className="w-full rounded-md border bg-background p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                    </div>

                    <div className="flex items-start gap-2.5 rounded-md border p-3 bg-muted/30">
                        <Checkbox
                            id="volunteer-delegate"
                            checked={volunteerAsDelegate}
                            onCheckedChange={(checked) => setVolunteerAsDelegate(Boolean(checked))}
                            className="mt-0.5"
                        />
                        <label htmlFor="volunteer-delegate" className="text-xs leading-relaxed cursor-pointer">
                            <strong>Je me porte volontaire pour être Délégué titulaire (Chef de promo)</strong> de ce parcours et aider à configurer les maquettes et nommer les autres délégués.
                        </label>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setOpen(false)}
                            className="cursor-pointer"
                        >
                            Fermer
                        </Button>
                        <Button type="submit" disabled={submitting} className="cursor-pointer">
                            {submitting ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                            ) : (
                                <Send className="h-4 w-4 mr-1.5" />
                            )}
                            Envoyer la demande
                        </Button>
                    </div>
                </form>

                {/* User's previous path requests */}
                {(loadingMine || myRequests.length > 0) && (
                    <div className="pt-4 border-t space-y-2">
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                            Mes demandes précédentes
                        </p>
                        {loadingMine ? (
                            <div className="flex justify-center py-3">
                                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {myRequests.map((req) => (
                                    <div key={req._id} className="rounded border p-2.5 text-xs space-y-1">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-medium">
                                                {req.scope.cursus} {req.scope.filiere} {req.scope.groupe} ({req.scope.academicYear})
                                            </span>
                                            <Badge
                                                variant={
                                                    req.status === "approved"
                                                        ? "default"
                                                        : req.status === "rejected"
                                                        ? "destructive"
                                                        : "secondary"
                                                }
                                                className="text-[10px]"
                                            >
                                                {req.status === "pending"
                                                    ? "En attente"
                                                    : req.status === "approved"
                                                    ? "Approuvée"
                                                    : "Refusée"}
                                            </Badge>
                                        </div>
                                        {req.reviewNote && (
                                            <p className="text-muted-foreground">Admin : {req.reviewNote}</p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
