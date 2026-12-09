"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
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
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    AlertTriangle,
    Ban,
    CheckCircle2,
    Flag,
    Loader2,
    Lock,
    RotateCcw,
    Search,
} from "lucide-react";
import { PromoScope } from "@lib/governance/types";
import { UserRankingStatus } from "@lib/user/types";
import { getDisplaySemesterShortLabel } from "@lib/grades/utils";
import { invalidateGovernanceAccessCache } from "@lib/hooks/useGovernanceAccess";
import { toast } from "@components/ui/ToastProvider";

interface ModerationItem {
    semesterId: string;
    userId: string;
    firstName: string;
    lastName: string;
    email: string;
    studentNumber: string;
    nameInStats?: boolean;
    cursus: string;
    filiere: string;
    groupe: string;
    semester: number;
    academicYear: string;
    average: number;
    reliabilityStatus: string;
    rankingStatus: UserRankingStatus;
    moderationNote: string;
    completionRate: number;
    anomalyScore: number;
    filledActiveGrades: number;
    totalActiveGrades: number;
    minRequiredGrades: number;
    flags: string[];
    openReportsCount: number;
    reportReasons: string[];
}

const QUICK_EXCLUDE_REASONS = [
    "Notes non sorties sur MyEFREI",
    "Moyenne incohérente / impossible",
    "Fausses notes / troll",
    "Notes d'un autre groupe ou semestre",
];

type ModerationFilter = "attention" | "reported" | "flagged" | "verified" | "excluded" | "all";

export default function DelegateModerationTab({
    promoScopes,
    isAdmin,
}: {
    promoScopes: PromoScope[];
    isAdmin: boolean;
}) {
    const [selectedPromoKey, setSelectedPromoKey] = useState(
        promoScopes[0]
            ? `${promoScopes[0].academicYear}::${promoScopes[0].cursus}::${promoScopes[0].filiere}`
            : ""
    );
    const [items, setItems] = useState<ModerationItem[]>([]);
    const [summary, setSummary] = useState({
        total: 0,
        eligible: 0,
        incomplete: 0,
        flagged: 0,
        reported: 0,
        excluded: 0,
        verified: 0,
    });
    const [privacyRestricted, setPrivacyRestricted] = useState(!isAdmin);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState<ModerationFilter>("attention");
    const [search, setSearch] = useState("");
    const [busyUserId, setBusyUserId] = useState<string | null>(null);

    // Exclude Dialog state (replaces window.prompt)
    const [excludeTarget, setExcludeTarget] = useState<ModerationItem | null>(null);
    const [excludeNote, setExcludeNote] = useState("");

    const activePromo = useMemo(() => {
        return promoScopes.find(
            (p) => `${p.academicYear}::${p.cursus}::${p.filiere}` === selectedPromoKey
        );
    }, [promoScopes, selectedPromoKey]);

    const loadModeration = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (activePromo) {
                params.set("academicYear", activePromo.academicYear);
                params.set("cursus", activePromo.cursus);
                params.set("filiere", activePromo.filiere);
            } else if (!isAdmin) {
                setItems([]);
                setLoading(false);
                return;
            }
            const res = await fetch(`/api/governance/moderation?${params.toString()}`);
            const data = await res.json();
            if (data.success) {
                setItems(data.items || []);
                if (data.summary) setSummary(data.summary);
                setPrivacyRestricted(Boolean(data.privacyRestricted));
            }
        } catch {
            toast.error("Erreur lors du chargement de la modération");
        } finally {
            setLoading(false);
        }
    }, [activePromo, isAdmin]);

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            if (!cancelled) await loadModeration();
        };
        void run();
        return () => {
            cancelled = true;
        };
    }, [loadModeration]);

    const submitModeration = async (
        item: ModerationItem,
        status: UserRankingStatus,
        note: string
    ) => {
        setBusyUserId(item.userId);
        try {
            const res = await fetch("/api/governance/moderation", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    userId: item.userId,
                    rankingStatus: status,
                    moderationNote: note,
                    scope: {
                        academicYear: item.academicYear,
                        cursus: item.cursus,
                        filiere: item.filiere,
                    },
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de la modération");
                return;
            }
            toast.success(
                status === "verified"
                    ? "Profil marqué comme vérifié"
                    : status === "excluded"
                    ? "Profil exclu du classement"
                    : "Statut réinitialisé"
            );
            invalidateGovernanceAccessCache();
            await loadModeration();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setBusyUserId(null);
        }
    };

    const openExcludeDialog = (item: ModerationItem) => {
        setExcludeTarget(item);
        setExcludeNote(item.moderationNote || "");
    };

    const confirmExclude = async () => {
        if (!excludeTarget) return;
        const target = excludeTarget;
        const note = excludeNote.trim() || "Notes incohérentes / signalées";
        setExcludeTarget(null);
        await submitModeration(target, "excluded", note);
    };

    const filteredItems = useMemo(() => {
        return items.filter((item) => {
            if (filter === "attention") {
                if (item.openReportsCount === 0 && item.reliabilityStatus !== "flagged") {
                    return false;
                }
            } else if (filter === "reported" && item.openReportsCount === 0) {
                return false;
            } else if (filter === "flagged" && item.reliabilityStatus !== "flagged") {
                return false;
            } else if (filter === "excluded" && item.rankingStatus !== "excluded") {
                return false;
            } else if (filter === "verified" && item.rankingStatus !== "verified") {
                return false;
            }

            if (search.trim()) {
                const q = search.trim().toLowerCase();
                const hay =
                    `${item.firstName} ${item.lastName} ${item.email} ${item.studentNumber} ${item.groupe}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [items, filter, search]);

    return (
        <div className="space-y-4">
            {/* Privacy-First notice for non-admin delegates */}
            {privacyRestricted && (
                <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 px-3.5 py-2.5 text-xs text-muted-foreground flex items-start gap-2">
                    <Lock className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
                    <p>
                        <strong className="text-foreground">Mode Confidentialité actif :</strong> seuls les profils
                        signalés par des étudiants, détectés comme anomalies anti-triche ou déjà modérés sont affichés ici.
                        Les notes et identités des étudiants sains ({summary.eligible} éligibles, {summary.incomplete}{" "}
                        incomplets) restent privées.
                    </p>
                </div>
            )}

            {/* KPI summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Card
                    className="cursor-pointer hover:border-destructive/50 transition-colors"
                    onClick={() => setFilter("reported")}
                >
                    <CardContent className="p-3.5">
                        <p className="text-xs text-muted-foreground">Signalés par étudiants</p>
                        <p className="text-2xl font-bold text-destructive">{summary.reported}</p>
                    </CardContent>
                </Card>
                <Card
                    className="cursor-pointer hover:border-amber-500/50 transition-colors"
                    onClick={() => setFilter("flagged")}
                >
                    <CardContent className="p-3.5">
                        <p className="text-xs text-muted-foreground">Anomalies anti-triche</p>
                        <p className="text-2xl font-bold text-amber-600">{summary.flagged}</p>
                    </CardContent>
                </Card>
                <Card
                    className="cursor-pointer hover:border-emerald-500/50 transition-colors"
                    onClick={() => setFilter("verified")}
                >
                    <CardContent className="p-3.5">
                        <p className="text-xs text-muted-foreground">Vérifiés</p>
                        <p className="text-2xl font-bold text-emerald-600">{summary.verified}</p>
                    </CardContent>
                </Card>
                <Card
                    className="cursor-pointer hover:border-primary/50 transition-colors"
                    onClick={() => setFilter("excluded")}
                >
                    <CardContent className="p-3.5">
                        <p className="text-xs text-muted-foreground">Exclus</p>
                        <p className="text-2xl font-bold">{summary.excluded}</p>
                    </CardContent>
                </Card>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-3 items-center">
                {promoScopes.length > 0 && (
                    <Select value={selectedPromoKey} onValueChange={setSelectedPromoKey}>
                        <SelectTrigger className="w-56">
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

                <Select value={filter} onValueChange={(v) => setFilter(v as ModerationFilter)}>
                    <SelectTrigger className="w-56">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="attention">À vérifier (Signalés & Anomalies)</SelectItem>
                        <SelectItem value="reported">Signalés ({summary.reported})</SelectItem>
                        <SelectItem value="flagged">Anomalies anti-triche ({summary.flagged})</SelectItem>
                        <SelectItem value="verified">Vérifiés ({summary.verified})</SelectItem>
                        <SelectItem value="excluded">Exclus ({summary.excluded})</SelectItem>
                        {isAdmin && <SelectItem value="all">Tous ({items.length})</SelectItem>}
                    </SelectContent>
                </Select>

                <div className="relative flex-1 min-w-48">
                    <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                    <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Filtrer par nom, email, groupe..."
                        className="pl-9"
                    />
                </div>
            </div>

            {loading ? (
                <div className="flex justify-center py-10">
                    <Loader2 className="h-7 w-7 animate-spin text-primary" />
                </div>
            ) : filteredItems.length === 0 ? (
                <Card>
                    <CardContent className="py-10 text-center text-muted-foreground text-sm">
                        Aucun profil à afficher pour ce filtre. Tout semble sain sur cette promo !
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-2.5">
                    {filteredItems.map((item) => (
                        <Card key={item.semesterId} className="border">
                            <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-semibold text-sm">
                                            {item.firstName || item.lastName
                                                ? `${item.firstName} ${item.lastName}`.trim()
                                                : item.email}
                                        </span>
                                        <Badge variant="outline" className="text-xs">
                                            {item.groupe} ·{" "}
                                            {getDisplaySemesterShortLabel(item.filiere, item.semester)}
                                        </Badge>
                                        <Badge variant="secondary" className="text-xs font-mono">
                                            {item.average.toFixed(2)}/20
                                        </Badge>
                                        <Badge variant="outline" className="text-xs font-mono">
                                            {item.filledActiveGrades}/{item.totalActiveGrades} notes actives (min{" "}
                                            {item.minRequiredGrades}) · {item.completionRate}%
                                        </Badge>
                                        {item.anomalyScore > 0 && (
                                            <Badge
                                                variant={item.anomalyScore >= 50 ? "destructive" : "secondary"}
                                                className="text-xs font-mono"
                                            >
                                                Score anomalie : {item.anomalyScore}/100
                                            </Badge>
                                        )}
                                        {item.openReportsCount > 0 && (
                                            <Badge variant="destructive" className="text-xs gap-1">
                                                <Flag className="h-3 w-3" />
                                                {item.openReportsCount} signalement(s)
                                            </Badge>
                                        )}
                                        {item.rankingStatus === "verified" && (
                                            <Badge className="bg-emerald-600 text-white text-xs">Vérifié</Badge>
                                        )}
                                        {item.rankingStatus === "excluded" && (
                                            <Badge variant="destructive" className="text-xs">
                                                Exclu
                                            </Badge>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        {item.email}
                                        {item.studentNumber ? ` · N° ${item.studentNumber}` : ""}
                                    </p>
                                    {item.flags.length > 0 && (
                                        <p className="text-xs text-amber-600 flex items-center gap-1">
                                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                            {item.flags.join(" · ")}
                                        </p>
                                    )}
                                    {item.reportReasons.length > 0 && (
                                        <p className="text-xs text-destructive">
                                            Motifs signalés : {item.reportReasons.join(" / ")}
                                        </p>
                                    )}
                                    {item.moderationNote && (
                                        <p className="text-xs text-muted-foreground italic">
                                            Note de modération : {item.moderationNote}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-wrap gap-2 shrink-0">
                                    <Button
                                        size="sm"
                                        variant={item.rankingStatus === "verified" ? "default" : "outline"}
                                        disabled={busyUserId === item.userId}
                                        onClick={() => submitModeration(item, "verified", item.moderationNote)}
                                        className="cursor-pointer"
                                    >
                                        <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-500" />
                                        Vérifier
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant={item.rankingStatus === "excluded" ? "destructive" : "outline"}
                                        disabled={busyUserId === item.userId}
                                        onClick={() => openExcludeDialog(item)}
                                        className="cursor-pointer"
                                    >
                                        <Ban className="h-3.5 w-3.5 mr-1" />
                                        Exclure
                                    </Button>
                                    {item.rankingStatus !== "normal" && (
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            disabled={busyUserId === item.userId}
                                            onClick={() => submitModeration(item, "normal", "")}
                                            className="cursor-pointer"
                                            title="Rétablir le statut normal"
                                        >
                                            <RotateCcw className="h-3.5 w-3.5" />
                                        </Button>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            {/* Exclude Reason Dialog */}
            <Dialog open={Boolean(excludeTarget)} onOpenChange={(open) => !open && setExcludeTarget(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Exclure du classement</DialogTitle>
                        <DialogDescription>
                            {excludeTarget
                                ? `Précisez le motif d'exclusion pour ${
                                      excludeTarget.firstName || excludeTarget.lastName
                                          ? `${excludeTarget.firstName} ${excludeTarget.lastName}`.trim()
                                          : excludeTarget.email
                                  } (${excludeTarget.average.toFixed(2)}/20).`
                                : ""}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3 py-2">
                        <div className="flex flex-wrap gap-1.5">
                            {QUICK_EXCLUDE_REASONS.map((preset) => (
                                <Button
                                    key={preset}
                                    type="button"
                                    size="sm"
                                    variant={excludeNote === preset ? "default" : "outline"}
                                    className="h-7 text-xs cursor-pointer"
                                    onClick={() => setExcludeNote(preset)}
                                >
                                    {preset}
                                </Button>
                            ))}
                        </div>
                        <Input
                            value={excludeNote}
                            onChange={(e) => setExcludeNote(e.target.value)}
                            placeholder="Motif personnalisé (optionnel)..."
                            maxLength={300}
                        />
                    </div>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setExcludeTarget(null)}
                            className="cursor-pointer"
                        >
                            Annuler
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={confirmExclude}
                            className="cursor-pointer"
                        >
                            Confirmer l&apos;exclusion
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
