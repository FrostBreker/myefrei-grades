"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
import {
    Crown,
    Loader2,
    Megaphone,
    MessageSquareWarning,
    Send,
    ShieldCheck,
    UserPlus,
} from "lucide-react";
import { Cursus } from "@lib/grades/types";
import { TemplateFeedbackCategory } from "@lib/governance/types";
import { toast } from "@components/ui/ToastProvider";

interface PublicDelegate {
    id: string;
    displayName: string;
    role: "group_delegate" | "group_deputy";
}

interface PublicAnnouncement {
    _id: string;
    targetType: "group" | "promo";
    title: string;
    message: string;
    authorName: string;
    expiresAt: string;
    createdAt: string;
}

export interface GroupDelegatesBannerProps {
    academicYear: string;
    cursus: Cursus;
    filiere: string;
    groupe: string;
    semester?: number;
}

interface PublicDelegatesPayload {
    delegates: PublicDelegate[];
    primaryVacant: boolean;
    templateVersion: number | null;
    announcements: PublicAnnouncement[];
    hasPendingApplication: boolean;
}

const PUBLIC_DELEGATES_CACHE_TTL_MS = 60_000;
const publicDelegatesCache = new Map<string, { data: PublicDelegatesPayload; expiresAt: number }>();

export default function GroupDelegatesBanner({
    academicYear,
    cursus,
    filiere,
    groupe,
    semester = 1,
}: GroupDelegatesBannerProps) {
    const [loading, setLoading] = useState(true);
    const [delegates, setDelegates] = useState<PublicDelegate[]>([]);
    const [primaryVacant, setPrimaryVacant] = useState(false);
    const [templateVersion, setTemplateVersion] = useState<number | null>(null);
    const [announcements, setAnnouncements] = useState<PublicAnnouncement[]>([]);
    const [hasPendingApplication, setHasPendingApplication] = useState(false);

    // Feedback dialog state
    const [feedbackOpen, setFeedbackOpen] = useState(false);
    const [category, setCategory] = useState<TemplateFeedbackCategory>("missing_eval");
    const [moduleName, setModuleName] = useState("");
    const [feedbackMessage, setFeedbackMessage] = useState("");
    const [sendingFeedback, setSendingFeedback] = useState(false);

    // Delegate volunteer dialog state
    const [applyOpen, setApplyOpen] = useState(false);
    const [applyRole, setApplyRole] = useState<"group_delegate" | "group_deputy">("group_delegate");
    const [applyMotivation, setApplyMotivation] = useState("");
    const [sendingApply, setSendingApply] = useState(false);

    const cacheKey = `${academicYear}::${cursus}::${filiere}::${groupe}`;

    const loadPublicData = useCallback(async () => {
        const cached = publicDelegatesCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
            setDelegates(cached.data.delegates);
            setPrimaryVacant(cached.data.primaryVacant);
            setTemplateVersion(cached.data.templateVersion);
            setAnnouncements(cached.data.announcements);
            setHasPendingApplication(cached.data.hasPendingApplication);
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const params = new URLSearchParams({ academicYear, cursus, filiere, groupe });
            const res = await fetch(`/api/governance/public-delegates?${params.toString()}`);
            if (!res.ok) return;
            const data = await res.json();
            if (data.success) {
                const payload: PublicDelegatesPayload = {
                    delegates: data.delegates || [],
                    primaryVacant: Boolean(data.primaryVacant),
                    templateVersion: data.templateVersion ?? null,
                    announcements: data.announcements || [],
                    hasPendingApplication: Boolean(data.hasPendingApplication),
                };
                publicDelegatesCache.set(cacheKey, {
                    data: payload,
                    expiresAt: Date.now() + PUBLIC_DELEGATES_CACHE_TTL_MS,
                });
                setDelegates(payload.delegates);
                setPrimaryVacant(payload.primaryVacant);
                setTemplateVersion(payload.templateVersion);
                setAnnouncements(payload.announcements);
                setHasPendingApplication(payload.hasPendingApplication);
            }
        } catch {
            // silent fail — non-blocking banner
        } finally {
            setLoading(false);
        }
    }, [academicYear, cursus, filiere, groupe, cacheKey]);

    useEffect(() => {
        void loadPublicData();
    }, [loadPublicData]);

    const handleSendFeedback = async () => {
        if (feedbackMessage.trim().length < 5) {
            toast.error("Décris brièvement le problème (au moins 5 caractères)");
            return;
        }
        setSendingFeedback(true);
        try {
            const res = await fetch("/api/governance/feedback", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    academicYear,
                    cursus,
                    filiere,
                    groupe,
                    semester,
                    category,
                    moduleName: moduleName.trim() || undefined,
                    message: feedbackMessage.trim(),
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de l'envoi");
                return;
            }
            toast.success("Signalement envoyé aux délégués de ton groupe !");
            setFeedbackOpen(false);
            setModuleName("");
            setFeedbackMessage("");
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setSendingFeedback(false);
        }
    };

    const handleApply = async () => {
        setSendingApply(true);
        try {
            const res = await fetch("/api/governance/requests", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    type: "delegate_application",
                    academicYear,
                    cursus,
                    filiere,
                    groupe,
                    requestedRole: applyRole,
                    motivation: applyMotivation.trim() || undefined,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de la candidature");
                return;
            }
            toast.success("Candidature transmise au Chef de promo / Admin !");
            setApplyOpen(false);
            setApplyMotivation("");
            setHasPendingApplication(true);
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setSendingApply(false);
        }
    };

    if (loading) return null;

    const primaries = delegates.filter((d) => d.role === "group_delegate");
    const deputies = delegates.filter((d) => d.role === "group_deputy");

    return (
        <div className="space-y-3">
            {/* Active Flash Info Announcements */}
            {announcements.map((a) => (
                <Card key={a._id} className="border-primary/30 bg-primary/5">
                    <CardContent className="p-3.5 flex items-start gap-3">
                        <Megaphone className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold">{a.title}</span>
                                <Badge variant="outline" className="text-[10px]">
                                    {a.targetType === "promo" ? `Flash Promo ${filiere}` : `Flash ${groupe}`}
                                </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground">{a.message}</p>
                            <p className="text-[11px] text-muted-foreground/80">
                                Par {a.authorName} · Expire le{" "}
                                {new Date(a.expiresAt).toLocaleDateString("fr-FR")}
                            </p>
                        </div>
                    </CardContent>
                </Card>
            ))}

            {/* Delegates & Template Feedback bar */}
            <div className="rounded-lg border bg-muted/30 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
                    {delegates.length > 0 ? (
                        <span>
                            Maquette {filiere} {groupe}
                            {templateVersion ? ` (v${templateVersion})` : ""} maintenue par{" "}
                            <strong className="text-foreground">
                                {[
                                    ...primaries.map((d) => `${d.displayName} (Titulaire)`),
                                    ...deputies.map((d) => `${d.displayName} (Suppléant)`),
                                ].join(", ")}
                            </strong>
                        </span>
                    ) : (
                        <span>
                            Aucun délégué assigné sur{" "}
                            <strong className="text-foreground">
                                {filiere} {groupe}
                            </strong>{" "}
                            pour le moment.
                        </span>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {primaryVacant && !hasPendingApplication && (
                        <Button
                            size="sm"
                            variant="secondary"
                            className="h-7 text-xs cursor-pointer gap-1"
                            onClick={() => setApplyOpen(true)}
                        >
                            <UserPlus className="h-3.5 w-3.5" />
                            Se porter volontaire
                        </Button>
                    )}
                    {hasPendingApplication && (
                        <Badge variant="outline" className="text-[11px] gap-1">
                            <Crown className="h-3 w-3 text-amber-500" />
                            Candidature délégué en attente
                        </Badge>
                    )}
                    <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs cursor-pointer gap-1"
                        onClick={() => setFeedbackOpen(true)}
                    >
                        <MessageSquareWarning className="h-3.5 w-3.5" />
                        Signaler erreur maquette
                    </Button>
                </div>
            </div>

            {/* Template Feedback Dialog */}
            <Dialog open={feedbackOpen} onOpenChange={setFeedbackOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Signaler une erreur de maquette</DialogTitle>
                        <DialogDescription>
                            Ton signalement sera transmis directement aux délégués de {filiere} {groupe} ({academicYear}).
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                        <div className="space-y-1">
                            <label className="text-xs font-medium">Type de problème</label>
                            <Select
                                value={category}
                                onValueChange={(v) => setCategory(v as TemplateFeedbackCategory)}
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="missing_eval">Évaluation manquante</SelectItem>
                                    <SelectItem value="wrong_coef">Mauvais coefficient / ECTS</SelectItem>
                                    <SelectItem value="wrong_module">Module en trop / mauvaise classe</SelectItem>
                                    <SelectItem value="other">Autre erreur</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs font-medium">Module / Matière concernée (optionnel)</label>
                            <Input
                                value={moduleName}
                                onChange={(e) => setModuleName(e.target.value)}
                                placeholder="ex: Algèbre, Algorithmique..."
                            />
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs font-medium">Détails</label>
                            <textarea
                                value={feedbackMessage}
                                onChange={(e) => setFeedbackMessage(e.target.value)}
                                rows={3}
                                placeholder="Ex: Le prof a ajouté un CC coef 20% et passé le DE à 50%."
                                className="w-full rounded-md border bg-background p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setFeedbackOpen(false)}
                            className="cursor-pointer"
                        >
                            Annuler
                        </Button>
                        <Button
                            onClick={handleSendFeedback}
                            disabled={sendingFeedback}
                            className="cursor-pointer"
                        >
                            {sendingFeedback ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                            ) : (
                                <Send className="h-4 w-4 mr-1.5" />
                            )}
                            Envoyer
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Volunteer Application Dialog */}
            <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Devenir délégué de {filiere} {groupe}</DialogTitle>
                        <DialogDescription>
                            Aide ta cohorte à garder une maquette à jour et des classements fiables.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                        <div className="space-y-1">
                            <label className="text-xs font-medium">Rôle souhaité</label>
                            <Select
                                value={applyRole}
                                onValueChange={(v) => setApplyRole(v as "group_delegate" | "group_deputy")}
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="group_delegate">Délégué titulaire (Chef de promo)</SelectItem>
                                    <SelectItem value="group_deputy">Délégué suppléant</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs font-medium">Message (optionnel)</label>
                            <textarea
                                value={applyMotivation}
                                onChange={(e) => setApplyMotivation(e.target.value)}
                                rows={3}
                                placeholder="Ex: Je suis délégué élu de ma cohorte et j'ai le syllabus officiel."
                                className="w-full rounded-md border bg-background p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setApplyOpen(false)}
                            className="cursor-pointer"
                        >
                            Annuler
                        </Button>
                        <Button
                            onClick={handleApply}
                            disabled={sendingApply}
                            className="cursor-pointer"
                        >
                            {sendingApply ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                            ) : (
                                <Send className="h-4 w-4 mr-1.5" />
                            )}
                            Postuler
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
