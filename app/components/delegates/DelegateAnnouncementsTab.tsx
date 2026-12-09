"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
import { Clock, Loader2, Megaphone, Send, Trash2 } from "lucide-react";
import {
    AnnouncementTargetType,
    DelegateAnnouncement,
    GroupScope,
    PromoScope,
} from "@lib/governance/types";
import { toast } from "@components/ui/ToastProvider";

interface DelegateAnnouncementsTabProps {
    promoScopes: PromoScope[];
    groupScopes: GroupScope[];
    isAdmin: boolean;
    isPromoLeadAny: boolean;
}

export default function DelegateAnnouncementsTab({
    promoScopes,
    groupScopes,
    isAdmin,
    isPromoLeadAny,
}: DelegateAnnouncementsTabProps) {
    const [announcements, setAnnouncements] = useState<DelegateAnnouncement[]>([]);
    const [loading, setLoading] = useState(true);
    const [includeExpired, setIncludeExpired] = useState(false);

    const canTargetPromo = isPromoLeadAny && promoScopes.length > 0;
    const canTargetGroup = groupScopes.length > 0;

    const [targetType, setTargetType] = useState<AnnouncementTargetType>(
        canTargetGroup ? "group" : "promo"
    );
    const [selectedGroupKey, setSelectedGroupKey] = useState(
        groupScopes[0]
            ? `${groupScopes[0].academicYear}::${groupScopes[0].cursus}::${groupScopes[0].filiere}::${groupScopes[0].groupe}`
            : ""
    );
    const [selectedPromoKey, setSelectedPromoKey] = useState(
        promoScopes[0]
            ? `${promoScopes[0].academicYear}::${promoScopes[0].cursus}::${promoScopes[0].filiere}`
            : ""
    );
    const [title, setTitle] = useState("");
    const [message, setMessage] = useState("");
    const [durationDays, setDurationDays] = useState("7");
    const [submitting, setSubmitting] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const loadAnnouncements = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(
                `/api/governance/announcements?includeExpired=${includeExpired ? "true" : "false"}`
            );
            const data = await res.json();
            if (data.success) {
                setAnnouncements(data.announcements || []);
            }
        } catch {
            toast.error("Erreur lors du chargement des annonces");
        } finally {
            setLoading(false);
        }
    }, [includeExpired]);

    useEffect(() => {
        void loadAnnouncements();
    }, [loadAnnouncements]);

    const selectedGroup = useMemo(
        () =>
            groupScopes.find(
                (g) => `${g.academicYear}::${g.cursus}::${g.filiere}::${g.groupe}` === selectedGroupKey
            ),
        [groupScopes, selectedGroupKey]
    );

    const selectedPromo = useMemo(
        () =>
            promoScopes.find(
                (p) => `${p.academicYear}::${p.cursus}::${p.filiere}` === selectedPromoKey
            ),
        [promoScopes, selectedPromoKey]
    );

    const handlePublish = async () => {
        if (!title.trim() || !message.trim()) {
            toast.error("Renseignez un titre et un message");
            return;
        }
        const scope = targetType === "group" ? selectedGroup : selectedPromo;
        if (!scope) {
            toast.error("Sélectionnez une cible");
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch("/api/governance/announcements", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    targetType,
                    academicYear: scope.academicYear,
                    cursus: scope.cursus,
                    filiere: scope.filiere,
                    groupe: targetType === "group" ? (scope as GroupScope).groupe : undefined,
                    title: title.trim(),
                    message: message.trim(),
                    durationDays: Number(durationDays) || 7,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de la publication");
                return;
            }
            toast.success("Annonce Flash publiée !");
            setTitle("");
            setMessage("");
            await loadAnnouncements();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (id: string) => {
        setDeletingId(id);
        try {
            const res = await fetch(`/api/governance/announcements?id=${encodeURIComponent(id)}`, {
                method: "DELETE",
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Impossible de supprimer l'annonce");
                return;
            }
            toast.success("Annonce supprimée");
            await loadAnnouncements();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                        <Megaphone className="h-5 w-5 text-primary" />
                        Publier un Flash Info
                    </CardTitle>
                    <CardDescription>
                        Épinglez un message court visible sur la page Notes des étudiants de votre groupe ou promo (ex : sortie d&apos;une note sur MyEFREI). Expiration automatique.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <Select
                            value={targetType}
                            onValueChange={(v) => setTargetType(v as AnnouncementTargetType)}
                        >
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {canTargetGroup && (
                                    <SelectItem value="group">Mon groupe uniquement</SelectItem>
                                )}
                                {(canTargetPromo || isAdmin) && (
                                    <SelectItem value="promo">Toute la promo (Chef de promo)</SelectItem>
                                )}
                            </SelectContent>
                        </Select>

                        {targetType === "group" ? (
                            <Select value={selectedGroupKey} onValueChange={setSelectedGroupKey}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Choisir un groupe..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {groupScopes.map((g) => {
                                        const key = `${g.academicYear}::${g.cursus}::${g.filiere}::${g.groupe}`;
                                        return (
                                            <SelectItem key={key} value={key}>
                                                {g.filiere} · {g.groupe} ({g.academicYear})
                                            </SelectItem>
                                        );
                                    })}
                                </SelectContent>
                            </Select>
                        ) : (
                            <Select value={selectedPromoKey} onValueChange={setSelectedPromoKey}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Choisir une promo..." />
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
                        )}

                        <Select value={durationDays} onValueChange={setDurationDays}>
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="3">Expire dans 3 jours</SelectItem>
                                <SelectItem value="7">Expire dans 7 jours</SelectItem>
                                <SelectItem value="14">Expire dans 14 jours</SelectItem>
                                <SelectItem value="30">Expire dans 30 jours</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <Input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Titre court (ex : Notes du DE d'Analyse publiées !)"
                        maxLength={100}
                    />

                    <textarea
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        rows={3}
                        maxLength={400}
                        placeholder="Message pour les étudiants (ex : Pensez à saisir votre note pour débloquer le classement S3 !)"
                        className="w-full rounded-md border bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    />

                    <div className="flex justify-end">
                        <Button
                            onClick={handlePublish}
                            disabled={submitting || (!canTargetGroup && !canTargetPromo)}
                            className="cursor-pointer gap-1.5"
                        >
                            {submitting ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <Send className="h-4 w-4" />
                            )}
                            Publier le Flash Info
                        </Button>
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                    <div>
                        <CardTitle className="text-base">Annonces publiées</CardTitle>
                        <CardDescription>
                            Messages actuellement épinglés sur les pages Notes de votre périmètre.
                        </CardDescription>
                    </div>
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setIncludeExpired((v) => !v)}
                        className="cursor-pointer text-xs"
                    >
                        {includeExpired ? "Masquer expirées" : "Voir expirées"}
                    </Button>
                </CardHeader>
                <CardContent>
                    {loading ? (
                        <div className="flex justify-center py-8">
                            <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        </div>
                    ) : announcements.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-8">
                            Aucune annonce Flash active pour le moment.
                        </p>
                    ) : (
                        <div className="space-y-3">
                            {announcements.map((a) => {
                                const expired = new Date(a.expiresAt) <= new Date();
                                return (
                                    <div
                                        key={a._id}
                                        className={`rounded-lg border p-3.5 flex items-start justify-between gap-3 ${
                                            expired ? "opacity-60 bg-muted/20" : "bg-background"
                                        }`}
                                    >
                                        <div className="space-y-1 min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Badge variant={a.targetType === "promo" ? "default" : "secondary"}>
                                                    {a.targetType === "promo"
                                                        ? `Promo ${a.scope.filiere}`
                                                        : `${a.scope.filiere} · ${a.scope.groupe}`}
                                                </Badge>
                                                <span className="font-semibold text-sm">{a.title}</span>
                                                {expired && (
                                                    <Badge variant="outline" className="text-[10px]">
                                                        Expirée
                                                    </Badge>
                                                )}
                                            </div>
                                            <p className="text-xs text-muted-foreground">{a.message}</p>
                                            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                                                <Clock className="h-3 w-3" />
                                                Par {a.authorName} · expire le{" "}
                                                {new Date(a.expiresAt).toLocaleDateString("fr-FR")}
                                            </p>
                                        </div>

                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-8 w-8 shrink-0 cursor-pointer"
                                            disabled={deletingId === a._id}
                                            onClick={() => handleDelete(a._id)}
                                            title="Supprimer l'annonce"
                                        >
                                            <Trash2 className="h-4 w-4 text-destructive" />
                                        </Button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
