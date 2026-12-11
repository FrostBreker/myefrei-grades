"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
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
    Mail,
    Send,
    Play,
    Pause,
    XCircle,
    RefreshCw,
    Loader2,
    Eye,
    FlaskConical,
    Users,
    CheckCircle2,
    AlertTriangle,
    Clock,
    Search,
    Sparkles,
    History,
} from "lucide-react";
import { toast } from "@components/ui/ToastProvider";
import type { EmailCampaignStatus, EmailCampaignType } from "@lib/email/types";

interface SegmentSampleUser {
    userId: string;
    email: string;
    firstName: string;
    lastName?: string;
    studentNumber?: string;
    previousPath?: { cursus: string; filiere: string; groupe: string; academicYear: string };
    activePath?: { cursus: string; filiere: string; groupe: string; academicYear: string };
}

interface CampaignItem {
    _id: string;
    name: string;
    type: EmailCampaignType;
    status: EmailCampaignStatus;
    academicYear: string;
    semester?: number;
    customMessage?: string;
    dailyLimit: number;
    totalRecipients: number;
    sentCount: number;
    failedCount: number;
    skippedCount: number;
    pendingCount: number;
    createdByEmail: string;
    createdAt: string;
    lastProcessedAt?: string;
    completedAt?: string;
    lastError?: string;
}

interface EmailLogItem {
    _id: string;
    to: string;
    type: string;
    subject: string;
    academicYear?: string;
    isTest: boolean;
    status: "sent" | "failed";
    errorMessage?: string;
    sentAt: string;
}

interface OverviewPayload {
    academicYear: string;
    semester: number;
    quota: {
        sentLast24h: number;
        dailyLimit: number;
        remainingToday: number;
        nextSlotAvailableAt: string | null;
    };
    unsubscribedCount: number;
    availableFilieres: { cursus: string; filiere: string; groupes: string[] }[];
    segments: {
        year_transition: { count: number; sample: SegmentSampleUser[] };
        missing_path: { count: number; sample: SegmentSampleUser[] };
        semester_reminder: { count: number; semester: number; sample: SegmentSampleUser[] };
    };
    campaigns: CampaignItem[];
    recentLogs: EmailLogItem[];
}

interface SearchedUser {
    _id: string;
    email: string;
    firstName?: string;
    lastName?: string;
    studentNumber?: string;
    role?: string;
}

const TYPE_LABELS: Record<EmailCampaignType, string> = {
    year_transition: "Réactivation passage d'année (P1 → P2 / redoublement)",
    missing_path: "Comptes sans parcours (avec n° étudiant)",
    semester_reminder: "Rappel saisie de notes (semestre)",
};

const TYPE_SHORT_LABELS: Record<string, string> = {
    year_transition: "Passage d'année",
    missing_path: "Sans parcours",
    semester_reminder: "Rappel notes",
    verification: "Vérification",
};

function formatDateTime(iso?: string): string {
    if (!iso) return "-";
    return new Date(iso).toLocaleString("fr-FR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

export default function AdminEmailsPage() {
    const [overview, setOverview] = useState<OverviewPayload | null>(null);
    const [loading, setLoading] = useState(true);
    const [semesterFilter, setSemesterFilter] = useState<number>(1);

    // Create campaign form
    const [campaignType, setCampaignType] = useState<EmailCampaignType>("year_transition");
    const [campaignName, setCampaignName] = useState("");
    const [dailyLimit, setDailyLimit] = useState("95");
    const [customMessage, setCustomMessage] = useState("");
    const [confirmLaunchOpen, setConfirmLaunchOpen] = useState(false);
    const [submittingCampaign, setSubmittingCampaign] = useState(false);
    const [processingActionId, setProcessingActionId] = useState<string | null>(null);

    // Test email form
    const [testType, setTestType] = useState<EmailCampaignType>("year_transition");
    const [testSemester, setTestSemester] = useState<number>(1);
    const [testCustomMessage, setTestCustomMessage] = useState("");
    const [userSearchQuery, setUserSearchQuery] = useState("");
    const [searchedUsers, setSearchedUsers] = useState<SearchedUser[]>([]);
    const [searchingUsers, setSearchingUsers] = useState(false);
    const [selectedTestUser, setSelectedTestUser] = useState<SearchedUser | null>(null);
    const [overrideEmail, setOverrideEmail] = useState("");
    const [previewHtml, setPreviewHtml] = useState<string | null>(null);
    const [previewSubject, setPreviewSubject] = useState<string>("");
    const [loadingPreview, setLoadingPreview] = useState(false);
    const [sendingTest, setSendingTest] = useState(false);

    const fetchOverview = useCallback(async (sem: number) => {
        setLoading(true);
        try {
            const res = await fetch(`/api/admin/emails/overview?semester=${sem}`);
            const data = await res.json();
            if (res.ok && data.success) {
                setOverview(data as OverviewPayload);
            } else {
                toast.error(data.error || "Erreur lors du chargement");
            }
        } catch {
            toast.error("Erreur réseau lors du chargement");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const res = await fetch(`/api/admin/emails/overview?semester=${semesterFilter}`);
                const data = await res.json();
                if (!cancelled && res.ok && data.success) {
                    setOverview(data as OverviewPayload);
                } else if (!cancelled) {
                    toast.error(data.error || "Erreur lors du chargement");
                }
            } catch {
                if (!cancelled) {
                    toast.error("Erreur réseau lors du chargement");
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, [semesterFilter]);

    const selectedSegmentCount = overview
        ? overview.segments[campaignType].count
        : 0;
    const selectedSegmentSample = overview
        ? overview.segments[campaignType].sample
        : [];
    const parsedDailyLimit = Math.min(Math.max(Number.parseInt(dailyLimit, 10) || 95, 1), 100);
    const estimatedDays =
        selectedSegmentCount > 0 ? Math.ceil(selectedSegmentCount / parsedDailyLimit) : 0;

    const handleCreateCampaign = async () => {
        setConfirmLaunchOpen(false);
        setSubmittingCampaign(true);
        try {
            const res = await fetch("/api/admin/emails/campaigns", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "create",
                    type: campaignType,
                    name: campaignName.trim() || undefined,
                    academicYear: overview?.academicYear,
                    semester: semesterFilter,
                    dailyLimit: parsedDailyLimit,
                    customMessage: customMessage.trim() || undefined,
                }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                toast.success(
                    "Campagne lancée ! Le premier lot est en cours d'envoi et les suivants partiront automatiquement chaque jour."
                );
                setCampaignName("");
                setCustomMessage("");
                await fetchOverview(semesterFilter);
            } else {
                toast.error(data.error || "Impossible de créer la campagne");
            }
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setSubmittingCampaign(false);
        }
    };

    const handleCampaignAction = async (
        action: "pause" | "resume" | "cancel" | "process_now",
        campaignId?: string
    ) => {
        setProcessingActionId(campaignId || action);
        try {
            const res = await fetch("/api/admin/emails/campaigns", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action, campaignId }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                if (action === "process_now") {
                    const r = data.result;
                    if (r.locked) {
                        toast.info("Un traitement de lot est déjà en cours.");
                    } else {
                        toast.success(
                            `Lot traité : ${r.sent} envoyé(s), ${r.skipped} ignoré(s), ${r.failed} erreur(s).`
                        );
                    }
                } else {
                    toast.success("Statut de la campagne mis à jour.");
                }
                await fetchOverview(semesterFilter);
            } else {
                toast.error(data.error || "Erreur lors de l'action");
            }
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setProcessingActionId(null);
        }
    };

    const handleSearchUsers = async () => {
        const q = userSearchQuery.trim();
        if (!q) {
            setSearchedUsers([]);
            return;
        }
        setSearchingUsers(true);
        try {
            const res = await fetch(
                `/api/admin/users?search=${encodeURIComponent(q)}&limit=10`
            );
            const data = await res.json();
            if (res.ok && Array.isArray(data.users)) {
                setSearchedUsers(data.users);
            } else {
                setSearchedUsers([]);
            }
        } catch {
            toast.error("Erreur lors de la recherche");
        } finally {
            setSearchingUsers(false);
        }
    };

    const handlePreviewOrSendTest = async (mode: "preview" | "send") => {
        if (mode === "preview") setLoadingPreview(true);
        else setSendingTest(true);

        try {
            const res = await fetch("/api/admin/emails/test", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    mode,
                    type: testType,
                    academicYear: overview?.academicYear,
                    semester: testSemester,
                    customMessage: testCustomMessage.trim() || undefined,
                    targetUserId: selectedTestUser?._id,
                    overrideEmail: overrideEmail.trim() || undefined,
                }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                if (mode === "preview") {
                    setPreviewSubject(data.subject);
                    setPreviewHtml(data.html);
                } else {
                    toast.success(`Email de test envoyé à ${data.to} !`);
                    if (data.warning) {
                        toast.info(data.warning);
                    }
                    await fetchOverview(semesterFilter);
                }
            } else {
                toast.error(data.error || "Erreur lors du test");
            }
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setLoadingPreview(false);
            setSendingTest(false);
        }
    };

    const quotaPercent = overview
        ? Math.min(100, Math.round((overview.quota.sentLast24h / overview.quota.dailyLimit) * 100))
        : 0;

    return (
        <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-bold flex items-center gap-2">
                        <Mail className="h-7 w-7 text-primary" />
                        Campagnes Emails &amp; Réactivation
                    </h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        Envoi automatique étalé sur la limite Resend (100/jour) avec Magic Link de connexion directe et désabonnement en 1 clic.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleCampaignAction("process_now")}
                        disabled={processingActionId === "process_now"}
                        className="cursor-pointer"
                    >
                        {processingActionId === "process_now" ? (
                            <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                        ) : (
                            <Play className="h-4 w-4 mr-1.5" />
                        )}
                        Traiter maintenant
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void fetchOverview(semesterFilter)}
                        disabled={loading}
                        className="cursor-pointer"
                    >
                        <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
                        Actualiser
                    </Button>
                </div>
            </div>

            {/* KPI Summary Cards */}
            {overview && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card>
                        <CardContent className="p-4 space-y-2">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>Quota Resend (24h)</span>
                                <Badge variant={overview.quota.remainingToday > 0 ? "secondary" : "destructive"}>
                                    {overview.quota.remainingToday} dispo
                                </Badge>
                            </div>
                            <div className="text-2xl font-bold">
                                {overview.quota.sentLast24h} / {overview.quota.dailyLimit}
                            </div>
                            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                <div
                                    className={`h-full rounded-full transition-all ${
                                        quotaPercent >= 95 ? "bg-red-500" : "bg-primary"
                                    }`}
                                    style={{ width: `${quotaPercent}%` }}
                                />
                            </div>
                            {overview.quota.nextSlotAvailableAt && (
                                <p className="text-[11px] text-muted-foreground">
                                    Prochain créneau : {formatDateTime(overview.quota.nextSlotAvailableAt)}
                                </p>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="p-4 space-y-1">
                            <div className="text-xs text-muted-foreground">
                                Passage d&apos;année ({overview.academicYear})
                            </div>
                            <div className="text-2xl font-bold text-primary">
                                {overview.segments.year_transition.count}
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Anciens parcours sans année {overview.academicYear}
                            </p>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="p-4 space-y-1">
                            <div className="text-xs text-muted-foreground">
                                Sans parcours (n° étudiant OK)
                            </div>
                            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                                {overview.segments.missing_path.count}
                            </div>
                            <p className="text-xs text-muted-foreground">
                                {overview.availableFilieres.length} filières dispos sur {overview.academicYear}
                            </p>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="p-4 space-y-1">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>Rappel S{overview.semester} (0 note)</span>
                                <span className="text-[11px]">{overview.unsubscribedCount} désabonné(s)</span>
                            </div>
                            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                                {overview.segments.semester_reminder.count}
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Étudiants actifs sans note saisie
                            </p>
                        </CardContent>
                    </Card>
                </div>
            )}

            <Tabs defaultValue="campaigns" className="space-y-4">
                <TabsList className="grid w-full max-w-lg grid-cols-3">
                    <TabsTrigger value="campaigns" className="cursor-pointer gap-1.5">
                        <Sparkles className="h-4 w-4" />
                        Campagnes
                    </TabsTrigger>
                    <TabsTrigger value="test" className="cursor-pointer gap-1.5">
                        <FlaskConical className="h-4 w-4" />
                        Tester un email
                    </TabsTrigger>
                    <TabsTrigger value="logs" className="cursor-pointer gap-1.5">
                        <History className="h-4 w-4" />
                        Historique
                    </TabsTrigger>
                </TabsList>

                {/* TAB 1: CAMPAIGNS */}
                <TabsContent value="campaigns" className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Lancer une campagne automatique</CardTitle>
                            <CardDescription>
                                Une fois lancée, la campagne envoie automatiquement jusqu&apos;à la limite journalière chaque jour en arrière-plan jusqu&apos;à épuisement de la file. Les étudiants qui se réactivent d&apos;eux-mêmes entre-temps sont automatiquement ignorés.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label>Type de campagne</Label>
                                    <Select
                                        value={campaignType}
                                        onValueChange={(v) => setCampaignType(v as EmailCampaignType)}
                                    >
                                        <SelectTrigger className="cursor-pointer">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="year_transition" className="cursor-pointer">
                                                {TYPE_LABELS.year_transition}
                                            </SelectItem>
                                            <SelectItem value="missing_path" className="cursor-pointer">
                                                {TYPE_LABELS.missing_path}
                                            </SelectItem>
                                            <SelectItem value="semester_reminder" className="cursor-pointer">
                                                {TYPE_LABELS.semester_reminder}
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-1.5">
                                    <Label>Nom de la campagne (optionnel)</Label>
                                    <Input
                                        value={campaignName}
                                        onChange={(e) => setCampaignName(e.target.value)}
                                        placeholder={`Ex: Rentrée ${overview?.academicYear ?? ""}`}
                                    />
                                </div>

                                {campaignType === "semester_reminder" && (
                                    <div className="space-y-1.5">
                                        <Label>Semestre ciblé</Label>
                                        <Select
                                            value={String(semesterFilter)}
                                            onValueChange={(v) => setSemesterFilter(Number(v))}
                                        >
                                            <SelectTrigger className="cursor-pointer">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="1" className="cursor-pointer">
                                                    Semestre 1 (S1 / S3 / S5…)
                                                </SelectItem>
                                                <SelectItem value="2" className="cursor-pointer">
                                                    Semestre 2 (S2 / S4 / S6…)
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}

                                <div className="space-y-1.5">
                                    <Label>Limite par 24h (max 100 Resend)</Label>
                                    <Input
                                        type="number"
                                        min={1}
                                        max={100}
                                        value={dailyLimit}
                                        onChange={(e) => setDailyLimit(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label>Message personnalisé (optionnel, affiché en encart dans le mail)</Label>
                                <textarea
                                    value={customMessage}
                                    onChange={(e) => setCustomMessage(e.target.value)}
                                    rows={3}
                                    placeholder="Ex: Nouveauté v1.6 : tu peux désormais saisir ABS et ABSEXC, et importer tes notes en 10 secondes !"
                                    className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                                />
                            </div>

                            {/* Audience preview */}
                            <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 text-sm font-medium">
                                        <Users className="h-4 w-4 text-primary" />
                                        <span>
                                            <strong>{selectedSegmentCount}</strong> destinataire{selectedSegmentCount > 1 ? "s" : ""} éligible{selectedSegmentCount > 1 ? "s" : ""}
                                        </span>
                                    </div>
                                    {estimatedDays > 0 && (
                                        <Badge variant="outline" className="gap-1 text-xs">
                                            <Clock className="h-3 w-3" />
                                            Durée estimée : ~{estimatedDays} jour{estimatedDays > 1 ? "s" : ""}
                                        </Badge>
                                    )}
                                </div>
                                {selectedSegmentSample.length > 0 && (
                                    <div className="text-xs text-muted-foreground space-y-1 pt-1">
                                        <p className="font-medium text-foreground">Aperçu des prochains destinataires :</p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {selectedSegmentSample.map((u) => (
                                                <Badge key={u.userId} variant="secondary" className="text-[11px] font-normal">
                                                    {u.firstName} ({u.email})
                                                    {u.previousPath ? ` · ${u.previousPath.filiere}` : ""}
                                                    {u.activePath ? ` · ${u.activePath.filiere}` : ""}
                                                </Badge>
                                            ))}
                                            {selectedSegmentCount > selectedSegmentSample.length && (
                                                <Badge variant="outline" className="text-[11px]">
                                                    +{selectedSegmentCount - selectedSegmentSample.length} autres
                                                </Badge>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>

                            <Button
                                type="button"
                                onClick={() => setConfirmLaunchOpen(true)}
                                disabled={submittingCampaign || selectedSegmentCount === 0}
                                className="cursor-pointer"
                            >
                                {submittingCampaign ? (
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                ) : (
                                    <Send className="h-4 w-4 mr-2" />
                                )}
                                Lancer la campagne ({selectedSegmentCount} destinataires)
                            </Button>
                        </CardContent>
                    </Card>

                    {/* Active & past campaigns list */}
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Suivi des campagnes</CardTitle>
                            <CardDescription>
                                Progression en temps réel des campagnes automatiques (le scheduler interne traite automatiquement la file toutes les 30 minutes dès que le quota 24h se libère).
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {!overview || overview.campaigns.length === 0 ? (
                                <p className="text-sm text-muted-foreground text-center py-6">
                                    Aucune campagne créée pour le moment.
                                </p>
                            ) : (
                                overview.campaigns.map((c) => {
                                    const processed = c.sentCount + c.skippedCount + c.failedCount;
                                    const pct =
                                        c.totalRecipients > 0
                                            ? Math.min(100, Math.round((processed / c.totalRecipients) * 100))
                                            : 100;
                                    return (
                                        <div
                                            key={c._id}
                                            className="rounded-lg border p-4 space-y-3"
                                        >
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                <div className="space-y-1">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="font-semibold">{c.name}</span>
                                                        <Badge variant="outline" className="text-xs">
                                                            {TYPE_SHORT_LABELS[c.type] || c.type}
                                                        </Badge>
                                                        {c.status === "running" && (
                                                            <Badge className="bg-emerald-600 text-xs">En cours (auto)</Badge>
                                                        )}
                                                        {c.status === "paused" && (
                                                            <Badge variant="secondary" className="text-xs">En pause</Badge>
                                                        )}
                                                        {c.status === "completed" && (
                                                            <Badge variant="outline" className="text-emerald-600 border-emerald-600 text-xs">
                                                                Terminée
                                                            </Badge>
                                                        )}
                                                        {c.status === "cancelled" && (
                                                            <Badge variant="destructive" className="text-xs">Annulée</Badge>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-muted-foreground">
                                                        Créée le {formatDateTime(c.createdAt)} · Max {c.dailyLimit}/jour
                                                        {c.lastProcessedAt
                                                            ? ` · Dernier lot : ${formatDateTime(c.lastProcessedAt)}`
                                                            : ""}
                                                    </p>
                                                </div>

                                                <div className="flex items-center gap-1.5">
                                                    {c.status === "running" && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            disabled={processingActionId === c._id}
                                                            onClick={() => void handleCampaignAction("pause", c._id)}
                                                            className="cursor-pointer h-8 text-xs"
                                                        >
                                                            <Pause className="h-3.5 w-3.5 mr-1" />
                                                            Pause
                                                        </Button>
                                                    )}
                                                    {c.status === "paused" && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            disabled={processingActionId === c._id}
                                                            onClick={() => void handleCampaignAction("resume", c._id)}
                                                            className="cursor-pointer h-8 text-xs"
                                                        >
                                                            <Play className="h-3.5 w-3.5 mr-1" />
                                                            Reprendre
                                                        </Button>
                                                    )}
                                                    {(c.status === "running" || c.status === "paused") && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="ghost"
                                                            disabled={processingActionId === c._id}
                                                            onClick={() => void handleCampaignAction("cancel", c._id)}
                                                            className="cursor-pointer h-8 text-xs text-destructive hover:text-destructive"
                                                        >
                                                            <XCircle className="h-3.5 w-3.5 mr-1" />
                                                            Annuler
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="space-y-1.5">
                                                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                                    <div
                                                        className="h-full rounded-full bg-primary transition-all"
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                                        ✓ {c.sentCount} envoyé(s)
                                                    </span>
                                                    <span>⏳ {c.pendingCount} en attente</span>
                                                    {c.skippedCount > 0 && (
                                                        <span>⏭ {c.skippedCount} ignoré(s)</span>
                                                    )}
                                                    {c.failedCount > 0 && (
                                                        <span className="text-destructive">
                                                            ✕ {c.failedCount} erreur(s)
                                                        </span>
                                                    )}
                                                    <span className="ml-auto font-medium text-foreground">
                                                        {pct}% ({processed}/{c.totalRecipients})
                                                    </span>
                                                </div>
                                                {c.lastError && (
                                                    <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                                        {c.lastError}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* TAB 2: TEST EMAIL */}
                <TabsContent value="test" className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Tester et prévisualiser un email</CardTitle>
                            <CardDescription>
                                Choisis le type d&apos;email et l&apos;utilisateur cible (ou redirige l&apos;envoi vers ton propre email tout en simulant les données d&apos;un étudiant). Les tests n&apos;affectent pas l&apos;éligibilité des campagnes.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label>Type d&apos;email à tester</Label>
                                    <Select
                                        value={testType}
                                        onValueChange={(v) => setTestType(v as EmailCampaignType)}
                                    >
                                        <SelectTrigger className="cursor-pointer">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="year_transition" className="cursor-pointer">
                                                {TYPE_LABELS.year_transition}
                                            </SelectItem>
                                            <SelectItem value="missing_path" className="cursor-pointer">
                                                {TYPE_LABELS.missing_path}
                                            </SelectItem>
                                            <SelectItem value="semester_reminder" className="cursor-pointer">
                                                {TYPE_LABELS.semester_reminder}
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                {testType === "semester_reminder" && (
                                    <div className="space-y-1.5">
                                        <Label>Semestre</Label>
                                        <Select
                                            value={String(testSemester)}
                                            onValueChange={(v) => setTestSemester(Number(v))}
                                        >
                                            <SelectTrigger className="cursor-pointer">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="1" className="cursor-pointer">Semestre 1</SelectItem>
                                                <SelectItem value="2" className="cursor-pointer">Semestre 2</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                            </div>

                            {/* Target user search */}
                            <div className="space-y-2">
                                <Label>Utilisateur cible (profil utilisé pour personnaliser le mail)</Label>
                                <div className="flex gap-2">
                                    <Input
                                        value={userSearchQuery}
                                        onChange={(e) => setUserSearchQuery(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                void handleSearchUsers();
                                            }
                                        }}
                                        placeholder="Rechercher par prénom, nom, email ou n° étudiant..."
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => void handleSearchUsers()}
                                        disabled={searchingUsers}
                                        className="cursor-pointer shrink-0"
                                    >
                                        {searchingUsers ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <Search className="h-4 w-4" />
                                        )}
                                    </Button>
                                </div>

                                {selectedTestUser ? (
                                    <div className="flex items-center justify-between rounded-md border bg-primary/5 px-3 py-2 text-xs">
                                        <div>
                                            <span className="font-semibold">
                                                {selectedTestUser.firstName || ""} {selectedTestUser.lastName || ""}
                                            </span>{" "}
                                            <span className="text-muted-foreground">
                                                ({selectedTestUser.email})
                                            </span>
                                            {selectedTestUser.role === "admin" && (
                                                <Badge variant="outline" className="ml-2 text-[10px]">
                                                    admin
                                                </Badge>
                                            )}
                                        </div>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => setSelectedTestUser(null)}
                                            className="h-6 text-xs cursor-pointer"
                                        >
                                            Retirer
                                        </Button>
                                    </div>
                                ) : (
                                    <p className="text-xs text-muted-foreground">
                                        Aucun utilisateur sélectionné : ton propre compte admin sera utilisé par défaut.
                                    </p>
                                )}

                                {searchedUsers.length > 0 && (
                                    <div className="rounded-md border divide-y max-h-44 overflow-y-auto">
                                        {searchedUsers.map((u) => (
                                            <button
                                                key={u._id}
                                                type="button"
                                                onClick={() => {
                                                    setSelectedTestUser(u);
                                                    setSearchedUsers([]);
                                                }}
                                                className="w-full text-left px-3 py-2 text-xs hover:bg-muted/50 flex items-center justify-between cursor-pointer"
                                            >
                                                <span>
                                                    <strong>
                                                        {u.firstName || ""} {u.lastName || ""}
                                                    </strong>{" "}
                                                    — {u.email}
                                                </span>
                                                {u.studentNumber && (
                                                    <span className="text-muted-foreground font-mono">
                                                        {u.studentNumber}
                                                    </span>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="space-y-1.5">
                                <Label>Envoyer vers une autre adresse email (optionnel)</Label>
                                <Input
                                    type="email"
                                    value={overrideEmail}
                                    onChange={(e) => setOverrideEmail(e.target.value)}
                                    placeholder="Laisse vide pour envoyer à l'email de l'utilisateur sélectionné"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label>Message personnalisé (optionnel)</Label>
                                <textarea
                                    value={testCustomMessage}
                                    onChange={(e) => setTestCustomMessage(e.target.value)}
                                    rows={2}
                                    placeholder="Message optionnel de test..."
                                    className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                                />
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => void handlePreviewOrSendTest("preview")}
                                    disabled={loadingPreview}
                                    className="cursor-pointer"
                                >
                                    {loadingPreview ? (
                                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    ) : (
                                        <Eye className="h-4 w-4 mr-2" />
                                    )}
                                    Prévisualiser le rendu
                                </Button>
                                <Button
                                    type="button"
                                    onClick={() => void handlePreviewOrSendTest("send")}
                                    disabled={sendingTest}
                                    className="cursor-pointer"
                                >
                                    {sendingTest ? (
                                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    ) : (
                                        <Send className="h-4 w-4 mr-2" />
                                    )}
                                    Envoyer l&apos;email de test
                                </Button>
                            </div>

                            {previewHtml && (
                                <div className="space-y-2 pt-2">
                                    <div className="text-xs text-muted-foreground">
                                        Objet : <strong className="text-foreground">{previewSubject}</strong>
                                    </div>
                                    <iframe
                                        title="Aperçu email"
                                        srcDoc={previewHtml}
                                        sandbox=""
                                        className="w-full h-[540px] rounded-lg border bg-white"
                                    />
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* TAB 3: LOGS */}
                <TabsContent value="logs">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Derniers emails envoyés</CardTitle>
                            <CardDescription>
                                30 derniers envois (campagnes automatiques et tests).
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {!overview || overview.recentLogs.length === 0 ? (
                                <p className="text-sm text-muted-foreground text-center py-6">
                                    Aucun email envoyé pour le moment.
                                </p>
                            ) : (
                                <div className="divide-y">
                                    {overview.recentLogs.map((log) => (
                                        <div
                                            key={log._id}
                                            className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                        >
                                            <div className="space-y-0.5 min-w-0">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    {log.status === "sent" ? (
                                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                                    ) : (
                                                        <AlertTriangle className="h-3.5 w-3.5 text-destructive shrink-0" />
                                                    )}
                                                    <span className="font-medium truncate">{log.to}</span>
                                                    <Badge variant="outline" className="text-[10px]">
                                                        {TYPE_SHORT_LABELS[log.type] || log.type}
                                                    </Badge>
                                                    {log.isTest && (
                                                        <Badge variant="secondary" className="text-[10px]">
                                                            TEST
                                                        </Badge>
                                                    )}
                                                </div>
                                                <p className="text-muted-foreground truncate">{log.subject}</p>
                                                {log.errorMessage && (
                                                    <p className="text-destructive">{log.errorMessage}</p>
                                                )}
                                            </div>
                                            <span className="text-muted-foreground shrink-0">
                                                {formatDateTime(log.sentAt)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            {/* Confirm campaign launch dialog */}
            <AlertDialog open={confirmLaunchOpen} onOpenChange={setConfirmLaunchOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Lancer cette campagne automatique ?</AlertDialogTitle>
                        <AlertDialogDescription>
                            <strong>{selectedSegmentCount}</strong> utilisateur{selectedSegmentCount > 1 ? "s" : ""} seront placés dans la file d&apos;envoi ({TYPE_SHORT_LABELS[campaignType]}). Le système enverra automatiquement jusqu&apos;à <strong>{parsedDailyLimit} emails / 24h</strong> (~{estimatedDays} jour{estimatedDays > 1 ? "s" : ""}). Tu peux mettre en pause ou annuler à tout moment.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="cursor-pointer">Annuler</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => void handleCreateCampaign()}
                            className="cursor-pointer"
                        >
                            Confirmer et lancer
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
