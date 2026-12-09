"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Activity,
    Crown,
    FileEdit,
    Inbox,
    Loader2,
    Megaphone,
    ShieldAlert,
    ShieldCheck,
    Trash2,
    Trophy,
    Users,
} from "lucide-react";
import {
    DelegateRole,
    GovernanceRequest,
    GroupScope,
    PromoScope,
} from "@lib/governance/types";
import DelegateOverviewTab from "@components/delegates/DelegateOverviewTab";
import DelegateTemplatesTab from "@components/delegates/DelegateTemplatesTab";
import DelegateTeamTab from "@components/delegates/DelegateTeamTab";
import DelegateModerationTab from "@components/delegates/DelegateModerationTab";
import DelegateOfficialRankingsTab from "@components/delegates/DelegateOfficialRankingsTab";
import DelegateAnnouncementsTab from "@components/delegates/DelegateAnnouncementsTab";
import RequestNewPathDialog from "@components/dialogs/RequestNewPathDialog";
import { toast } from "@components/ui/ToastProvider";

interface DelegatesHubPageProps {
    userId: string;
    userName: string;
    isAdmin: boolean;
    isPromoLeadAny: boolean;
    roles: DelegateRole[];
    promoScopes: PromoScope[];
    groupScopes: GroupScope[];
}

export default function DelegatesHubPage({
    userId,
    userName,
    isAdmin,
    isPromoLeadAny,
    roles,
    promoScopes,
    groupScopes,
}: DelegatesHubPageProps) {
    const [activeTab, setActiveTab] = useState("overview");
    const [myRequests, setMyRequests] = useState<GovernanceRequest[]>([]);
    const [loadingRequests, setLoadingRequests] = useState(false);
    const [withdrawingId, setWithdrawingId] = useState<string | null>(null);

    const loadMyRequests = useCallback(async () => {
        try {
            const res = await fetch("/api/governance/requests?mine=true");
            const data = await res.json();
            if (data.success) {
                setMyRequests(data.requests || []);
            }
        } catch {
            // ignore
        } finally {
            setLoadingRequests(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            if (!cancelled) await loadMyRequests();
        };
        void run();
        return () => {
            cancelled = true;
        };
    }, [loadMyRequests]);

    const handleWithdrawRequest = async (requestId: string) => {
        setWithdrawingId(requestId);
        try {
            const res = await fetch(
                `/api/governance/requests?requestId=${encodeURIComponent(requestId)}`,
                { method: "DELETE" }
            );
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Impossible d'annuler cette requête");
                return;
            }
            toast.success("Requête annulée");
            await loadMyRequests();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setWithdrawingId(null);
        }
    };

    const pendingCount = myRequests.filter((r) => r.status === "pending").length;

    return (
        <div className="min-h-screen bg-background py-8">
            <div className="max-w-7xl mx-auto px-4 space-y-6">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-3">
                            <ShieldCheck className="h-8 w-8 text-primary" />
                            <h1 className="text-3xl font-bold">Espace Délégué</h1>
                        </div>
                        <p className="text-muted-foreground mt-1">
                            Bienvenue {userName} — pilotez la santé de votre promo, vos maquettes, votre équipe et la fiabilité des classements.
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        {isAdmin && (
                            <Badge className="bg-primary text-primary-foreground gap-1">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Admin
                            </Badge>
                        )}
                        {roles.map((r) => (
                            <Badge
                                key={r._id}
                                variant={r.role === "group_delegate" ? "default" : "secondary"}
                                className="gap-1"
                            >
                                {(r.role === "group_delegate" || r.hasPromoLeadDelegation) && (
                                    <Crown className="h-3 w-3 text-amber-400" />
                                )}
                                {r.scope.filiere} {r.scope.groupe} ({r.scope.academicYear}) ·{" "}
                                {r.role === "group_delegate"
                                    ? "Titulaire (Chef de promo)"
                                    : r.hasPromoLeadDelegation
                                    ? "Suppléant (Co-délégué Chef)"
                                    : "Suppléant"}
                            </Badge>
                        ))}
                    </div>
                </div>

                {/* Main Navigation Tabs */}
                <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
                    <TabsList className="flex flex-wrap h-auto gap-1 w-full justify-start">
                        <TabsTrigger value="overview" className="cursor-pointer gap-1.5">
                            <Activity className="h-4 w-4" />
                            Vue d&apos;ensemble
                        </TabsTrigger>
                        <TabsTrigger value="templates" className="cursor-pointer gap-1.5">
                            <FileEdit className="h-4 w-4" />
                            Maquettes
                        </TabsTrigger>
                        <TabsTrigger value="team" className="cursor-pointer gap-1.5">
                            <Users className="h-4 w-4" />
                            Équipe & Rôles
                        </TabsTrigger>
                        {isPromoLeadAny && (
                            <TabsTrigger value="moderation" className="cursor-pointer gap-1.5">
                                <ShieldAlert className="h-4 w-4" />
                                Modération
                            </TabsTrigger>
                        )}
                        {isPromoLeadAny && promoScopes.length > 0 && (
                            <TabsTrigger value="rankings" className="cursor-pointer gap-1.5">
                                <Trophy className="h-4 w-4" />
                                Classements officiels
                            </TabsTrigger>
                        )}
                        <TabsTrigger value="announcements" className="cursor-pointer gap-1.5">
                            <Megaphone className="h-4 w-4" />
                            Annonces Flash
                        </TabsTrigger>
                        <TabsTrigger value="requests" className="cursor-pointer gap-1.5">
                            <Inbox className="h-4 w-4" />
                            Mes requêtes
                            {pendingCount > 0 && (
                                <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">
                                    {pendingCount}
                                </Badge>
                            )}
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent value="overview">
                        <DelegateOverviewTab
                            promoScopes={promoScopes}
                            groupScopes={groupScopes}
                            isAdmin={isAdmin}
                            isPromoLeadAny={isPromoLeadAny}
                            onNavigateTab={setActiveTab}
                        />
                    </TabsContent>

                    <TabsContent value="templates">
                        <DelegateTemplatesTab
                            isAdmin={isAdmin}
                            onRequestCreated={() => {
                                void loadMyRequests();
                            }}
                        />
                    </TabsContent>

                    <TabsContent value="team">
                        <DelegateTeamTab
                            currentUserId={userId}
                            isAdmin={isAdmin}
                            isPromoLeadAny={isPromoLeadAny}
                            myRoles={roles}
                        />
                    </TabsContent>

                    {isPromoLeadAny && (
                        <TabsContent value="moderation">
                            <DelegateModerationTab promoScopes={promoScopes} isAdmin={isAdmin} />
                        </TabsContent>
                    )}

                    {isPromoLeadAny && promoScopes.length > 0 && (
                        <TabsContent value="rankings">
                            <DelegateOfficialRankingsTab
                                promoScopes={promoScopes}
                                onSubmitted={() => {
                                    void loadMyRequests();
                                }}
                            />
                        </TabsContent>
                    )}

                    <TabsContent value="announcements">
                        <DelegateAnnouncementsTab
                            promoScopes={promoScopes}
                            groupScopes={groupScopes}
                            isAdmin={isAdmin}
                            isPromoLeadAny={isPromoLeadAny}
                        />
                    </TabsContent>

                    <TabsContent value="requests">
                        <Card>
                            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <CardTitle className="text-base">Suivi de mes requêtes</CardTitle>
                                    <CardDescription>
                                        Modifications de semestres verrouillés, soumissions de classements officiels, candidatures et demandes de parcours.
                                    </CardDescription>
                                </div>
                                <RequestNewPathDialog
                                    triggerLabel="Demander un nouveau parcours"
                                    triggerVariant="outline"
                                    onSubmitted={() => {
                                        void loadMyRequests();
                                    }}
                                />
                            </CardHeader>
                            <CardContent>
                                {loadingRequests ? (
                                    <div className="flex justify-center py-8">
                                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                                    </div>
                                ) : myRequests.length === 0 ? (
                                    <p className="text-sm text-muted-foreground text-center py-8">
                                        Vous n&apos;avez soumis aucune requête pour le moment.
                                    </p>
                                ) : (
                                    <div className="space-y-3">
                                        {myRequests.map((req) => (
                                            <div key={req._id} className="rounded-lg border p-3.5 space-y-2">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Badge variant="outline">
                                                            {req.type === "template_change"
                                                                ? "Modif template"
                                                                : req.type === "official_ranking_submission"
                                                                ? "Classement officiel"
                                                                : req.type === "delegate_application"
                                                                ? "Candidature délégué"
                                                                : "Nouveau parcours"}
                                                        </Badge>
                                                        <span className="text-sm font-medium">
                                                            {req.scope.cursus} {req.scope.filiere}
                                                            {req.scope.groupe ? ` · ${req.scope.groupe}` : ""} ({req.scope.academicYear})
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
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
                                                        {req.status === "pending" && (
                                                            <Button
                                                                size="sm"
                                                                variant="ghost"
                                                                className="h-7 px-2 text-xs text-destructive hover:text-destructive cursor-pointer"
                                                                disabled={withdrawingId === req._id}
                                                                onClick={() => handleWithdrawRequest(req._id)}
                                                            >
                                                                {withdrawingId === req._id ? (
                                                                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                                                ) : (
                                                                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                                                                )}
                                                                Annuler
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                                {req.reason && (
                                                    <p className="text-xs text-muted-foreground">{req.reason}</p>
                                                )}
                                                {req.templateChangePayload?.diffSummary &&
                                                    req.templateChangePayload.diffSummary.length > 0 && (
                                                        <div className="rounded bg-muted/40 p-2.5 text-xs space-y-1">
                                                            <p className="font-medium text-muted-foreground">
                                                                Modifications proposées (S{req.templateChangePayload.semester}) :
                                                            </p>
                                                            <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                                                                {req.templateChangePayload.diffSummary.map((line, i) => (
                                                                    <li key={i}>{line}</li>
                                                                ))}
                                                            </ul>
                                                        </div>
                                                    )}
                                                {req.reviewNote && (
                                                    <p className="text-xs bg-muted/50 rounded p-2">
                                                        <strong>Réponse :</strong> {req.reviewNote}
                                                    </p>
                                                )}
                                                <p className="text-[11px] text-muted-foreground">
                                                    Soumise le {new Date(req.createdAt).toLocaleDateString("fr-FR")}
                                                </p>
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
