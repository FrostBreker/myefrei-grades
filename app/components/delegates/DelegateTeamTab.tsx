"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
    AlertTriangle,
    CheckCircle2,
    Crown,
    Loader2,
    Search,
    ShieldCheck,
    Trash2,
    UserCheck,
    UserPlus,
    XCircle,
} from "lucide-react";
import { DelegateRole, GovernanceRequest, GroupScope } from "@lib/governance/types";
import { Cursus } from "@lib/grades/types";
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

interface DelegateTeamTabProps {
    currentUserId: string;
    isAdmin: boolean;
    isPromoLeadAny: boolean;
    myRoles: DelegateRole[];
}

export default function DelegateTeamTab({
    isAdmin,
    isPromoLeadAny,
    myRoles,
}: DelegateTeamTabProps) {
    const [roles, setRoles] = useState<DelegateRole[]>([]);
    const [groups, setGroups] = useState<GroupSlot[]>([]);
    const [pendingApplications, setPendingApplications] = useState<GovernanceRequest[]>([]);
    const [loading, setLoading] = useState(true);

    const [selectedGroupKey, setSelectedGroupKey] = useState("");
    const [selectedRoleType, setSelectedRoleType] = useState<"group_delegate" | "group_deputy">(
        "group_delegate"
    );
    const [userQuery, setUserQuery] = useState("");
    const [searchResults, setSearchResults] = useState<SearchUser[]>([]);
    const [searching, setSearching] = useState(false);
    const [assigningId, setAssigningId] = useState<string | null>(null);
    const [togglingDelegationId, setTogglingDelegationId] = useState<string | null>(null);
    const [reviewingAppId, setReviewingAppId] = useState<string | null>(null);

    // AlertDialog state for role revocation (replaces window.confirm)
    const [revokeTarget, setRevokeTarget] = useState<DelegateRole | null>(null);

    const loadRoles = useCallback(async () => {
        try {
            const promises: Promise<Response>[] = [fetch("/api/governance/roles")];
            if (isPromoLeadAny || isAdmin) {
                promises.push(
                    fetch("/api/governance/requests?scope=promo&type=delegate_application&status=pending")
                );
            }
            const [rolesRes, appsRes] = await Promise.all(promises);
            const rolesData = await rolesRes.json();
            if (rolesData.success) {
                setRoles(rolesData.roles || []);
                setGroups(rolesData.groups || []);
            }
            if (appsRes) {
                const appsData = await appsRes.json();
                if (appsData.success) {
                    setPendingApplications(appsData.requests || []);
                }
            }
        } catch {
            toast.error("Erreur lors du chargement de l'équipe");
        } finally {
            setLoading(false);
        }
    }, [isPromoLeadAny, isAdmin]);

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
        if (!isPromoLeadAny || userQuery.trim().length < (isAdmin ? 2 : 3)) {
            return;
        }
        const timer = setTimeout(async () => {
            setSearching(true);
            try {
                const res = await fetch(
                    `/api/governance/users/search?q=${encodeURIComponent(userQuery.trim())}`
                );
                const data = await res.json();
                if (data.success) setSearchResults(data.users || []);
            } catch {
                // ignore
            } finally {
                setSearching(false);
            }
        }, 250);
        return () => clearTimeout(timer);
    }, [userQuery, isPromoLeadAny, isAdmin]);

    const isMyPrimaryGroup = useCallback(
        (scope: GroupScope) => {
            if (isAdmin) return true;
            return myRoles.some(
                (r) =>
                    r.active &&
                    r.role === "group_delegate" &&
                    r.scope.academicYear === scope.academicYear &&
                    r.scope.cursus === scope.cursus &&
                    r.scope.filiere === scope.filiere &&
                    r.scope.groupe === scope.groupe
            );
        },
        [isAdmin, myRoles]
    );

    const handleAssign = async (targetUser: SearchUser) => {
        const chosen = groups.find(
            (g) => `${g.academicYear}::${g.cursus}::${g.filiere}::${g.groupe}` === selectedGroupKey
        );
        if (!chosen) {
            toast.error("Choisissez un groupe cible");
            return;
        }
        setAssigningId(targetUser._id);
        try {
            const res = await fetch("/api/governance/roles", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    targetUserId: targetUser._id,
                    role: selectedRoleType,
                    scope: {
                        academicYear: chosen.academicYear,
                        cursus: chosen.cursus,
                        filiere: chosen.filiere,
                        groupe: chosen.groupe,
                    },
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de la nomination");
                return;
            }
            toast.success(
                `${targetUser.name} nommé ${
                    selectedRoleType === "group_delegate"
                        ? "Délégué titulaire (Chef de promo)"
                        : "Délégué suppléant"
                } sur ${chosen.groupe}`
            );
            setUserQuery("");
            setSearchResults([]);
            await loadRoles();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setAssigningId(null);
        }
    };

    const confirmRevoke = async () => {
        if (!revokeTarget) return;
        const role = revokeTarget;
        setRevokeTarget(null);
        try {
            const res = await fetch(`/api/governance/roles?roleId=${encodeURIComponent(role._id)}`, {
                method: "DELETE",
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Impossible de révoquer");
                return;
            }
            toast.success("Rôle révoqué");
            await loadRoles();
        } catch {
            toast.error("Erreur réseau");
        }
    };

    const handleToggleCoDelegation = async (deputyRole: DelegateRole) => {
        const nextVal = !deputyRole.hasPromoLeadDelegation;
        setTogglingDelegationId(deputyRole._id);
        try {
            const res = await fetch("/api/governance/roles", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    deputyRoleId: deputyRole._id,
                    hasPromoLeadDelegation: nextVal,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Impossible de modifier la co-délégation");
                return;
            }
            toast.success(
                nextVal
                    ? `Pouvoir Chef de promo co-délégué à ${deputyRole.userName || deputyRole.userEmail}`
                    : `Co-délégation révoquée pour ${deputyRole.userName || deputyRole.userEmail}`
            );
            await loadRoles();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setTogglingDelegationId(null);
        }
    };

    const handleReviewApplication = async (
        req: GovernanceRequest,
        decision: "approved" | "rejected"
    ) => {
        setReviewingAppId(req._id);
        try {
            const res = await fetch("/api/governance/requests", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    requestId: req._id,
                    decision,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Impossible de traiter la candidature");
                return;
            }
            toast.success(
                decision === "approved"
                    ? data.detail || "Candidature approuvée !"
                    : "Candidature refusée"
            );
            await loadRoles();
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setReviewingAppId(null);
        }
    };

    const promosGrouped = useMemo(() => {
        const map = new Map<
            string,
            { key: string; academicYear: string; cursus: Cursus; filiere: string; groups: GroupSlot[] }
        >();
        for (const g of groups) {
            const key = `${g.academicYear}::${g.cursus}::${g.filiere}`;
            const cur = map.get(key) ?? {
                key,
                academicYear: g.academicYear,
                cursus: g.cursus,
                filiere: g.filiere,
                groups: [],
            };
            cur.groups.push(g);
            map.set(key, cur);
        }
        return Array.from(map.values());
    }, [groups]);

    if (loading) {
        return (
            <div className="flex justify-center py-12">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Pending Delegate Applications for Promo Leads */}
            {(isPromoLeadAny || isAdmin) && pendingApplications.length > 0 && (
                <Card className="border-amber-500/40 bg-amber-500/5">
                    <CardHeader className="pb-3">
                        <CardTitle className="text-base flex items-center gap-2">
                            <UserCheck className="h-5 w-5 text-amber-600" />
                            Candidatures délégués en attente ({pendingApplications.length})
                        </CardTitle>
                        <CardDescription>
                            Des étudiants se sont portés volontaires sur des groupes de votre promo. Approuvez-les en 1 clic.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2.5">
                        {pendingApplications.map((app) => (
                            <div
                                key={app._id}
                                className="rounded-lg border bg-background p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                                <div className="space-y-1 text-xs">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-semibold text-sm">{app.requesterName}</span>
                                        <Badge variant="outline">
                                            {app.scope.filiere} · {app.scope.groupe} ({app.scope.academicYear})
                                        </Badge>
                                        <Badge variant="secondary">
                                            {app.delegateApplicationPayload?.role === "group_deputy"
                                                ? "Suppléant"
                                                : "Titulaire"}
                                        </Badge>
                                    </div>
                                    <p className="text-muted-foreground">{app.requesterEmail}</p>
                                    {(app.delegateApplicationPayload?.motivation || app.reason) && (
                                        <p className="text-foreground italic">
                                            « {app.delegateApplicationPayload?.motivation || app.reason} »
                                        </p>
                                    )}
                                </div>
                                <div className="flex gap-2 shrink-0">
                                    <Button
                                        size="sm"
                                        disabled={reviewingAppId === app._id}
                                        onClick={() => handleReviewApplication(app, "approved")}
                                        className="cursor-pointer gap-1"
                                    >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Approuver
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={reviewingAppId === app._id}
                                        onClick={() => handleReviewApplication(app, "rejected")}
                                        className="cursor-pointer gap-1"
                                    >
                                        <XCircle className="h-3.5 w-3.5" />
                                        Refuser
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            )}

            {isPromoLeadAny && (
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                            <UserPlus className="h-5 w-5 text-primary" />
                            Nommer un délégué dans la promo
                        </CardTitle>
                        <CardDescription>
                            Chaque groupe doit idéalement avoir au moins 1 Délégué titulaire (= Chef de promo) et 1
                            Délégué suppléant.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <Select value={selectedGroupKey} onValueChange={setSelectedGroupKey}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Choisir un groupe..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {groups.map((g) => {
                                        const key = `${g.academicYear}::${g.cursus}::${g.filiere}::${g.groupe}`;
                                        return (
                                            <SelectItem key={key} value={key}>
                                                {g.academicYear} · {g.filiere} — {g.groupe}
                                            </SelectItem>
                                        );
                                    })}
                                </SelectContent>
                            </Select>

                            <Select
                                value={selectedRoleType}
                                onValueChange={(v) =>
                                    setSelectedRoleType(v as "group_delegate" | "group_deputy")
                                }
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
                                    value={userQuery}
                                    onChange={(e) => {
                                        const v = e.target.value;
                                        setUserQuery(v);
                                        if (v.trim().length < 2) setSearchResults([]);
                                    }}
                                    placeholder={isAdmin ? "Nom, email ou n° étudiant..." : "Nom d'un étudiant de ta promo (3 lettres min.)"}
                                    className="pl-9"
                                />
                            </div>
                        </div>

                        {searching && (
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
                                                {[u.email, u.studentNumber ? `N° ${u.studentNumber}` : ""]
                                                    .filter(Boolean)
                                                    .join(" · ")}
                                            </p>
                                        </div>
                                        <Button
                                            size="sm"
                                            disabled={!selectedGroupKey || assigningId === u._id}
                                            onClick={() => handleAssign(u)}
                                            className="cursor-pointer"
                                        >
                                            {assigningId === u._id ? (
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
            )}

            {promosGrouped.length === 0 ? (
                <Card>
                    <CardContent className="py-10 text-center text-muted-foreground space-y-3">
                        <p>
                            {isAdmin
                                ? "Aucun groupe trouvé pour votre promotion actuelle."
                                : "Aucun groupe accessible sur votre périmètre pour le moment."}
                        </p>
                        {isAdmin && (
                            <Button variant="outline" size="sm" asChild>
                                <Link href="/admin/governance">
                                    Gérer toutes les promos dans l&apos;admin
                                </Link>
                            </Button>
                        )}
                    </CardContent>
                </Card>
            ) : (
                promosGrouped.map((promo) => (
                    <Card key={promo.key}>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">
                                {promo.cursus} {promo.filiere} — {promo.academicYear}
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {promo.groups.map((g) => {
                                    const groupRoles = roles.filter(
                                        (r) =>
                                            r.scope.academicYear === g.academicYear &&
                                            r.scope.cursus === g.cursus &&
                                            r.scope.filiere === g.filiere &&
                                            r.scope.groupe === g.groupe
                                    );
                                    const delegates = groupRoles.filter(
                                        (r) => r.role === "group_delegate"
                                    );
                                    const deputies = groupRoles.filter((r) => r.role === "group_deputy");
                                    const canDelegateToDeputy = isMyPrimaryGroup({
                                        academicYear: g.academicYear,
                                        cursus: g.cursus,
                                        filiere: g.filiere,
                                        groupe: g.groupe,
                                    });

                                    return (
                                        <div
                                            key={g.templateId}
                                            className="rounded-lg border p-3.5 space-y-3 bg-muted/15"
                                        >
                                            <div className="flex items-center justify-between">
                                                <h3 className="font-semibold text-sm">{g.groupe}</h3>
                                                {(delegates.length === 0 || deputies.length === 0) && (
                                                    <Badge
                                                        variant="outline"
                                                        className="text-[10px] border-amber-500 text-amber-600 gap-1"
                                                    >
                                                        <AlertTriangle className="h-3 w-3" />
                                                        Slot vacant
                                                    </Badge>
                                                )}
                                            </div>

                                            {/* Titulaire slot */}
                                            <div className="space-y-1">
                                                <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                                                    <Crown className="h-3 w-3 text-amber-500" />
                                                    Titulaire (Chef de promo)
                                                </p>
                                                {delegates.length === 0 ? (
                                                    <p className="text-xs text-muted-foreground italic">
                                                        Non assigné
                                                    </p>
                                                ) : (
                                                    delegates.map((r) => (
                                                        <div
                                                            key={r._id}
                                                            className="flex items-center justify-between gap-2 rounded border bg-background px-2.5 py-1.5 text-xs"
                                                        >
                                                            <span className="font-medium truncate">
                                                                {r.userName || r.userEmail}
                                                            </span>
                                                            {isPromoLeadAny && (
                                                                <Button
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="h-6 w-6 cursor-pointer shrink-0"
                                                                    onClick={() => setRevokeTarget(r)}
                                                                    title="Révoquer"
                                                                >
                                                                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                                                </Button>
                                                            )}
                                                        </div>
                                                    ))
                                                )}
                                            </div>

                                            {/* Suppléant slot */}
                                            <div className="space-y-1">
                                                <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                                                    Suppléant
                                                </p>
                                                {deputies.length === 0 ? (
                                                    <p className="text-xs text-muted-foreground italic">
                                                        Non assigné
                                                    </p>
                                                ) : (
                                                    deputies.map((r) => (
                                                        <div
                                                            key={r._id}
                                                            className="rounded border bg-background px-2.5 py-2 text-xs space-y-2"
                                                        >
                                                            <div className="flex items-center justify-between gap-2">
                                                                <div className="min-w-0">
                                                                    <p className="font-medium truncate">
                                                                        {r.userName || r.userEmail}
                                                                    </p>
                                                                    {r.hasPromoLeadDelegation && (
                                                                        <Badge
                                                                            variant="outline"
                                                                            className="mt-1 text-[10px] px-1.5 py-0 border-amber-500 text-amber-600"
                                                                        >
                                                                            Pouvoir Chef de promo actif
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                                {isPromoLeadAny && (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-6 w-6 cursor-pointer shrink-0"
                                                                        onClick={() => setRevokeTarget(r)}
                                                                        title="Révoquer"
                                                                    >
                                                                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                                                    </Button>
                                                                )}
                                                            </div>

                                                            {canDelegateToDeputy && (
                                                                <Button
                                                                    size="sm"
                                                                    variant={
                                                                        r.hasPromoLeadDelegation
                                                                            ? "outline"
                                                                            : "secondary"
                                                                    }
                                                                    disabled={togglingDelegationId === r._id}
                                                                    onClick={() => handleToggleCoDelegation(r)}
                                                                    className="w-full h-7 text-[11px] cursor-pointer"
                                                                >
                                                                    {togglingDelegationId === r._id ? (
                                                                        <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                                                    ) : (
                                                                        <ShieldCheck className="h-3 w-3 mr-1" />
                                                                    )}
                                                                    {r.hasPromoLeadDelegation
                                                                        ? "Retirer la co-délégation Chef"
                                                                        : "Co-déléguer pouvoir Chef de promo"}
                                                                </Button>
                                                            )}
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </CardContent>
                    </Card>
                ))
            )}

            {/* Revoke Confirmation AlertDialog */}
            <AlertDialog
                open={Boolean(revokeTarget)}
                onOpenChange={(open) => !open && setRevokeTarget(null)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Révoquer ce rôle de délégué ?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {revokeTarget
                                ? `Êtes-vous sûr de vouloir révoquer le rôle de ${
                                      revokeTarget.userName || revokeTarget.userEmail
                                  } sur ${revokeTarget.scope.filiere} ${revokeTarget.scope.groupe} ?`
                                : ""}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="cursor-pointer">Annuler</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmRevoke}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90 cursor-pointer"
                        >
                            Révoquer
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
