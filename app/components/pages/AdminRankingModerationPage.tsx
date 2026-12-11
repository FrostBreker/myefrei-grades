"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    AlertTriangle,
    Ban,
    CheckCircle2,
    Eye,
    Flag,
    Info,
    Loader2,
    RefreshCw,
    RotateCcw,
    Search,
    ShieldAlert,
    ShieldCheck,
} from "lucide-react";
import { UserRankingStatus } from "@lib/user/types";
import { UE } from "@lib/grades/types";
import { getDisplaySemesterShortLabel } from "@lib/grades/utils";
import { toast } from "@components/ui/ToastProvider";

interface ModerationItem {
    semesterId: string;
    userId: string;
    firstName: string;
    lastName: string;
    email: string;
    studentNumber: string;
    cursus: string;
    filiere: string;
    groupe: string;
    branch: string;
    semester: number;
    academicYear: string;
    average: number;
    reliabilityStatus: string;
    rankingStatus: UserRankingStatus;
    moderationNote: string;
    completionRate: number;
    filledActiveGrades: number;
    totalActiveGrades: number;
    minRequiredGrades: number;
    filledTotalGrades: number;
    totalTemplateGrades: number;
    anomalyScore: number;
    reasons: string[];
    reportCount: number;
    reportReasons: string[];
    duplicateStudentNumber?: boolean;
    ues?: UE[];
}

interface ModerationStats {
    totalEvaluated: number;
    flaggedCount: number;
    reportedCount: number;
    excludedCount: number;
    verifiedCount: number;
    incompleteCount: number;
}

export default function AdminRankingModerationPage() {
    const [items, setItems] = useState<ModerationItem[]>([]);
    const [stats, setStats] = useState<ModerationStats>({
        totalEvaluated: 0,
        flaggedCount: 0,
        reportedCount: 0,
        excludedCount: 0,
        verifiedCount: 0,
        incompleteCount: 0,
    });
    const [availableYears, setAvailableYears] = useState<string[]>([]);
    const [availableFilieres, setAvailableFilieres] = useState<string[]>([]);

    const [loading, setLoading] = useState(true);
    const [recalculating, setRecalculating] = useState(false);
    const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
    const [bannerMessage, setBannerMessage] = useState<string | null>(null);

    const [statusFilter, setStatusFilter] = useState<string>("attention");
    const [yearFilter, setYearFilter] = useState<string>("all");
    const [filiereFilter, setFiliereFilter] = useState<string>("all");
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [reloadToken, setReloadToken] = useState<number>(0);
    const [inspectingItem, setInspectingItem] = useState<ModerationItem | null>(null);
    const [moderationNoteDraft, setModerationNoteDraft] = useState<string>("");

    useEffect(() => {
        let cancelled = false;

        async function loadData() {
            setLoading(true);
            try {
                const params = new URLSearchParams();
                if (yearFilter !== "all") params.set("academicYear", yearFilter);
                if (filiereFilter !== "all") params.set("filiere", filiereFilter);

                const res = await fetch(`/api/admin/ranking-moderation?${params.toString()}`);
                const data = await res.json();
                if (!cancelled && res.ok && data.success) {
                    setItems(data.items ?? []);
                    setStats(data.stats);
                    if (data.filters) {
                        setAvailableYears(data.filters.academicYears ?? []);
                        setAvailableFilieres(data.filters.filieres ?? []);
                    }
                }
            } catch (err) {
                console.error("Failed to fetch moderation data:", err);
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        loadData();
        return () => {
            cancelled = true;
        };
    }, [yearFilter, filiereFilter, reloadToken]);

    const filteredItems = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return items.filter((item) => {
            if (statusFilter === "attention") {
                const needsAttention =
                    item.reliabilityStatus === "flagged" ||
                    item.reportCount > 0 ||
                    item.duplicateStudentNumber ||
                    item.rankingStatus === "excluded";
                if (!needsAttention) return false;
            } else if (statusFilter === "flagged") {
                if (item.reliabilityStatus !== "flagged" && item.reportCount === 0 && !item.duplicateStudentNumber) return false;
            } else if (statusFilter === "excluded") {
                if (item.rankingStatus !== "excluded") return false;
            } else if (statusFilter === "verified") {
                if (item.rankingStatus !== "verified") return false;
            } else if (statusFilter === "incomplete") {
                if (item.reliabilityStatus !== "incomplete") return false;
            }

            if (q) {
                const hay = `${item.firstName} ${item.lastName} ${item.email} ${item.studentNumber} ${item.filiere} ${item.groupe}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [items, statusFilter, searchQuery]);

    const openInspectDialog = (item: ModerationItem) => {
        setInspectingItem(item);
        setModerationNoteDraft(item.moderationNote || "");
    };

    const handleModerate = async (
        userId: string,
        rankingStatus: UserRankingStatus,
        moderationNote?: string
    ) => {
        setUpdatingUserId(userId);
        setBannerMessage(null);
        try {
            const res = await fetch("/api/admin/ranking-moderation", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    userId,
                    rankingStatus,
                    moderationNote: moderationNote !== undefined ? moderationNote : undefined,
                }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                const label =
                    rankingStatus === "verified"
                        ? "Profil marqué comme vérifié"
                        : rankingStatus === "excluded"
                            ? "Profil exclu des classements"
                            : "Statut réinitialisé";
                const msg = `${label} (${data.recalculatedCount} classement(s) recalculé(s)).`;
                setBannerMessage(msg);
                toast.success(msg);
                setInspectingItem(null);
                setReloadToken((t) => t + 1);
            } else {
                const errMsg = `Erreur : ${data.error || "Impossible de mettre à jour"}`;
                setBannerMessage(errMsg);
                toast.error(errMsg);
            }
        } catch {
            setBannerMessage("Erreur réseau lors de la mise à jour.");
            toast.error("Erreur réseau lors de la mise à jour.");
        } finally {
            setUpdatingUserId(null);
        }
    };

    const handleRecalculateAll = async () => {
        setRecalculating(true);
        setBannerMessage(null);
        try {
            const res = await fetch("/api/admin/ranking-moderation", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "recalculate" }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setBannerMessage(
                    `${data.updatedCount} classement(s) recalculé(s) avec le filtre de fiabilité.`
                );
                setReloadToken((t) => t + 1);
            } else {
                setBannerMessage(`Erreur : ${data.error || "Échec du recalcul"}`);
            }
        } catch {
            setBannerMessage("Erreur réseau lors du recalcul.");
        } finally {
            setRecalculating(false);
        }
    };

    const renderStatusBadge = (item: ModerationItem) => {
        if (item.rankingStatus === "excluded") {
            return (
                <Badge variant="destructive" className="gap-1">
                    <Ban className="h-3 w-3" />
                    Exclu
                </Badge>
            );
        }
        if (item.rankingStatus === "verified") {
            return (
                <Badge className="bg-blue-600 text-white gap-1">
                    <ShieldCheck className="h-3 w-3" />
                    Vérifié
                </Badge>
            );
        }
        if (item.reliabilityStatus === "flagged") {
            return (
                <Badge variant="destructive" className="gap-1">
                    <ShieldAlert className="h-3 w-3" />
                    Suspect ({item.anomalyScore})
                </Badge>
            );
        }
        if (item.reliabilityStatus === "incomplete") {
            return (
                <Badge variant="outline" className="border-amber-500/50 text-amber-600 dark:text-amber-400 gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    Incomplet
                </Badge>
            );
        }
        return (
            <Badge className="bg-emerald-600 text-white gap-1">
                <CheckCircle2 className="h-3 w-3" />
                Fiable
            </Badge>
        );
    };

    return (
        <div className="min-h-screen bg-background py-6 md:py-8">
            <div className="px-4 max-w-7xl mx-auto space-y-6">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3">
                            <ShieldAlert className="h-7 w-7 text-primary" />
                            Modération &amp; Fiabilité des Classements
                        </h1>
                        <p className="text-sm text-muted-foreground mt-1">
                            Détection automatique des anomalies, profils incomplets et signalements communautaires
                        </p>
                    </div>
                    <Button
                        onClick={handleRecalculateAll}
                        disabled={recalculating}
                        className="cursor-pointer self-start md:self-auto"
                    >
                        {recalculating ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                            <RefreshCw className="h-4 w-4 mr-2" />
                        )}
                        Recalculer tous les classements
                    </Button>
                </div>

                {bannerMessage && (
                    <Card className="border-primary/30 bg-primary/5">
                        <CardContent className="p-3 text-sm font-medium">{bannerMessage}</CardContent>
                    </Card>
                )}

                {/* Summary stats */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                    <Card>
                        <CardContent className="p-4">
                            <div className="text-xs text-muted-foreground">Suspects auto</div>
                            <div className="text-2xl font-bold text-destructive mt-1">{stats.flaggedCount}</div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-4">
                            <div className="text-xs text-muted-foreground">Signalés</div>
                            <div className="text-2xl font-bold text-amber-500 mt-1">{stats.reportedCount}</div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-4">
                            <div className="text-xs text-muted-foreground">Incomplets (&lt;70%)</div>
                            <div className="text-2xl font-bold mt-1">{stats.incompleteCount}</div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-4">
                            <div className="text-xs text-muted-foreground">Exclus (admin)</div>
                            <div className="text-2xl font-bold text-destructive mt-1">{stats.excludedCount}</div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-4">
                            <div className="text-xs text-muted-foreground">Vérifiés (admin)</div>
                            <div className="text-2xl font-bold text-blue-500 mt-1">{stats.verifiedCount}</div>
                        </CardContent>
                    </Card>
                </div>

                {/* Filters */}
                <Card>
                    <CardContent className="p-4 flex flex-col md:flex-row gap-3">
                        <div className="relative flex-1">
                            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Rechercher par nom, email, numéro étudiant..."
                                className="pl-9"
                            />
                        </div>
                        <Select value={statusFilter} onValueChange={setStatusFilter}>
                            <SelectTrigger className="w-full md:w-52 cursor-pointer">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="attention">À vérifier (suspects / signalés / exclus)</SelectItem>
                                <SelectItem value="flagged">Suspects &amp; signalés</SelectItem>
                                <SelectItem value="incomplete">Incomplets</SelectItem>
                                <SelectItem value="excluded">Exclus</SelectItem>
                                <SelectItem value="verified">Vérifiés</SelectItem>
                                <SelectItem value="all">Tous les semestres ({stats.totalEvaluated})</SelectItem>
                            </SelectContent>
                        </Select>
                        <Select value={yearFilter} onValueChange={setYearFilter}>
                            <SelectTrigger className="w-full md:w-40 cursor-pointer">
                                <SelectValue placeholder="Année" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Toutes années</SelectItem>
                                {availableYears.map((y) => (
                                    <SelectItem key={y} value={y}>
                                        {y}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Select value={filiereFilter} onValueChange={setFiliereFilter}>
                            <SelectTrigger className="w-full md:w-36 cursor-pointer">
                                <SelectValue placeholder="Filière" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Toutes filières</SelectItem>
                                {availableFilieres.map((f) => (
                                    <SelectItem key={f} value={f}>
                                        {f}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </CardContent>
                </Card>

                {/* Table */}
                <Card>
                    <CardHeader className="pb-3">
                        <CardTitle className="text-lg">
                            Profils évalués ({filteredItems.length})
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {loading ? (
                            <div className="flex items-center justify-center py-12">
                                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                            </div>
                        ) : filteredItems.length === 0 ? (
                            <div className="text-center py-12 text-sm text-muted-foreground">
                                Aucun profil ne correspond aux filtres sélectionnés.
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Étudiant</TableHead>
                                            <TableHead>Parcours</TableHead>
                                            <TableHead>Moyenne</TableHead>
                                            <TableHead>Complétion</TableHead>
                                            <TableHead>Statut &amp; Alertes</TableHead>
                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredItems.map((item) => {
                                            const isBusy = updatingUserId === item.userId;
                                            const fullName =
                                                `${item.firstName} ${item.lastName}`.trim() || item.email;

                                            return (
                                                <TableRow key={item.semesterId}>
                                                    <TableCell>
                                                        <div className="font-medium text-sm">{fullName}</div>
                                                        <div className="text-xs text-muted-foreground">
                                                            {item.email}
                                                            {item.studentNumber ? ` · #${item.studentNumber}` : ""}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell>
                                                        <div className="flex flex-wrap items-center gap-1">
                                                            <Badge variant="outline" className="text-xs">
                                                                {getDisplaySemesterShortLabel(item.filiere, item.semester)}
                                                            </Badge>
                                                            <Badge variant="secondary" className="text-xs">
                                                                {item.filiere} {item.groupe}
                                                            </Badge>
                                                            {item.branch && (
                                                                <Badge variant="outline" className="text-xs">
                                                                    {item.branch}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <div className="text-xs text-muted-foreground mt-0.5">
                                                            {item.academicYear}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="font-mono font-semibold">
                                                        {item.average.toFixed(2)}/20
                                                    </TableCell>
                                                    <TableCell>
                                                        <div className="text-sm font-medium">
                                                            {item.filledActiveGrades}/{item.totalActiveGrades} ({item.completionRate}%)
                                                        </div>
                                                        <div className="text-xs text-muted-foreground">
                                                            Total : {item.filledTotalGrades}/{item.totalTemplateGrades}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="max-w-xs">
                                                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                                            {renderStatusBadge(item)}
                                                            {item.reportCount > 0 && (
                                                                <Badge variant="outline" className="border-amber-500 text-amber-600 gap-1 text-xs">
                                                                    <Flag className="h-3 w-3" />
                                                                    {item.reportCount} signalement{item.reportCount > 1 ? "s" : ""}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        {item.reasons.length > 0 && (
                                                            <div className="text-xs text-muted-foreground space-y-0.5">
                                                                {item.reasons.map((r, idx) => (
                                                                    <div key={idx}>• {r}</div>
                                                                ))}
                                                            </div>
                                                        )}
                                                        {item.reportReasons.length > 0 && (
                                                            <div className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
                                                                Signalement : {item.reportReasons.join(" / ")}
                                                            </div>
                                                        )}
                                                        {item.moderationNote && (
                                                            <div className="text-xs text-muted-foreground italic mt-0.5">
                                                                Note admin : {item.moderationNote}
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <div className="inline-flex items-center gap-1.5">
                                                            <Button
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() => openInspectDialog(item)}
                                                                title="Inspecter les détails et modérer avec note"
                                                                className="h-8 px-2 text-xs cursor-pointer"
                                                            >
                                                                <Eye className="h-3.5 w-3.5 mr-1" />
                                                                Inspecter
                                                            </Button>
                                                            {item.rankingStatus !== "verified" && (
                                                                <Button
                                                                    size="sm"
                                                                    variant="outline"
                                                                    disabled={isBusy}
                                                                    onClick={() => handleModerate(item.userId, "verified", item.moderationNote)}
                                                                    title="Marquer comme profil vérifié (bypass détection auto)"
                                                                    className="h-8 px-2 text-xs cursor-pointer"
                                                                >
                                                                    {isBusy ? (
                                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                    ) : (
                                                                        <ShieldCheck className="h-3.5 w-3.5 mr-1 text-blue-600" />
                                                                    )}
                                                                    Vérifier
                                                                </Button>
                                                            )}
                                                            {item.rankingStatus !== "excluded" && (
                                                                <Button
                                                                    size="sm"
                                                                    variant="destructive"
                                                                    disabled={isBusy}
                                                                    onClick={() => handleModerate(item.userId, "excluded", item.moderationNote)}
                                                                    title="Exclure des classements publics"
                                                                    className="h-8 px-2 text-xs cursor-pointer"
                                                                >
                                                                    <Ban className="h-3.5 w-3.5 mr-1" />
                                                                    Exclure
                                                                </Button>
                                                            )}
                                                            {item.rankingStatus !== "normal" && (
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    disabled={isBusy}
                                                                    onClick={() => handleModerate(item.userId, "normal", item.moderationNote)}
                                                                    title="Remettre en statut normal"
                                                                    className="h-8 px-2 text-xs cursor-pointer"
                                                                >
                                                                    <RotateCcw className="h-3.5 w-3.5" />
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </CardContent>
                </Card>
                {/* Inspection & Moderation Note Dialog */}
                <Dialog open={inspectingItem !== null} onOpenChange={(open) => !open && setInspectingItem(null)}>
                    <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                        {inspectingItem && (
                            <>
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2 flex-wrap">
                                        <span>
                                            {`${inspectingItem.firstName} ${inspectingItem.lastName}`.trim() || inspectingItem.email}
                                        </span>
                                        {renderStatusBadge(inspectingItem)}
                                    </DialogTitle>
                                    <DialogDescription>
                                        {inspectingItem.email}
                                        {inspectingItem.studentNumber ? ` · #${inspectingItem.studentNumber}` : ""} ·{" "}
                                        {inspectingItem.cursus} {inspectingItem.filiere} {inspectingItem.groupe} ·{" "}
                                        {getDisplaySemesterShortLabel(inspectingItem.filiere, inspectingItem.semester)} ({inspectingItem.academicYear})
                                    </DialogDescription>
                                </DialogHeader>

                                <div className="space-y-4 py-2 text-sm">
                                    {/* Key metrics */}
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                                        <div className="rounded-lg bg-muted/50 p-2.5">
                                            <div className="text-[11px] text-muted-foreground">Moyenne</div>
                                            <div className="font-mono font-bold text-base">
                                                {inspectingItem.average.toFixed(2)}/20
                                            </div>
                                        </div>
                                        <div className="rounded-lg bg-muted/50 p-2.5">
                                            <div className="text-[11px] text-muted-foreground">Complétion</div>
                                            <div className="font-bold text-base">{inspectingItem.completionRate}%</div>
                                            <div className="text-[10px] text-muted-foreground">
                                                {inspectingItem.filledActiveGrades}/{inspectingItem.totalActiveGrades} actives
                                            </div>
                                        </div>
                                        <div className="rounded-lg bg-muted/50 p-2.5">
                                            <div className="text-[11px] text-muted-foreground">Score anomalie</div>
                                            <div className="font-bold text-base">{inspectingItem.anomalyScore}</div>
                                        </div>
                                        <div className="rounded-lg bg-muted/50 p-2.5">
                                            <div className="text-[11px] text-muted-foreground">Signalements</div>
                                            <div className="font-bold text-base">{inspectingItem.reportCount}</div>
                                        </div>
                                    </div>

                                    {/* Auto-detection & community reports */}
                                    {(inspectingItem.reasons.length > 0 || inspectingItem.reportReasons.length > 0) && (
                                        <div className="rounded-lg border p-3 space-y-2 text-xs">
                                            {inspectingItem.reasons.length > 0 && (
                                                <div>
                                                    <div className="font-semibold mb-1">Alertes automatiques :</div>
                                                    <ul className="list-disc ml-4 space-y-0.5 text-muted-foreground">
                                                        {inspectingItem.reasons.map((r, i) => (
                                                            <li key={i}>{r}</li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            )}
                                            {inspectingItem.reportReasons.length > 0 && (
                                                <div>
                                                    <div className="font-semibold text-amber-600 dark:text-amber-400 mb-1">
                                                        Motifs de signalement :
                                                    </div>
                                                    <ul className="list-disc ml-4 space-y-0.5 text-amber-600 dark:text-amber-400">
                                                        {inspectingItem.reportReasons.map((r, i) => (
                                                            <li key={i}>{r}</li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Detailed UE / module grades when available */}
                                    {inspectingItem.ues && inspectingItem.ues.length > 0 && (
                                        <div className="space-y-2">
                                            <Label className="text-xs font-semibold">Détail des UEs &amp; Modules</Label>
                                            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                                                {inspectingItem.ues.map((ue) => (
                                                    <div key={ue.id} className="rounded-md border p-2.5 text-xs space-y-1.5">
                                                        <div className="flex items-center justify-between font-semibold">
                                                            <span>{ue.name}</span>
                                                            <span className="font-mono">
                                                                {typeof ue.average === "number" ? `${ue.average.toFixed(2)}/20` : "—"}
                                                            </span>
                                                        </div>
                                                        <div className="divide-y divide-border/50">
                                                            {ue.modules.map((mod) => (
                                                                <div key={mod.id} className="py-1 flex items-center justify-between gap-2 text-muted-foreground">
                                                                    <span className="truncate">{mod.name}</span>
                                                                    <span className="font-mono shrink-0 text-foreground">
                                                                        {typeof mod.average === "number" ? `${mod.average.toFixed(2)}/20` : "—"}
                                                                    </span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Account-scope notice */}
                                    <div className="rounded-lg bg-muted/40 border border-border/60 p-3 text-xs text-muted-foreground flex items-start gap-2">
                                        <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
                                        <span>
                                            <strong>Portée du statut :</strong> Le statut de modération (<code>rankingStatus</code>) s&apos;applique à l&apos;ensemble du <strong>compte utilisateur</strong> et impacte tous ses semestres dans les classements publics.
                                        </span>
                                    </div>

                                    {/* Moderation note input */}
                                    <div className="space-y-1.5">
                                        <Label htmlFor="moderation-note" className="text-xs font-semibold">
                                            Note de modération interne (max 300 car.)
                                        </Label>
                                        <textarea
                                            id="moderation-note"
                                            rows={3}
                                            maxLength={300}
                                            value={moderationNoteDraft}
                                            onChange={(e) => setModerationNoteDraft(e.target.value)}
                                            placeholder="Ex: Relevé officiel vérifié par mail, ou notes incohérentes confirmées..."
                                            className="w-full rounded-md border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
                                        />
                                    </div>
                                </div>

                                <DialogFooter className="flex-wrap gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => setInspectingItem(null)}
                                        className="cursor-pointer"
                                    >
                                        Fermer
                                    </Button>
                                    {inspectingItem.rankingStatus !== "normal" && (
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            disabled={updatingUserId === inspectingItem.userId}
                                            onClick={() =>
                                                void handleModerate(inspectingItem.userId, "normal", moderationNoteDraft)
                                            }
                                            className="cursor-pointer"
                                        >
                                            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                                            Remettre normal
                                        </Button>
                                    )}
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={updatingUserId === inspectingItem.userId}
                                        onClick={() =>
                                            void handleModerate(inspectingItem.userId, "verified", moderationNoteDraft)
                                        }
                                        className="cursor-pointer"
                                    >
                                        <ShieldCheck className="h-3.5 w-3.5 mr-1.5 text-blue-600" />
                                        Marquer vérifié
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="destructive"
                                        disabled={updatingUserId === inspectingItem.userId}
                                        onClick={() =>
                                            void handleModerate(inspectingItem.userId, "excluded", moderationNoteDraft)
                                        }
                                        className="cursor-pointer"
                                    >
                                        <Ban className="h-3.5 w-3.5 mr-1.5" />
                                        Exclure
                                    </Button>
                                </DialogFooter>
                            </>
                        )}
                    </DialogContent>
                </Dialog>
            </div>
        </div>
    );
}
