"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
    Users,
    Search,
    Loader2,
    ChevronLeft,
    ChevronRight,
    Mail,
    GraduationCap,
    Hash,
    Calendar,
    Pencil,
    CheckCircle2,
    AlertCircle,
    ShieldCheck,
    Ban,
    KeyRound,
    Copy,
} from "lucide-react";
import { getCurrentAcademicYear } from "@lib/grades/utils";
import { UserRankingStatus } from "@lib/user/types";
import { toast } from "@components/ui/ToastProvider";

interface User {
    _id: string;
    firstName: string;
    lastName: string;
    email: string;
    studentNumber: string;
    image: string;
    createdAt: string | null;
    lastLogin: string | null;
    cursus: string;
    filiere: string;
    groupe: string;
    academicYear: string;
    emailVerified?: boolean | string | null;
    rankingStatus?: UserRankingStatus;
}

interface Pagination {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export default function AdminUsersPage() {
    const [users, setUsers] = useState<User[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [searchInput, setSearchInput] = useState("");
    const [pagination, setPagination] = useState<Pagination>({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
    });
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [pathForm, setPathForm] = useState({
        cursus: "PGE",
        filiere: "",
        groupe: "",
        branch: "",
        academicYear: getCurrentAcademicYear(),
    });
    const [savingPath, setSavingPath] = useState(false);
    const [magicLinkUser, setMagicLinkUser] = useState<User | null>(null);
    const [magicLink, setMagicLink] = useState<{ url: string; expiresAt: string } | null>(null);
    const [generatingLink, setGeneratingLink] = useState(false);

    const openMagicLinkDialog = (user: User) => {
        setMagicLink(null);
        setMagicLinkUser(user);
    };

    const handleGenerateMagicLink = async () => {
        if (!magicLinkUser) return;
        setGeneratingLink(true);
        try {
            const response = await fetch(`/api/admin/users/${magicLinkUser._id}/magic-link`, { method: "POST" });
            const data = await response.json();
            if (response.ok && data.success) {
                setMagicLink({ url: data.url, expiresAt: data.expiresAt });
            } else {
                toast.error(data.error || "Impossible de générer le lien");
            }
        } catch {
            toast.error("Erreur réseau");
        } finally {
            setGeneratingLink(false);
        }
    };

    const handleCopyMagicLink = async () => {
        if (!magicLink) return;
        try {
            await navigator.clipboard.writeText(magicLink.url);
            toast.success("Lien copié");
        } catch {
            toast.error("Copie impossible, sélectionne le lien manuellement");
        }
    };

    const loadUsers = useCallback(async (pageNum: number, limitNum: number, searchTerm: string) => {
        setLoading(true);
        try {
            const params = new URLSearchParams({
                page: pageNum.toString(),
                limit: limitNum.toString(),
            });
            if (searchTerm) {
                params.append("search", searchTerm);
            }

            const response = await fetch(`/api/admin/users?${params}`);
            const data = await response.json();

            if (data.success) {
                setUsers(data.users);
                setPagination(data.pagination);
            }
        } catch (error) {
            console.error("Error fetching users:", error);
            toast.error("Erreur lors du chargement des utilisateurs");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            if (!cancelled) {
                await loadUsers(pagination.page, pagination.limit, search);
            }
        };
        void run();
        return () => {
            cancelled = true;
        };
    }, [loadUsers, pagination.page, pagination.limit, search]);

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        setSearch(searchInput);
        setPagination(prev => ({ ...prev, page: 1 }));
    };

    const handlePageChange = (newPage: number) => {
        setPagination(prev => ({ ...prev, page: newPage }));
    };

    const openEditPathDialog = (user: User) => {
        setEditingUser(user);
        setPathForm({
            cursus: user.cursus === "PEX" ? "PEX" : "PGE",
            filiere: user.filiere || "",
            groupe: user.groupe || "",
            branch: "",
            academicYear: user.academicYear || getCurrentAcademicYear(),
        });
    };

    const handleSavePath = async () => {
        if (!editingUser) return;
        if (!pathForm.cursus || !pathForm.filiere.trim() || !pathForm.groupe.trim()) {
            toast.error("Cursus, filière et groupe sont requis.");
            return;
        }
        setSavingPath(true);
        try {
            const res = await fetch(`/api/admin/users/${editingUser._id}/path`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    cursus: pathForm.cursus,
                    filiere: pathForm.filiere.trim().toUpperCase(),
                    groupe: pathForm.groupe.trim(),
                    branch: pathForm.branch.trim() || undefined,
                    academicYear: pathForm.academicYear.trim() || getCurrentAcademicYear(),
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || "Erreur lors de la mise à jour du parcours");
                return;
            }
            toast.success("Parcours mis à jour avec succès !");
            setEditingUser(null);
            await loadUsers(pagination.page, pagination.limit, search);
        } catch (err) {
            console.error("Error updating user path:", err);
            toast.error("Erreur réseau lors de la mise à jour du parcours");
        } finally {
            setSavingPath(false);
        }
    };

    const renderStatusBadges = (user: User) => {
        const hasEmailVerifiedField = user.emailVerified !== undefined;
        const isEmailVerified = Boolean(user.emailVerified);
        return (
            <div className="flex flex-wrap items-center gap-1 mt-1">
                {hasEmailVerifiedField && (
                    isEmailVerified ? (
                        <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-600 dark:text-emerald-400 gap-1">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            Email vérifié
                        </Badge>
                    ) : (
                        <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600 dark:text-amber-400 gap-1">
                            <AlertCircle className="h-2.5 w-2.5" />
                            Email non vérifié
                        </Badge>
                    )
                )}
                {user.rankingStatus === "verified" && (
                    <Badge className="text-[10px] bg-blue-600 text-white gap-1">
                        <ShieldCheck className="h-2.5 w-2.5" />
                        Classement vérifié
                    </Badge>
                )}
                {user.rankingStatus === "excluded" && (
                    <Badge variant="destructive" className="text-[10px] gap-1">
                        <Ban className="h-2.5 w-2.5" />
                        Exclu classement
                    </Badge>
                )}
            </div>
        );
    };

    const getUserInitials = (user: User) => {
        if (user.firstName && user.lastName) {
            return `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();
        }
        return user.email.charAt(0).toUpperCase();
    };

    const formatDate = (dateString: string | null) => {
        if (!dateString) return "—";
        return new Date(dateString).toLocaleDateString('fr-FR', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
        });
    };

    return (
        <div className="min-h-screen bg-linear-to-b from-background to-muted py-8 md:py-12">
            <div className="px-4 sm:px-6 max-w-7xl mx-auto space-y-6">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-3">
                            <Users className="h-8 w-8 text-primary" />
                            Gestion des Utilisateurs
                        </h1>
                        <p className="text-muted-foreground mt-1">
                            {pagination.total} utilisateur{pagination.total > 1 ? "s" : ""} enregistré{pagination.total > 1 ? "s" : ""}
                        </p>
                    </div>
                </div>

                {/* Search */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg flex items-center gap-2">
                            <Search className="h-5 w-5" />
                            Rechercher
                        </CardTitle>
                        <CardDescription>
                            Recherche par nom, prénom, email ou numéro étudiant
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={handleSearch} className="flex gap-3">
                            <Input
                                placeholder="Rechercher un utilisateur..."
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                className="flex-1"
                            />
                            <Button type="submit" disabled={loading}>
                                {loading ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                    <Search className="h-4 w-4" />
                                )}
                                <span className="ml-2 hidden sm:inline">Rechercher</span>
                            </Button>
                            {search && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => {
                                        setSearch("");
                                        setSearchInput("");
                                    }}
                                >
                                    Effacer
                                </Button>
                            )}
                        </form>
                    </CardContent>
                </Card>

                {/* Users Table */}
                <Card>
                    <CardContent className="p-0">
                        {loading ? (
                            <div className="flex items-center justify-center py-12">
                                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                            </div>
                        ) : users.length === 0 ? (
                            <div className="text-center py-12">
                                <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                                <p className="font-medium">Aucun utilisateur trouvé</p>
                                <p className="text-sm text-muted-foreground">
                                    {search ? "Essayez une autre recherche" : "Aucun utilisateur enregistré"}
                                </p>
                            </div>
                        ) : (
                            <>
                                {/* Desktop Table */}
                                <div className="hidden md:block overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Utilisateur</TableHead>
                                                <TableHead>N° Étudiant</TableHead>
                                                <TableHead>Parcours</TableHead>
                                                <TableHead>Inscrit le</TableHead>
                                                <TableHead>Dernière connexion</TableHead>
                                                <TableHead className="text-right">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {users.map((user) => (
                                                <TableRow key={user._id}>
                                                    <TableCell>
                                                        <div className="flex items-center gap-3">
                                                            <Avatar className="h-10 w-10">
                                                                <AvatarImage src={user.image} alt={`${user.firstName} ${user.lastName}`} />
                                                                <AvatarFallback className="bg-primary text-primary-foreground">
                                                                    {getUserInitials(user)}
                                                                </AvatarFallback>
                                                            </Avatar>
                                                            <div>
                                                                <p className="font-medium">
                                                                    {user.firstName && user.lastName
                                                                        ? `${user.firstName} ${user.lastName}`
                                                                        : <span className="text-muted-foreground italic">Non renseigné</span>
                                                                    }
                                                                </p>
                                                                <p className="text-sm text-muted-foreground">{user.email}</p>
                                                                {renderStatusBadges(user)}
                                                            </div>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell>
                                                        {user.studentNumber ? (
                                                            <code className="bg-muted px-2 py-1 rounded text-sm">
                                                                {user.studentNumber}
                                                            </code>
                                                        ) : (
                                                            <span className="text-muted-foreground italic">—</span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        {user.cursus ? (
                                                            <div className="space-y-1">
                                                                <div className="flex items-center gap-2">
                                                                    <Badge variant="default" className="text-xs">Actif</Badge>
                                                                    <Badge variant="secondary" className="text-xs">{user.academicYear}</Badge>
                                                                </div>
                                                                <p className="text-sm">
                                                                    {user.cursus} • {user.filiere} • {user.groupe}
                                                                </p>
                                                            </div>
                                                        ) : (
                                                            <span className="text-muted-foreground italic">Non configuré</span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-sm">
                                                        {formatDate(user.createdAt)}
                                                    </TableCell>
                                                    <TableCell className="text-sm">
                                                        {formatDate(user.lastLogin)}
                                                    </TableCell>
                                                    <TableCell className="text-right space-x-2 whitespace-nowrap">
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => openMagicLinkDialog(user)}
                                                            className="gap-1.5 cursor-pointer"
                                                            title="Générer un lien de connexion"
                                                        >
                                                            <KeyRound className="h-3.5 w-3.5" />
                                                            Lien
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => openEditPathDialog(user)}
                                                            className="gap-1.5 cursor-pointer"
                                                        >
                                                            <Pencil className="h-3.5 w-3.5" />
                                                            Parcours
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>

                                {/* Mobile Cards */}
                                <div className="md:hidden divide-y">
                                    {users.map((user) => (
                                        <div key={user._id} className="p-4 space-y-3">
                                            <div className="flex items-center gap-3">
                                                <Avatar className="h-12 w-12">
                                                    <AvatarImage src={user.image} alt={`${user.firstName} ${user.lastName}`} />
                                                    <AvatarFallback className="bg-primary text-primary-foreground">
                                                        {getUserInitials(user)}
                                                    </AvatarFallback>
                                                </Avatar>
                                                <div className="flex-1 min-w-0">
                                                    <p className="font-medium truncate">
                                                        {user.firstName && user.lastName
                                                            ? `${user.firstName} ${user.lastName}`
                                                            : <span className="text-muted-foreground italic">Non renseigné</span>
                                                        }
                                                    </p>
                                                    <p className="text-sm text-muted-foreground truncate flex items-center gap-1">
                                                        <Mail className="h-3 w-3" />
                                                        {user.email}
                                                    </p>
                                                    {renderStatusBadges(user)}
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2 text-sm">
                                                <div className="flex items-center gap-2">
                                                    <Hash className="h-4 w-4 text-muted-foreground" />
                                                    {user.studentNumber || <span className="text-muted-foreground italic">—</span>}
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Calendar className="h-4 w-4 text-muted-foreground" />
                                                    {formatDate(user.createdAt)}
                                                </div>
                                            </div>
                                            {user.cursus && (
                                                <div className="p-2 rounded-lg bg-primary/5 border border-primary/20">
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <Badge variant="default" className="text-xs">Actif</Badge>
                                                        <Badge variant="secondary" className="text-xs">{user.academicYear}</Badge>
                                                    </div>
                                                    <p className="text-sm flex items-center gap-1">
                                                        <GraduationCap className="h-4 w-4 text-muted-foreground" />
                                                        {user.cursus} • {user.filiere} • {user.groupe}
                                                    </p>
                                                </div>
                                            )}
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => openEditPathDialog(user)}
                                                className="w-full gap-1.5 cursor-pointer"
                                            >
                                                <Pencil className="h-3.5 w-3.5" />
                                                Modifier le parcours
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => openMagicLinkDialog(user)}
                                                className="w-full gap-1.5 cursor-pointer"
                                            >
                                                <KeyRound className="h-3.5 w-3.5" />
                                                Générer un lien de connexion
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </CardContent>
                </Card>

                {/* Pagination */}
                {pagination.totalPages > 1 && (
                    <div className="flex items-center justify-between">
                        <p className="text-sm text-muted-foreground">
                            Page {pagination.page} sur {pagination.totalPages}
                        </p>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePageChange(pagination.page - 1)}
                                disabled={pagination.page <= 1 || loading}
                            >
                                <ChevronLeft className="h-4 w-4" />
                                Précédent
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePageChange(pagination.page + 1)}
                                disabled={pagination.page >= pagination.totalPages || loading}
                            >
                                Suivant
                                <ChevronRight className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                )}
                {/* Admin Magic Link Dialog */}
                <Dialog
                    open={magicLinkUser !== null}
                    onOpenChange={(open) => {
                        if (!open) {
                            setMagicLinkUser(null);
                            setMagicLink(null);
                        }
                    }}
                >
                    <DialogContent className="max-w-md">
                        <DialogHeader>
                            <DialogTitle>Lien de connexion</DialogTitle>
                            <DialogDescription>
                                {magicLinkUser
                                    ? `${magicLinkUser.firstName} ${magicLinkUser.lastName}`.trim() || magicLinkUser.email
                                    : ""}
                                {" — "}Lien à usage unique, valable 24 h, qui connecte directement à ce compte.
                                Envoie-le uniquement à l&apos;étudiant concerné. La génération est inscrite au journal d&apos;audit.
                            </DialogDescription>
                        </DialogHeader>
                        {magicLink ? (
                            <div className="space-y-2">
                                <Label htmlFor="magic-link-url">Lien</Label>
                                <div className="flex gap-2">
                                    <Input
                                        id="magic-link-url"
                                        readOnly
                                        value={magicLink.url}
                                        onFocus={(e) => e.currentTarget.select()}
                                        className="font-mono text-xs"
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        onClick={() => void handleCopyMagicLink()}
                                        className="cursor-pointer shrink-0"
                                        title="Copier"
                                    >
                                        <Copy className="h-4 w-4" />
                                    </Button>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    Expire le {new Date(magicLink.expiresAt).toLocaleString("fr-FR")}.
                                </p>
                            </div>
                        ) : null}
                        <DialogFooter>
                            {magicLink ? (
                                <Button
                                    type="button"
                                    onClick={() => {
                                        setMagicLinkUser(null);
                                        setMagicLink(null);
                                    }}
                                    className="cursor-pointer"
                                >
                                    Fermer
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    onClick={() => void handleGenerateMagicLink()}
                                    disabled={generatingLink}
                                    className="cursor-pointer"
                                >
                                    {generatingLink && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                                    Générer le lien
                                </Button>
                            )}
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* Edit User Academic Path Dialog */}
                <Dialog open={editingUser !== null} onOpenChange={(open) => !open && setEditingUser(null)}>
                    <DialogContent className="max-w-md">
                        <DialogHeader>
                            <DialogTitle>Modifier le parcours académique</DialogTitle>
                            <DialogDescription>
                                {editingUser
                                    ? `${editingUser.firstName} ${editingUser.lastName}`.trim() || editingUser.email
                                    : ""}
                                {" — "}Le nouveau parcours deviendra actif et générera automatiquement les semestres associés s&apos;ils n&apos;existent pas encore.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-3 py-2">
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs">Cursus</Label>
                                    <Select
                                        value={pathForm.cursus}
                                        onValueChange={(v) => setPathForm((prev) => ({ ...prev, cursus: v }))}
                                    >
                                        <SelectTrigger className="cursor-pointer">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="PGE">PGE</SelectItem>
                                            <SelectItem value="PEX">PEX</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs">Année académique</Label>
                                    <Input
                                        value={pathForm.academicYear}
                                        onChange={(e) => setPathForm((prev) => ({ ...prev, academicYear: e.target.value }))}
                                        placeholder="ex: 2025-2026"
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs">Filière / Niveau</Label>
                                    <Input
                                        value={pathForm.filiere}
                                        onChange={(e) => setPathForm((prev) => ({ ...prev, filiere: e.target.value }))}
                                        placeholder="ex: P1, P2, I1..."
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs">Groupe</Label>
                                    <Input
                                        value={pathForm.groupe}
                                        onChange={(e) => setPathForm((prev) => ({ ...prev, groupe: e.target.value }))}
                                        placeholder="ex: Classique, INT..."
                                    />
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">Branche / Spécialité (optionnel)</Label>
                                <Input
                                    value={pathForm.branch}
                                    onChange={(e) => setPathForm((prev) => ({ ...prev, branch: e.target.value }))}
                                    placeholder="Laisser vide si non applicable"
                                />
                            </div>
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setEditingUser(null)}
                                className="cursor-pointer"
                            >
                                Annuler
                            </Button>
                            <Button
                                type="button"
                                onClick={() => void handleSavePath()}
                                disabled={savingPath}
                                className="cursor-pointer"
                            >
                                {savingPath && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                                Enregistrer
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </div>
    );
}
