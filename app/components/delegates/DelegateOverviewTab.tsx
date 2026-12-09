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
import {
    Activity,
    AlertTriangle,
    CheckCircle2,
    Clock,
    FileEdit,
    History,
    Loader2,
    MessageSquareWarning,
    ShieldAlert,
    UserCheck,
    Users,
    XCircle,
} from "lucide-react";
import {
    GovernanceAuditLog,
    GroupScope,
    PromoScope,
    TemplateFeedbackCategory,
    TemplateFeedbackTicket,
} from "@lib/governance/types";
import { getDisplaySemesterLabel } from "@lib/grades/utils";
import { invalidateGovernanceAccessCache } from "@lib/hooks/useGovernanceAccess";
import { toast } from "@components/ui/ToastProvider";

interface OverviewGroupStat {
    templateId: string;
    groupe: string;
    version: number;
    activeStudents: number;
    eligibleStudents: number;
    eligiblePercent: number;
    hasPrimary: boolean;
    hasDeputy: boolean;
}

interface ActiveGradeTrackItem {
    key: string;
    ueCode: string;
    ueName: string;
    moduleCode: string;
    moduleName: string;
    gradeName: string;
    gradeType: string;
    filledCount: number;
    totalCount: number;
    fillPercent: number;
    isActive: boolean;
}

interface OverviewKpis {
    totalStudents: number;
    eligibleCount: number;
    eligiblePercent: number;
    activeGradesCount: number;
    minRequiredGrades: number;
    flaggedCount: number;
    vacantPrimaryCount: number;
    vacantDeputyCount: number;
    openFeedbackCount: number;
    openReportsCount: number;
    pendingAppsCount: number;
}

interface DelegateOverviewTabProps {
    promoScopes: PromoScope[];
    groupScopes: GroupScope[];
    isAdmin: boolean;
    isPromoLeadAny: boolean;
    onNavigateTab: (tab: string) => void;
}

const CATEGORY_LABELS: Record<TemplateFeedbackCategory, string> = {
    missing_eval: "Évaluation manquante",
    wrong_coef: "Mauvais coef / ECTS",
    wrong_module: "Module en trop / branche",
    other: "Autre",
};

export default function DelegateOverviewTab({
    promoScopes,
    groupScopes,
    isAdmin,
    isPromoLeadAny,
    onNavigateTab,
}: DelegateOverviewTabProps) {
    const initialPromos = useMemo(() => {
        const map = new Map<string, PromoScope>();
        for (const p of promoScopes) {
            map.set(`${p.academicYear}::${p.cursus}::${p.filiere}`, p);
        }
        for (const g of groupScopes) {
            map.set(`${g.academicYear}::${g.cursus}::${g.filiere}`, {
                academicYear: g.academicYear,
                cursus: g.cursus,
                filiere: g.filiere,
            });
        }
        return Array.from(map.values());
    }, [promoScopes, groupScopes]);

    const [selectedPromoKey, setSelectedPromoKey] = useState(
        initialPromos[0]
            ? `${initialPromos[0].academicYear}::${initialPromos[0].cursus}::${initialPromos[0].filiere}`
            : ""
    );
    const [semesterNum, setSemesterNum] = useState<1 | 2>(1);
    const [loading, setLoading] = useState(true);
    const [kpis, setKpis] = useState<OverviewKpis | null>(null);
    const [groups, setGroups] = useState<OverviewGroupStat[]>([]);
    const [tracker, setTracker] = useState<ActiveGradeTrackItem[]>([]);
    const [trackerScopeLabel, setTrackerScopeLabel] = useState("");
    const [activePromo, setActivePromo] = useState<PromoScope | null>(initialPromos[0] ?? null);

    // Feedback tickets
    const [tickets, setTickets] = useState<TemplateFeedbackTicket[]>([]);
    const [ticketFilter, setTicketFilter] = useState<"open" | "all">("open");
    const [resolvingTicketId, setResolvingTicketId] = useState<string | null>(null);
    const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

    // Audit logs
    const [auditLogs, setAuditLogs] = useState<GovernanceAuditLog[]>([]);
    const [loadingAudit, setLoadingAudit] = useState(false);

    const chosenPromo = useMemo(() => {
        return (
            initialPromos.find(
                (p) => `${p.academicYear}::${p.cursus}::${p.filiere}` === selectedPromoKey
            ) ?? null
        );
    }, [initialPromos, selectedPromoKey]);

    const loadOverview = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ semester: String(semesterNum) });
            if (chosenPromo) {
                params.set("academicYear", chosenPromo.academicYear);
                params.set("cursus", chosenPromo.cursus);
                params.set("filiere", chosenPromo.filiere);
            }
            const res = await fetch(`/api/governance/overview?${params.toString()}`);
            const data = await res.json();
            if (data.success) {
                setKpis(data.kpis || null);
                setGroups(data.groups || []);
                setTracker(data.activeGradesTracker || []);
                setTrackerScopeLabel(data.trackerScopeLabel || "");
                setActivePromo(data.promo || chosenPromo);
            }
        } catch {
            toast.error("Erreur lors du chargement de la vue d'ensemble");
        } finally {
            setLoading(false);
        }
    }, [chosenPromo, semesterNum]);

    const loadFeedback = useCallback(async () => {
        try {
            const res = await fetch(`/api/governance/feedback?status=${ticketFilter}`);
            const data = await res.json();
            if (data.success) {
                setTickets(data.tickets || []);
            }
        } catch {
            // ignore
        }
    }, [ticketFilter]);

    const loadAudit = useCallback(async () => {
        if (!isPromoLeadAny && !isAdmin) return;
        const target = chosenPromo ?? activePromo;
        if (!target && !isAdmin) return;
        setLoadingAudit(true);
        try {
            const params = new URLSearchParams({ limit: "25" });
            if (target) {
                params.set("academicYear", target.academicYear);
                params.set("cursus", target.cursus);
                params.set("filiere", target.filiere);
            }
            const res = await fetch(`/api/governance/audit?${params.toString()}`);
            const data = await res.json();
            if (data.success) {
                setAuditLogs(data.logs || []);
            }
        } catch {
            // ignore
        } finally {
            setLoadingAudit(false);
        }
    }, [isPromoLeadAny, isAdmin, chosenPromo, activePromo]);

    useEffect(() => {
        void loadOverview();
    }, [loadOverview]);

    useEffect(() => {
        void loadFeedback();
    }, [loadFeedback]);

    useEffect(() => {
        void loadAudit();
    }, [loadAudit]);

    const handleResolveTicket = async (ticketId: string, status: "resolved" | "dismissed") => {
        setResolvingTicketId(ticketId);
        try {
            const res = await fetch("/api/governance/feedback", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ticketId,
                    status,
                    resolutionNote: resolutionNotes[ticketId] || undefined,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de la mise à jour du ticket");
                return;
            }
            toast.success(status === "resolved" ? "Ticket marqué comme résolu" : "Ticket ignoré");
            invalidateGovernanceAccessCache();
            await Promise.all([loadFeedback(), loadOverview(), loadAudit()]);
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setResolvingTicketId(null);
        }
    };

    const activeTrackerCount = tracker.filter((t) => t.isActive).length;

    return (
        <div className="space-y-6">
            {/* Scope & Semester Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                    {initialPromos.length > 0 && (
                        <Select value={selectedPromoKey} onValueChange={setSelectedPromoKey}>
                            <SelectTrigger className="w-60">
                                <SelectValue placeholder="Choisir une promo..." />
                            </SelectTrigger>
                            <SelectContent>
                                {initialPromos.map((p) => {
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

                    <div className="inline-flex rounded-md border p-0.5 bg-muted/40">
                        {([1, 2] as const).map((sem) => (
                            <button
                                key={sem}
                                type="button"
                                onClick={() => setSemesterNum(sem)}
                                className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                                    semesterNum === sem
                                        ? "bg-background shadow-xs text-foreground"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                {activePromo
                                    ? getDisplaySemesterLabel(activePromo.filiere, sem)
                                    : `Semestre ${sem}`}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex flex-wrap gap-2">
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onNavigateTab("templates")}
                        className="cursor-pointer gap-1.5"
                    >
                        <FileEdit className="h-3.5 w-3.5" />
                        Éditer ma maquette
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onNavigateTab("announcements")}
                        className="cursor-pointer gap-1.5"
                    >
                        <Activity className="h-3.5 w-3.5" />
                        Publier un Flash Info
                    </Button>
                </div>
            </div>

            {loading ? (
                <div className="flex justify-center py-12">
                    <Loader2 className="h-7 w-7 animate-spin text-primary" />
                </div>
            ) : !kpis ? (
                <Card>
                    <CardContent className="py-10 text-center text-muted-foreground text-sm">
                        Aucune donnée de promotion disponible pour le moment.
                    </CardContent>
                </Card>
            ) : (
                <>
                    {/* KPI Cards */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <Card>
                            <CardContent className="p-4">
                                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                                    <Users className="h-3.5 w-3.5 text-primary" />
                                    Étudiants actifs
                                </p>
                                <p className="text-2xl font-bold mt-1">{kpis.totalStudents}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    {kpis.eligibleCount} éligibles au classement ({kpis.eligiblePercent}%)
                                </p>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardContent className="p-4">
                                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                                    <Activity className="h-3.5 w-3.5 text-emerald-500" />
                                    Notes actives détectées
                                </p>
                                <p className="text-2xl font-bold mt-1">{kpis.activeGradesCount}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    Seuil classement : {kpis.minRequiredGrades} notes min.
                                </p>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardContent className="p-4">
                                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                                    <MessageSquareWarning className="h-3.5 w-3.5 text-amber-500" />
                                    À traiter
                                </p>
                                <p className="text-2xl font-bold mt-1">
                                    {kpis.openFeedbackCount + kpis.openReportsCount + kpis.pendingAppsCount}
                                </p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    {kpis.openFeedbackCount} ticket(s) · {kpis.openReportsCount} signalement(s)
                                </p>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardContent className="p-4">
                                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                                    <UserCheck className="h-3.5 w-3.5 text-blue-500" />
                                    Slots délégués vacants
                                </p>
                                <p className="text-2xl font-bold mt-1">
                                    {kpis.vacantPrimaryCount + kpis.vacantDeputyCount}
                                </p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    {kpis.vacantPrimaryCount} titulaire(s) · {kpis.vacantDeputyCount} suppléant(s)
                                </p>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Action Banners if pending items exist */}
                    {(kpis.openReportsCount > 0 || kpis.flaggedCount > 0 || kpis.pendingAppsCount > 0) && (
                        <div className="flex flex-wrap gap-2">
                            {isPromoLeadAny && (kpis.openReportsCount > 0 || kpis.flaggedCount > 0) && (
                                <Button
                                    size="sm"
                                    variant="destructive"
                                    onClick={() => onNavigateTab("moderation")}
                                    className="cursor-pointer gap-1.5"
                                >
                                    <ShieldAlert className="h-4 w-4" />
                                    {kpis.openReportsCount} signalement(s) & {kpis.flaggedCount} anomalie(s) à modérer
                                </Button>
                            )}
                            {isPromoLeadAny && kpis.pendingAppsCount > 0 && (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => onNavigateTab("team")}
                                    className="cursor-pointer gap-1.5"
                                >
                                    <Users className="h-4 w-4" />
                                    {kpis.pendingAppsCount} candidature(s) délégué en attente
                                </Button>
                            )}
                        </div>
                    )}

                    {/* Groups Health Breakdown */}
                    {groups.length > 0 && (
                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base">Santé par groupe</CardTitle>
                                <CardDescription>
                                    Adoption, éligibilité au classement et couverture délégués sur la promotion.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                    {groups.map((g) => (
                                        <div
                                            key={g.templateId}
                                            className="rounded-lg border p-3.5 space-y-2 bg-muted/15"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-semibold text-sm">{g.groupe}</span>
                                                <Badge variant="outline" className="text-[11px]">
                                                    Maquette v{g.version}
                                                </Badge>
                                            </div>
                                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                                <span>{g.activeStudents} étudiant(s)</span>
                                                <span className="font-medium text-foreground">
                                                    {g.eligiblePercent}% éligibles
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                                <div
                                                    className="h-full bg-emerald-500 transition-all"
                                                    style={{ width: `${Math.min(100, g.eligiblePercent)}%` }}
                                                />
                                            </div>
                                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                                                <Badge
                                                    variant={g.hasPrimary ? "secondary" : "outline"}
                                                    className={`text-[10px] ${
                                                        !g.hasPrimary ? "border-amber-500 text-amber-600" : ""
                                                    }`}
                                                >
                                                    {g.hasPrimary ? "Titulaire OK" : "Titulaire vacant"}
                                                </Badge>
                                                <Badge
                                                    variant={g.hasDeputy ? "secondary" : "outline"}
                                                    className={`text-[10px] ${
                                                        !g.hasDeputy ? "border-amber-500 text-amber-600" : ""
                                                    }`}
                                                >
                                                    {g.hasDeputy ? "Suppléant OK" : "Suppléant vacant"}
                                                </Badge>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {/* Two-column layout: Active Grades Tracker + Student Feedback Inbox */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* Active Grades Tracker */}
                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base flex items-center justify-between gap-2">
                                    <span>Tracker des notes actives</span>
                                    <Badge variant="secondary" className="text-xs">
                                        {activeTrackerCount}/{tracker.length} publiées
                                    </Badge>
                                </CardTitle>
                                <CardDescription>
                                    Périmètre : {trackerScopeLabel}. Une évaluation devient « active » dès 25% de remplissage.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                {tracker.length === 0 ? (
                                    <p className="text-sm text-muted-foreground text-center py-6">
                                        Aucune évaluation détectée sur ce semestre.
                                    </p>
                                ) : (
                                    <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                                        {tracker.map((item) => (
                                            <div
                                                key={item.key}
                                                className="rounded-md border p-2.5 space-y-1.5 text-xs"
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <span className="font-mono text-[11px] text-muted-foreground mr-1.5">
                                                            {item.moduleCode}
                                                        </span>
                                                        <span className="font-medium truncate">
                                                            {item.gradeName}
                                                        </span>
                                                        <Badge variant="outline" className="ml-1.5 text-[10px] px-1 py-0">
                                                            {item.gradeType}
                                                        </Badge>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        <span className="font-mono font-semibold">
                                                            {item.fillPercent}%
                                                        </span>
                                                        {item.isActive ? (
                                                            <Badge className="bg-emerald-600 text-white text-[10px] px-1.5 py-0">
                                                                Active
                                                            </Badge>
                                                        ) : (
                                                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                                                En attente
                                                            </Badge>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                                    <div
                                                        className={`h-full transition-all ${
                                                            item.isActive ? "bg-emerald-500" : "bg-amber-400"
                                                        }`}
                                                        style={{ width: `${Math.min(100, item.fillPercent)}%` }}
                                                    />
                                                </div>
                                                <p className="text-[11px] text-muted-foreground">
                                                    {item.moduleName} · {item.filledCount}/{item.totalCount} étudiants saisis
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        {/* Student Template Feedback Inbox */}
                        <Card>
                            <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2">
                                <div>
                                    <CardTitle className="text-base flex items-center gap-2">
                                        <MessageSquareWarning className="h-4 w-4 text-amber-500" />
                                        Retours étudiants sur la maquette
                                    </CardTitle>
                                    <CardDescription>
                                        Évaluations manquantes ou coefficients signalés par les étudiants de votre groupe.
                                    </CardDescription>
                                </div>
                                <Select
                                    value={ticketFilter}
                                    onValueChange={(v) => setTicketFilter(v as "open" | "all")}
                                >
                                    <SelectTrigger className="w-28 h-8 text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="open">Ouverts</SelectItem>
                                        <SelectItem value="all">Tous</SelectItem>
                                    </SelectContent>
                                </Select>
                            </CardHeader>
                            <CardContent>
                                {tickets.length === 0 ? (
                                    <p className="text-sm text-muted-foreground text-center py-8">
                                        Aucun ticket {ticketFilter === "open" ? "ouvert" : ""} pour votre groupe.
                                    </p>
                                ) : (
                                    <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                                        {tickets.map((t) => (
                                            <div key={t._id} className="rounded-lg border p-3 space-y-2 text-xs">
                                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <Badge variant="outline" className="text-[10px]">
                                                            {t.scope.groupe}
                                                            {t.semester ? ` · S${t.semester}` : ""}
                                                        </Badge>
                                                        <Badge variant="secondary" className="text-[10px]">
                                                            {CATEGORY_LABELS[t.category] || t.category}
                                                        </Badge>
                                                    </div>
                                                    <Badge
                                                        variant={
                                                            t.status === "resolved"
                                                                ? "default"
                                                                : t.status === "dismissed"
                                                                ? "secondary"
                                                                : "destructive"
                                                        }
                                                        className="text-[10px]"
                                                    >
                                                        {t.status === "open"
                                                            ? "Ouvert"
                                                            : t.status === "resolved"
                                                            ? "Résolu"
                                                            : "Ignoré"}
                                                    </Badge>
                                                </div>

                                                {t.targetLabel && (
                                                    <p className="font-medium text-foreground">
                                                        Cible : {t.targetLabel}
                                                    </p>
                                                )}
                                                <p className="text-muted-foreground">{t.message}</p>
                                                <p className="text-[11px] text-muted-foreground">
                                                    Par {t.reporterName} ·{" "}
                                                    {new Date(t.createdAt).toLocaleDateString("fr-FR")}
                                                </p>

                                                {t.status === "open" && (
                                                    <div className="pt-1 space-y-2">
                                                        <Input
                                                            value={resolutionNotes[t._id] || ""}
                                                            onChange={(e) =>
                                                                setResolutionNotes((prev) => ({
                                                                    ...prev,
                                                                    [t._id]: e.target.value,
                                                                }))
                                                            }
                                                            placeholder="Note de résolution (optionnel)..."
                                                            className="h-7 text-xs"
                                                        />
                                                        <div className="flex gap-2">
                                                            <Button
                                                                size="sm"
                                                                variant="default"
                                                                className="h-7 text-xs cursor-pointer gap-1"
                                                                disabled={resolvingTicketId === t._id}
                                                                onClick={() => handleResolveTicket(t._id, "resolved")}
                                                            >
                                                                <CheckCircle2 className="h-3.5 w-3.5" />
                                                                Résoudre
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                variant="outline"
                                                                className="h-7 text-xs cursor-pointer gap-1"
                                                                disabled={resolvingTicketId === t._id}
                                                                onClick={() => handleResolveTicket(t._id, "dismissed")}
                                                            >
                                                                <XCircle className="h-3.5 w-3.5" />
                                                                Ignorer
                                                            </Button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </div>

                    {/* Promo Audit Log */}
                    {(isPromoLeadAny || isAdmin) && (
                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base flex items-center gap-2">
                                    <History className="h-4 w-4 text-primary" />
                                    Journal d&apos;activité de la promo
                                </CardTitle>
                                <CardDescription>
                                    Dernières modifications de maquettes, nominations de délégués et décisions de modération.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                {loadingAudit ? (
                                    <div className="flex justify-center py-6">
                                        <Loader2 className="h-5 w-5 animate-spin text-primary" />
                                    </div>
                                ) : auditLogs.length === 0 ? (
                                    <p className="text-sm text-muted-foreground text-center py-6">
                                        Aucune activité récente enregistrée.
                                    </p>
                                ) : (
                                    <div className="divide-y max-h-72 overflow-y-auto">
                                        {auditLogs.map((log) => (
                                            <div
                                                key={log._id}
                                                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                                            >
                                                <div className="space-y-0.5">
                                                    <p className="font-medium text-foreground">{log.summary}</p>
                                                    <p className="text-[11px] text-muted-foreground">
                                                        Par {log.actorEmail}
                                                        {log.scope?.groupe ? ` · ${log.scope.groupe}` : ""}
                                                    </p>
                                                </div>
                                                <span className="text-[11px] text-muted-foreground flex items-center gap-1 shrink-0">
                                                    <Clock className="h-3 w-3" />
                                                    {new Date(log.createdAt).toLocaleString("fr-FR", {
                                                        day: "2-digit",
                                                        month: "2-digit",
                                                        hour: "2-digit",
                                                        minute: "2-digit",
                                                    })}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    )}
                </>
            )}
        </div>
    );
}
