"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Archive,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    Crown,
    FileEdit,
    History,
    Inbox,
    Loader2,
    PlusCircle,
    Search,
    ShieldCheck,
    Trash2,
    Trophy,
    UserPlus,
    Users,
    XCircle,
} from "lucide-react";
import {
    DelegateRole,
    GovernanceAuditLog,
    GovernanceRequest,
    GovernanceRequestStatus,
    GovernanceRequestType,
} from "@lib/governance/types";
import { Cursus } from "@lib/grades/types";
import { getCurrentAcademicYear, isAcademicYearLocked } from "@lib/grades/utils";
import { toast } from "@components/ui/ToastProvider";

interface GroupSlot {
    templateId: string;
    academicYear: string;
    cursus: Cursus;
    filiere: string;
    groupe: string;
    name: string;
}

interface SearchUser {
    _id: string;
    name: string;
    email: string;
    emailEfrei: string;
    studentNumber: string;
}

const REQUEST_TYPE_LABELS: Record<GovernanceRequestType, string> = {
    template_change: "Modif template (verrouillé)",
    official_ranking_submission: "Classement officiel",
    path_request: "Nouveau parcours",
    delegate_application: "Candidature délégué",
};

export default function AdminGovernancePage() {
    const [activeTab, setActiveTab] = useState("requests");

    // Requests state
    const [requests, setRequests] = useState<GovernanceRequest[]>([]);
    const [pendingCounts, setPendingCounts] = useState({
        total: 0,
        template_change: 0,
        official_ranking_submission: 0,
        path_request: 0,
    });
    const [statusFilter, setStatusFilter] = useState<GovernanceRequestStatus | "all">("pending");
    const [typeFilter, setTypeFilter] = useState<GovernanceRequestType | "all">("all");
    const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
    const [reviewingId, setReviewingId] = useState<string | null>(null);
    const [loadingRequests, setLoadingRequests] = useState(true);

    // Roles state
    const [roles, setRoles] = useState<DelegateRole[]>([]);
    const [groups, setGroups] = useState<GroupSlot[]>([]);
    const [loadingRoles, setLoadingRoles] = useState(true);
    const [selectedRoleYear, setSelectedRoleYear] = useState<string>("");
    const [selectedRolePromo, setSelectedRolePromo] = useState<string>("all");
    const [showArchivedRoles, setShowArchivedRoles] = useState(false);
    const [selectedGroupKey, setSelectedGroupKey] = useState<string>("");
    const [selectedRoleType, setSelectedRoleType] = useState<"group_delegate" | "group_deputy">("group_delegate");
    const [userQuery, setUserQuery] = useState("");
    const [searchResults, setSearchResults] = useState<SearchUser[]>([]);
    const [searchingUsers, setSearchingUsers] = useState(false);
    const [assigningUserId, setAssigningUserId] = useState<string | null>(null);

    // Audit state
    const [auditLogs, setAuditLogs] = useState<GovernanceAuditLog[]>([]);
    const [loadingAudit, setLoadingAudit] = useState(false);

    const loadRequests = useCallback(async () => {
        try {
            const params = new URLSearchParams();
            if (statusFilter !== "all") params.set("status", statusFilter);
            if (typeFilter !== "all") params.set("type", typeFilter);
            const res = await fetch(`/api/governance/requests?${params.toString()}`);
            const data = await res.json();
            if (data.success) {
                setRequests(data.requests || []);
                if (data.pendingCounts) setPendingCounts(data.pendingCounts);
            }
        } catch {
            toast.error("Erreur lors du chargement des requêtes");
        } finally {
            setLoadingRequests(false);
        }
    }, [statusFilter, typeFilter]);

    const loadRoles = useCallback(async () => {
        try {
            const res = await fetch("/api/governance/roles?scope=all");
            const data = await res.json();
            if (data.success) {
                setRoles(data.roles || []);
                setGroups(data.groups || []);
            }
        } catch {
            toast.error("Erreur lors du chargement des rôles");
        } finally {
            setLoadingRoles(false);
        }
    }, []);

    const loadAudit = useCallback(async () => {
        try {
            const res = await fetch("/api/governance/audit?limit=60");
            const data = await res.json();
            if (data.success) {
                setAuditLogs(data.logs || []);
            }
        } catch {
            toast.error("Erreur lors du chargement du journal");
        } finally {
            setLoadingAudit(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            if (!cancelled) await loadRequests();
        };
        void run();
        return () => {
            cancelled = true;
        };
    }, [loadRequests]);

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            if (!cancelled) await loadRoles();
        };
        void run();
        return () => {
            cancelled = true;
        };
    }, [loadRoles]);

    useEffect(() => {
        if (activeTab !== "audit") return;
        let cancelled = false;
        const run = async () => {
            if (!cancelled) await loadAudit();
        };
        void run();
        return () => {
            cancelled = true;
        };
    }, [activeTab, loadAudit]);

    // Debounced user search
    useEffect(() => {
        if (userQuery.trim().length < 2) {
            return;
        }
        const timer = setTimeout(async () => {
            setSearchingUsers(true);
            try {
                const res = await fetch(`/api/governance/users/search?q=${encodeURIComponent(userQuery.trim())}`);
                const data = await res.json();
                if (data.success) {
                    setSearchResults(data.users || []);
                }
            } catch {
                // ignore
            } finally {
                setSearchingUsers(false);
            }
        }, 250);
        return () => clearTimeout(timer);
    }, [userQuery]);

    const handleReview = async (requestId: string, decision: "approved" | "rejected") => {
        setReviewingId(requestId);
        try {
            const res = await fetch("/api/governance/requests", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    requestId,
                    decision,
                    reviewNote: reviewNotes[requestId] || "",
                    syncUsersOnTemplateChange: true,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors du traitement");
                return;
            }
            toast.success(
                data.detail || (decision === "approved" ? "Requête approuvée" : "Requête refusée")
            );
            await Promise.all([loadRequests(), loadRoles()]);
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setReviewingId(null);
        }
    };

    const handleAssignRole = async (targetUser: SearchUser) => {
        const chosenGroup = groups.find(
            (g) => `${g.academicYear}::${g.cursus}::${g.filiere}::${g.groupe}` === effectiveSelectedGroupKey
        );
        if (!chosenGroup) {
            toast.error("Sélectionnez d'abord un groupe cible");
            return;
        }
        setAssigningUserId(targetUser._id);
        try {
            const res = await fetch("/api/governance/roles", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    targetUserId: targetUser._id,
                    role: selectedRoleType,
                    scope: {
                        academicYear: chosenGroup.academicYear,
                        cursus: chosenGroup.cursus,
                        filiere: chosenGroup.filiere,
                        groupe: chosenGroup.groupe,
                    },
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de la nomination");
                return;
            }
            toast.success(
                `${targetUser.name} nommé ${selectedRoleType === "group_delegate" ? "Délégué titulaire (Chef de promo)" : "Délégué suppléant"} sur ${chosenGroup.filiere} ${chosenGroup.groupe}`
            );
            setUserQuery("");
            setSearchResults([]);
            await loadRoles();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setAssigningUserId(null);
        }
    };

    const handleRevokeRole = async (role: DelegateRole) => {
        if (!confirm(`Révoquer le rôle de ${role.userName || role.userEmail} (${role.scope.filiere} ${role.scope.groupe}) ?`)) {
            return;
        }
        try {
            const res = await fetch(`/api/governance/roles?roleId=${encodeURIComponent(role._id)}`, {
                method: "DELETE",
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Impossible de révoquer ce rôle");
                return;
            }
            toast.success("Rôle révoqué");
            await loadRoles();
        } catch {
            toast.error("Erreur réseau");
        }
    };

    const promosGrouped = useMemo(() => {
        const map = new Map<
            string,
            {
                key: string;
                academicYear: string;
                cursus: Cursus;
                filiere: string;
                groups: GroupSlot[];
            }
        >();

        for (const g of groups) {
            const key = `${g.academicYear}::${g.cursus}::${g.filiere}`;
            const existing = map.get(key) ?? {
                key,
                academicYear: g.academicYear,
                cursus: g.cursus,
                filiere: g.filiere,
                groups: [],
            };
            existing.groups.push(g);
            map.set(key, existing);
        }

        return Array.from(map.values());
    }, [groups]);

    const activePromosAll = useMemo(
        () => promosGrouped.filter((p) => !isAcademicYearLocked(p.academicYear)),
        [promosGrouped]
    );

    const archivedPromos = useMemo(
        () => promosGrouped.filter((p) => isAcademicYearLocked(p.academicYear)),
        [promosGrouped]
    );

    const availableActiveYears = useMemo(() => {
        const years = Array.from(new Set(activePromosAll.map((p) => p.academicYear)));
        return years.sort((a, b) => b.localeCompare(a));
    }, [activePromosAll]);

    const effectiveRoleYear = useMemo(() => {
        if (selectedRoleYear && availableActiveYears.includes(selectedRoleYear)) {
            return selectedRoleYear;
        }
        const currentYear = getCurrentAcademicYear();
        if (availableActiveYears.includes(currentYear)) {
            return currentYear;
        }
        return availableActiveYears[0] ?? "";
    }, [selectedRoleYear, availableActiveYears]);

    const promosForSelectedYear = useMemo(
        () => activePromosAll.filter((p) => !effectiveRoleYear || p.academicYear === effectiveRoleYear),
        [activePromosAll, effectiveRoleYear]
    );

    const effectiveRolePromo = useMemo(() => {
        if (selectedRolePromo === "all") return "all";
        if (promosForSelectedYear.some((p) => p.key === selectedRolePromo)) {
            return selectedRolePromo;
        }
        return "all";
    }, [selectedRolePromo, promosForSelectedYear]);

    const visibleActivePromos = useMemo(() => {
        if (effectiveRolePromo === "all") return promosForSelectedYear;
        return promosForSelectedYear.filter((p) => p.key === effectiveRolePromo);
    }, [promosForSelectedYear, effectiveRolePromo]);

    const selectableGroups = useMemo(
        () => visibleActivePromos.flatMap((p) => p.groups),
        [visibleActivePromos]
    );

    const effectiveSelectedGroupKey = selectableGroups.some(
        (g) => `${g.academicYear}::${g.cursus}::${g.filiere}::${g.groupe}` === selectedGroupKey
    )
        ? selectedGroupKey
        : "";

    return (
        <div className="min-h-screen bg-background py-8">
            <div className="max-w-7xl mx-auto px-4 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-3">
                            <ShieldCheck className="h-8 w-8 text-primary" />
                            <h1 className="text-3xl font-bold">Gouvernance & Requêtes</h1>
                        </div>
                        <p className="text-muted-foreground mt-1">
                            Validez les requêtes des délégués/étudiants et nommez les Chefs de promo initiaux.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Badge variant="secondary" className="text-sm py-1 px-3">
                            <Inbox className="h-3.5 w-3.5 mr-1.5" />
                            {pendingCounts.total} en attente
                        </Badge>
                        <Badge variant="outline" className="text-sm py-1 px-3">
                            <Users className="h-3.5 w-3.5 mr-1.5" />
                            {roles.length} rôle(s) actif(s)
                        </Badge>
                    </div>
                </div>

                <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
                    <TabsList className="grid w-full grid-cols-3 max-w-xl">
                        <TabsTrigger value="requests" className="cursor-pointer gap-2">
                            <Inbox className="h-4 w-4" />
                            Requêtes
                            {pendingCounts.total > 0 && (
                                <Badge variant="destructive" className="ml-1 h-5 px-1.5 text-xs">
                                    {pendingCounts.total}
                                </Badge>
                            )}
                        </TabsTrigger>
                        <TabsTrigger value="roles" className="cursor-pointer gap-2">
                            <Crown className="h-4 w-4" />
                            Délégués & Promos
                        </TabsTrigger>
                        <TabsTrigger value="audit" className="cursor-pointer gap-2">
                            <History className="h-4 w-4" />
                            Audit
                        </TabsTrigger>
                    </TabsList>

                    {/* TAB 1: REQUESTS QUEUE */}
                    <TabsContent value="requests" className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <Card>
                                <CardContent className="p-4 flex items-center justify-between">
                                    <div>
                                        <p className="text-xs text-muted-foreground">Modifs templates</p>
                                        <p className="text-2xl font-bold">{pendingCounts.template_change}</p>
                                    </div>
                                    <FileEdit className="h-6 w-6 text-amber-500" />
                                </CardContent>
                            </Card>
                            <Card>
                                <CardContent className="p-4 flex items-center justify-between">
                                    <div>
                                        <p className="text-xs text-muted-foreground">Classements officiels</p>
                                        <p className="text-2xl font-bold">{pendingCounts.official_ranking_submission}</p>
                                    </div>
                                    <Trophy className="h-6 w-6 text-blue-500" />
                                </CardContent>
                            </Card>
                            <Card>
                                <CardContent className="p-4 flex items-center justify-between">
                                    <div>
                                        <p className="text-xs text-muted-foreground">Nouveaux parcours</p>
                                        <p className="text-2xl font-bold">{pendingCounts.path_request}</p>
                                    </div>
                                    <PlusCircle className="h-6 w-6 text-emerald-500" />
                                </CardContent>
                            </Card>
                        </div>

                        <div className="flex flex-wrap gap-3 items-center">
                            <Select
                                value={statusFilter}
                                onValueChange={(v) => setStatusFilter(v as GovernanceRequestStatus | "all")}
                            >
                                <SelectTrigger className="w-44">
                                    <SelectValue placeholder="Statut" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="pending">En attente</SelectItem>
                                    <SelectItem value="approved">Approuvées</SelectItem>
                                    <SelectItem value="rejected">Refusées</SelectItem>
                                    <SelectItem value="all">Tous les statuts</SelectItem>
                                </SelectContent>
                            </Select>

                            <Select
                                value={typeFilter}
                                onValueChange={(v) => setTypeFilter(v as GovernanceRequestType | "all")}
                            >
                                <SelectTrigger className="w-56">
                                    <SelectValue placeholder="Type" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Tous les types</SelectItem>
                                    <SelectItem value="template_change">Modifs templates</SelectItem>
                                    <SelectItem value="official_ranking_submission">Classements officiels</SelectItem>
                                    <SelectItem value="path_request">Nouveaux parcours</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {loadingRequests ? (
                            <div className="flex justify-center py-12">
                                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                            </div>
                        ) : requests.length === 0 ? (
                            <Card>
                                <CardContent className="py-12 text-center text-muted-foreground">
                                    Aucune requête correspondant à ces filtres.
                                </CardContent>
                            </Card>
                        ) : (
                            <div className="space-y-4">
                                {requests.map((req) => (
                                    <Card key={req._id} className="border">
                                        <CardHeader className="pb-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <Badge variant="outline">{REQUEST_TYPE_LABELS[req.type]}</Badge>
                                                    <Badge variant="secondary">
                                                        {req.scope.cursus} {req.scope.filiere}
                                                        {req.scope.groupe ? ` · ${req.scope.groupe}` : ""} ({req.scope.academicYear})
                                                    </Badge>
                                                    <Badge
                                                        variant={
                                                            req.status === "approved"
                                                                ? "default"
                                                                : req.status === "rejected"
                                                                ? "destructive"
                                                                : "secondary"
                                                        }
                                                    >
                                                        {req.status === "pending"
                                                            ? "En attente"
                                                            : req.status === "approved"
                                                            ? "Approuvée"
                                                            : "Refusée"}
                                                    </Badge>
                                                </div>
                                                <span className="text-xs text-muted-foreground">
                                                    Par <strong>{req.requesterName}</strong> ({req.requesterEmail}) ·{" "}
                                                    {new Date(req.createdAt).toLocaleDateString("fr-FR")}
                                                </span>
                                            </div>
                                        </CardHeader>
                                        <CardContent className="space-y-3">
                                            {req.reason && (
                                                <p className="text-sm bg-muted/50 rounded-md p-2.5">
                                                    <strong>Motif / notes :</strong> {req.reason}
                                                </p>
                                            )}

                                            {req.type === "template_change" && req.templateChangePayload && (
                                                <div className="rounded-md border p-3 space-y-1.5 bg-amber-500/5">
                                                    <p className="text-sm font-medium">
                                                        {req.templateChangePayload.templateName} — Semestre {req.templateChangePayload.semester}
                                                    </p>
                                                    <ul className="text-xs space-y-1 list-disc pl-5 text-muted-foreground">
                                                        {req.templateChangePayload.diffSummary.map((line, i) => (
                                                            <li key={i}>{line}</li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            )}

                                            {req.type === "official_ranking_submission" && req.officialRankingPayload && (
                                                <div className="rounded-md border p-3 bg-blue-500/5 space-y-2">
                                                    <p className="text-sm font-medium">
                                                        {req.officialRankingPayload.label}
                                                        {req.officialRankingPayload.source
                                                            ? ` (${req.officialRankingPayload.source})`
                                                            : ""}
                                                    </p>
                                                    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                                                        <span>
                                                            <strong>{req.officialRankingPayload.entriesCount}</strong> étudiants
                                                        </span>
                                                        <span>
                                                            Classés : <strong>{req.officialRankingPayload.stats.rankedStudentsCount}</strong>
                                                        </span>
                                                        {req.officialRankingPayload.stats.medianAverage !== null && (
                                                            <span>
                                                                Médiane : <strong>{req.officialRankingPayload.stats.medianAverage}/20</strong>
                                                            </span>
                                                        )}
                                                        {req.officialRankingPayload.stats.maxAverage !== null && (
                                                            <span>
                                                                Max : <strong>{req.officialRankingPayload.stats.maxAverage}/20</strong>
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            )}

                                            {req.type === "path_request" && req.pathRequestPayload && (
                                                <div className="rounded-md border p-3 bg-emerald-500/5 space-y-1.5 text-xs">
                                                    <p>
                                                        <strong>Branches demandées :</strong>{" "}
                                                        {(req.pathRequestPayload.branches || ["A"]).join(", ")}
                                                    </p>
                                                    {req.pathRequestPayload.volunteerAsDelegate && (
                                                        <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                                                            ✓ Se porte volontaire pour devenir Délégué titulaire (Chef de promo) de ce parcours
                                                        </p>
                                                    )}
                                                </div>
                                            )}

                                            {req.status === "pending" ? (
                                                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                                                    <Input
                                                        placeholder="Commentaire optionnel (visible par le demandeur)..."
                                                        value={reviewNotes[req._id] || ""}
                                                        onChange={(e) =>
                                                            setReviewNotes((prev) => ({
                                                                ...prev,
                                                                [req._id]: e.target.value,
                                                            }))
                                                        }
                                                        className="flex-1"
                                                    />
                                                    <Button
                                                        onClick={() => handleReview(req._id, "approved")}
                                                        disabled={reviewingId === req._id}
                                                        className="cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white"
                                                    >
                                                        {reviewingId === req._id ? (
                                                            <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                                                        ) : (
                                                            <CheckCircle2 className="h-4 w-4 mr-1.5" />
                                                        )}
                                                        Approuver & Appliquer
                                                    </Button>
                                                    <Button
                                                        variant="destructive"
                                                        onClick={() => handleReview(req._id, "rejected")}
                                                        disabled={reviewingId === req._id}
                                                        className="cursor-pointer"
                                                    >
                                                        <XCircle className="h-4 w-4 mr-1.5" />
                                                        Refuser
                                                    </Button>
                                                </div>
                                            ) : (
                                                req.reviewNote && (
                                                    <p className="text-xs text-muted-foreground">
                                                        Note admin ({req.reviewedByEmail}) : {req.reviewNote}
                                                    </p>
                                                )
                                            )}
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </TabsContent>

                    {/* TAB 2: PROMO LEADS & DELEGATES */}
                    <TabsContent value="roles" className="space-y-6">
                        {/* Cascading Year -> Promo filter bar */}
                        {availableActiveYears.length > 0 && (
                            <Card>
                                <CardContent className="p-4 flex flex-wrap items-center gap-3">
                                    <span className="text-sm font-medium text-muted-foreground">
                                        Filtrer l&apos;affichage :
                                    </span>
                                    <Select
                                        value={effectiveRoleYear}
                                        onValueChange={(val) => {
                                            setSelectedRoleYear(val);
                                            setSelectedRolePromo("all");
                                            setSelectedGroupKey("");
                                        }}
                                    >
                                        <SelectTrigger className="w-44">
                                            <SelectValue placeholder="Année..." />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {availableActiveYears.map((y) => (
                                                <SelectItem key={y} value={y}>
                                                    Année {y}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>

                                    <Select
                                        value={effectiveRolePromo}
                                        onValueChange={(val) => {
                                            setSelectedRolePromo(val);
                                            setSelectedGroupKey("");
                                        }}
                                    >
                                        <SelectTrigger className="w-56">
                                            <SelectValue placeholder="Toutes les promos" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">
                                                Toutes les promos ({promosForSelectedYear.length})
                                            </SelectItem>
                                            {promosForSelectedYear.map((p) => (
                                                <SelectItem key={p.key} value={p.key}>
                                                    {p.cursus} {p.filiere} ({p.groups.length} groupe{p.groups.length > 1 ? "s" : ""})
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </CardContent>
                            </Card>
                        )}

                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg">
                                    <UserPlus className="h-5 w-5 text-primary" />
                                    Nommer un Délégué titulaire (Chef de promo) ou Suppléant
                                </CardTitle>
                                <CardDescription>
                                    Nommez au moins un Délégué titulaire par promo : il pourra ensuite gérer lui-même les délégués et suppléants de tous les groupes de sa promo.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    <Select value={effectiveSelectedGroupKey} onValueChange={setSelectedGroupKey}>
                                        <SelectTrigger>
                                            <SelectValue placeholder="Choisir un groupe..." />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {selectableGroups.map((g) => {
                                                const key = `${g.academicYear}::${g.cursus}::${g.filiere}::${g.groupe}`;
                                                return (
                                                    <SelectItem key={key} value={key}>
                                                        {effectiveRolePromo === "all"
                                                            ? `${g.cursus} ${g.filiere} — ${g.groupe}`
                                                            : g.groupe}
                                                    </SelectItem>
                                                );
                                            })}
                                        </SelectContent>
                                    </Select>

                                    <Select
                                        value={selectedRoleType}
                                        onValueChange={(v) => setSelectedRoleType(v as "group_delegate" | "group_deputy")}
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="group_delegate">
                                                Délégué titulaire (Chef de promo)
                                            </SelectItem>
                                            <SelectItem value="group_deputy">Délégué suppléant</SelectItem>
                                        </SelectContent>
                                    </Select>

                                    <div className="relative">
                                        <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                                        <Input
                                            placeholder="Rechercher un étudiant (nom, email, n°)..."
                                            value={userQuery}
                                            onChange={(e) => {
                                                const v = e.target.value;
                                                setUserQuery(v);
                                                if (v.trim().length < 2) setSearchResults([]);
                                            }}
                                            className="pl-9"
                                        />
                                    </div>
                                </div>

                                {searchingUsers && (
                                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Recherche...
                                    </p>
                                )}

                                {searchResults.length > 0 && (
                                    <div className="border rounded-md divide-y">
                                        {searchResults.map((u) => (
                                            <div
                                                key={u._id}
                                                className="flex items-center justify-between p-2.5 text-sm hover:bg-muted/40"
                                            >
                                                <div>
                                                    <p className="font-medium">{u.name}</p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {u.email}
                                                        {u.studentNumber ? ` · N° ${u.studentNumber}` : ""}
                                                    </p>
                                                </div>
                                                <Button
                                                    size="sm"
                                                    disabled={!effectiveSelectedGroupKey || assigningUserId === u._id}
                                                    onClick={() => handleAssignRole(u)}
                                                    className="cursor-pointer"
                                                >
                                                    {assigningUserId === u._id ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                                    ) : (
                                                        <UserPlus className="h-3.5 w-3.5 mr-1" />
                                                    )}
                                                    Nommer
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        {loadingRoles ? (
                            <div className="flex justify-center py-10">
                                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                            </div>
                        ) : (
                            <div className="space-y-6">
                                {visibleActivePromos.length === 0 ? (
                                    <Card>
                                        <CardContent className="py-10 text-center text-muted-foreground">
                                            Aucune promotion active trouvée pour ce filtre.
                                        </CardContent>
                                    </Card>
                                ) : (
                                    <div className="space-y-4">
                                        {visibleActivePromos.map((promo) => {
                                    const promoRoles = roles.filter(
                                        (r) =>
                                            r.scope.academicYear === promo.academicYear &&
                                            r.scope.cursus === promo.cursus &&
                                            r.scope.filiere === promo.filiere
                                    );
                                    const hasPromoLead = promoRoles.some((r) => r.role === "group_delegate");

                                    return (
                                        <Card key={promo.key}>
                                            <CardHeader className="pb-3">
                                                <div className="flex items-center justify-between">
                                                    <CardTitle className="text-base">
                                                        {promo.cursus} {promo.filiere} — {promo.academicYear}
                                                    </CardTitle>
                                                    {hasPromoLead ? (
                                                        <Badge className="bg-emerald-600 text-white">
                                                            Chef de promo actif
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="destructive">
                                                            Aucun Chef de promo assigné
                                                        </Badge>
                                                    )}
                                                </div>
                                            </CardHeader>
                                            <CardContent>
                                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                                    {promo.groups.map((g) => {
                                                        const gRoles = promoRoles.filter(
                                                            (r) => r.scope.groupe === g.groupe
                                                        );
                                                        const delegates = gRoles.filter((r) => r.role === "group_delegate");
                                                        const deputies = gRoles.filter((r) => r.role === "group_deputy");

                                                        return (
                                                            <div
                                                                key={g.templateId}
                                                                className="rounded-lg border p-3 space-y-2 bg-muted/20"
                                                            >
                                                                <div className="flex items-center justify-between">
                                                                    <span className="font-semibold text-sm">{g.groupe}</span>
                                                                    <span className="text-xs text-muted-foreground">
                                                                        {delegates.length} titulaire · {deputies.length} suppléant
                                                                    </span>
                                                                </div>

                                                                {gRoles.length === 0 ? (
                                                                    <p className="text-xs text-muted-foreground italic">
                                                                        Aucun délégué assigné
                                                                    </p>
                                                                ) : (
                                                                    <div className="space-y-1.5">
                                                                        {gRoles.map((r) => (
                                                                            <div
                                                                                key={r._id}
                                                                                className="flex items-center justify-between gap-2 text-xs bg-background rounded border px-2 py-1.5"
                                                                            >
                                                                                <div className="min-w-0">
                                                                                    <p className="font-medium truncate">
                                                                                        {r.userName || r.userEmail}
                                                                                    </p>
                                                                                    <div className="flex flex-wrap gap-1 mt-0.5">
                                                                                        <Badge
                                                                                            variant={
                                                                                                r.role === "group_delegate"
                                                                                                    ? "default"
                                                                                                    : "secondary"
                                                                                            }
                                                                                            className="text-[10px] px-1.5 py-0"
                                                                                        >
                                                                                            {r.role === "group_delegate"
                                                                                                ? "Titulaire · Chef de promo"
                                                                                                : "Suppléant"}
                                                                                        </Badge>
                                                                                        {r.hasPromoLeadDelegation && (
                                                                                            <Badge
                                                                                                variant="outline"
                                                                                                className="text-[10px] px-1.5 py-0 border-amber-500 text-amber-600"
                                                                                            >
                                                                                                Co-délégué Chef
                                                                                            </Badge>
                                                                                        )}
                                                                                    </div>
                                                                                </div>
                                                                                <Button
                                                                                    variant="ghost"
                                                                                    size="icon"
                                                                                    className="h-7 w-7 cursor-pointer shrink-0"
                                                                                    onClick={() => handleRevokeRole(r)}
                                                                                    title="Révoquer"
                                                                                >
                                                                                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                                                                </Button>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                                    </div>
                                )}

                                {/* Archived past academic years */}
                                {archivedPromos.length > 0 && (
                                    <div className="border rounded-lg bg-muted/20">
                                        <button
                                            type="button"
                                            onClick={() => setShowArchivedRoles((prev) => !prev)}
                                            className="w-full flex items-center justify-between p-4 text-left hover:bg-muted/40 transition-colors cursor-pointer rounded-lg"
                                        >
                                            <div className="flex items-center gap-2.5">
                                                <Archive className="h-4 w-4 text-muted-foreground" />
                                                <span className="font-medium text-sm">
                                                    Années archivées ({archivedPromos.length} promotion{archivedPromos.length > 1 ? "s" : ""})
                                                </span>
                                            </div>
                                            {showArchivedRoles ? (
                                                <ChevronDown className="h-4 w-4 text-muted-foreground" />
                                            ) : (
                                                <ChevronRight className="h-4 w-4 text-muted-foreground" />
                                            )}
                                        </button>

                                        {showArchivedRoles && (
                                            <div className="px-4 pb-4 space-y-4">
                                                {archivedPromos.map((promo) => {
                                                    const promoRoles = roles.filter(
                                                        (r) =>
                                                            r.scope.academicYear === promo.academicYear &&
                                                            r.scope.cursus === promo.cursus &&
                                                            r.scope.filiere === promo.filiere
                                                    );
                                                    return (
                                                        <Card key={promo.key} className="opacity-85">
                                                            <CardHeader className="pb-3">
                                                                <div className="flex items-center justify-between">
                                                                    <CardTitle className="text-sm">
                                                                        {promo.cursus} {promo.filiere} — {promo.academicYear}
                                                                    </CardTitle>
                                                                    <Badge variant="outline" className="text-xs">
                                                                        Archivée · {promoRoles.length} rôle{promoRoles.length > 1 ? "s" : ""}
                                                                    </Badge>
                                                                </div>
                                                            </CardHeader>
                                                            <CardContent>
                                                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                                                    {promo.groups.map((g) => {
                                                                        const gRoles = promoRoles.filter(
                                                                            (r) => r.scope.groupe === g.groupe
                                                                        );
                                                                        return (
                                                                            <div
                                                                                key={g.templateId}
                                                                                className="rounded-lg border p-3 space-y-1.5 bg-background"
                                                                            >
                                                                                <span className="font-semibold text-xs">{g.groupe}</span>
                                                                                {gRoles.length === 0 ? (
                                                                                    <p className="text-xs text-muted-foreground italic">
                                                                                        Aucun délégué
                                                                                    </p>
                                                                                ) : (
                                                                                    <div className="space-y-1">
                                                                                        {gRoles.map((r) => (
                                                                                            <div
                                                                                                key={r._id}
                                                                                                className="flex items-center justify-between gap-2 text-xs"
                                                                                            >
                                                                                                <span className="truncate">
                                                                                                    {r.userName || r.userEmail} ({r.role === "group_delegate" ? "Titulaire" : "Suppléant"})
                                                                                                </span>
                                                                                                <Button
                                                                                                    variant="ghost"
                                                                                                    size="icon"
                                                                                                    className="h-6 w-6 cursor-pointer shrink-0"
                                                                                                    onClick={() => handleRevokeRole(r)}
                                                                                                    title="Révoquer"
                                                                                                >
                                                                                                    <Trash2 className="h-3 w-3 text-destructive" />
                                                                                                </Button>
                                                                                            </div>
                                                                                        ))}
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </CardContent>
                                                        </Card>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </TabsContent>

                    {/* TAB 3: AUDIT LOGS */}
                    <TabsContent value="audit">
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">Journal d&apos;audit gouvernance</CardTitle>
                                <CardDescription>
                                    60 dernières actions (nominations, co-délégations, éditions templates, modérations et validations).
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                {loadingAudit ? (
                                    <div className="flex justify-center py-8">
                                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                                    </div>
                                ) : auditLogs.length === 0 ? (
                                    <p className="text-sm text-muted-foreground text-center py-8">
                                        Aucune action enregistrée pour le moment.
                                    </p>
                                ) : (
                                    <div className="divide-y">
                                        {auditLogs.map((log) => (
                                            <div key={log._id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm">
                                                <div>
                                                    <p className="font-medium">{log.summary}</p>
                                                    <p className="text-xs text-muted-foreground">
                                                        Par {log.actorEmail} · <span className="font-mono">{log.action}</span>
                                                    </p>
                                                </div>
                                                <span className="text-xs text-muted-foreground shrink-0">
                                                    {new Date(log.createdAt).toLocaleString("fr-FR")}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}
