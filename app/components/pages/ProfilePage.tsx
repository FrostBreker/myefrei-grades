"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "@components/ui/ToastProvider";
import {
    User,
    GraduationCap,
    Mail,
    Hash,
    BookOpen,
    Calendar,
    Pencil,
    ArrowRight,
    Check,
    X,
    Loader2
} from "lucide-react";
import { AcademicPath } from "@lib/grades/types";
import RequestNewPathDialog from "@components/dialogs/RequestNewPathDialog";

interface UserProfile {
    firstName: string;
    lastName: string;
    studentNumber: string;
    email: string;
    image: string;
    createdAt: string;
}

interface AcademicProfile {
    paths: AcademicPath[];
}

interface ProfilePageProps {
    initialProfile: UserProfile;
    initialAcademicProfile: AcademicProfile | null;
}

const nameRegex = /^[a-zA-ZÀ-ÿ\s'-]+$/;

function formatFirstName(value: string): string {
    return value
        .split(/([\s-]+)/)
        .map((part) => {
            if (!part || /^[\s-]+$/.test(part)) return part;
            return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
        })
        .join("");
}

function formatLastName(value: string): string {
    return value.toUpperCase();
}

export default function ProfilePage({ initialProfile, initialAcademicProfile }: ProfilePageProps) {
    const router = useRouter();
    const [profile, setProfile] = useState<UserProfile>(initialProfile);
    const [academicProfile] = useState<AcademicProfile | null>(initialAcademicProfile);

    // Inline edit state
    const [isEditing, setIsEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [editFirstName, setEditFirstName] = useState(initialProfile.firstName);
    const [editLastName, setEditLastName] = useState(initialProfile.lastName);
    const [editStudentNumber, setEditStudentNumber] = useState(initialProfile.studentNumber);
    const [nameInStats, setNameInStats] = useState<boolean | undefined>(undefined);
    const [errors, setErrors] = useState<{ firstName?: string; lastName?: string; studentNumber?: string }>({});

    // Get user initials for avatar fallback
    const getUserInitials = () => {
        if (profile.firstName && profile.lastName) {
            return `${profile.firstName.charAt(0)}${profile.lastName.charAt(0)}`.toUpperCase();
        }
        return profile.email.charAt(0).toUpperCase();
    };

    // Get current academic path (prefer isActive first, fallback to most recent year)
    const getCurrentPath = (): AcademicPath | null => {
        if (!academicProfile || academicProfile.paths.length === 0) return null;
        const active = academicProfile.paths.find((p) => p.isActive);
        if (active) return active;
        const sortedPaths = [...academicProfile.paths].sort((a, b) =>
            b.academicYear.localeCompare(a.academicYear)
        );
        return sortedPaths[0];
    };

    const currentPath = getCurrentPath();

    // Format date
    const formatDate = (dateString: string) => {
        return new Date(dateString).toLocaleDateString('fr-FR', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    };

    const startEditing = async () => {
        setEditFirstName(profile.firstName);
        setEditLastName(profile.lastName);
        setEditStudentNumber(profile.studentNumber);
        setErrors({});
        setIsEditing(true);

        // Fetch current nameInStats so PUT /api/user/profile preserves it
        try {
            const res = await fetch("/api/user/profile");
            if (res.ok) {
                const data = await res.json();
                setNameInStats(Boolean(data.nameInStats));
            }
        } catch {
            // Non-blocking
        }
    };

    const cancelEditing = () => {
        setIsEditing(false);
        setErrors({});
    };

    const validateForm = (): boolean => {
        const nextErrors: { firstName?: string; lastName?: string; studentNumber?: string } = {};

        const fn = editFirstName.trim();
        if (!fn) nextErrors.firstName = "Le prénom est requis";
        else if (fn.length < 2) nextErrors.firstName = "Minimum 2 caractères";
        else if (fn.length > 50) nextErrors.firstName = "Maximum 50 caractères";
        else if (!nameRegex.test(fn)) nextErrors.firstName = "Caractères invalides";

        const ln = editLastName.trim();
        if (!ln) nextErrors.lastName = "Le nom est requis";
        else if (ln.length < 2) nextErrors.lastName = "Minimum 2 caractères";
        else if (ln.length > 50) nextErrors.lastName = "Maximum 50 caractères";
        else if (!nameRegex.test(ln)) nextErrors.lastName = "Caractères invalides";

        const sn = editStudentNumber.trim();
        if (!sn) {
            nextErrors.studentNumber = "Le numéro étudiant est requis";
        } else if (!/^\d{8}$/.test(sn)) {
            nextErrors.studentNumber = "Doit contenir exactement 8 chiffres";
        } else {
            const year = parseInt(sn.slice(0, 4), 10);
            const currentYear = new Date().getFullYear();
            if (year < 2000 || year > currentYear + 1) {
                nextErrors.studentNumber = `L'année doit être entre 2000 et ${currentYear + 1}`;
            }
        }

        setErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    };

    const handleSaveProfile = async () => {
        if (!validateForm()) return;

        setSaving(true);
        try {
            const formattedFirst = formatFirstName(editFirstName.trim());
            const formattedLast = formatLastName(editLastName.trim());
            const trimmedStudentNum = editStudentNumber.trim();

            const response = await fetch("/api/user/profile", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    firstName: formattedFirst,
                    lastName: formattedLast,
                    studentNumber: trimmedStudentNum,
                    ...(nameInStats !== undefined ? { nameInStats } : {})
                })
            });

            const data = await response.json();
            if (response.ok && data.success) {
                setProfile((prev) => ({
                    ...prev,
                    firstName: data.firstName || formattedFirst,
                    lastName: data.lastName || formattedLast,
                    studentNumber: data.studentNumber || trimmedStudentNum,
                }));
                setIsEditing(false);
                toast.success("Informations mises à jour avec succès !");
                if (data.warning) toast.info(data.warning);
                router.refresh();
            } else {
                toast.error(data.error || "Erreur lors de la mise à jour du profil");
            }
        } catch (error) {
            console.error("Error updating profile:", error);
            toast.error("Erreur lors de la mise à jour du profil");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="min-h-screen bg-linear-to-b from-background to-muted py-8 md:py-12">
            <div className="px-4 sm:px-6 max-w-4xl mx-auto space-y-6">
                {/* Header */}
                <div className="text-center space-y-4 mb-8">
                    <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight">
                        Mon Profil
                    </h1>
                    <p className="text-base md:text-lg text-muted-foreground">
                        Tes informations personnelles et académiques
                    </p>
                </div>

                {/* Profile Card */}
                <Card className="border-2 border-primary/20">
                    <CardHeader className="pb-4">
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                            <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
                                <Avatar className="h-20 w-20 sm:h-24 sm:w-24">
                                    <AvatarImage src={profile.image} alt={`${profile.firstName} ${profile.lastName}`} />
                                    <AvatarFallback className="bg-primary text-primary-foreground text-2xl sm:text-3xl">
                                        {getUserInitials()}
                                    </AvatarFallback>
                                </Avatar>
                                <div className="text-center sm:text-left space-y-1">
                                    <CardTitle className="text-2xl sm:text-3xl">
                                        {profile.firstName} {profile.lastName}
                                    </CardTitle>
                                    <CardDescription className="text-base">
                                        Étudiant EFREI
                                    </CardDescription>
                                </div>
                            </div>
                            {!isEditing && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={startEditing}
                                    className="gap-2 cursor-pointer"
                                >
                                    <Pencil className="h-4 w-4" />
                                    Modifier mes informations
                                </Button>
                            )}
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-6">
                        {isEditing ? (
                            <div className="space-y-4 p-4 rounded-xl border bg-muted/30">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="profile-firstName">Prénom</Label>
                                        <Input
                                            id="profile-firstName"
                                            value={editFirstName}
                                            onChange={(e) => {
                                                const filtered = e.target.value.replace(/[^a-zA-ZÀ-ÿ\s'-]/g, "");
                                                setEditFirstName(filtered);
                                            }}
                                            onBlur={() => {
                                                if (editFirstName.trim()) {
                                                    setEditFirstName(formatFirstName(editFirstName));
                                                }
                                            }}
                                            maxLength={50}
                                            className={errors.firstName ? "border-red-500" : ""}
                                        />
                                        {errors.firstName && (
                                            <p className="text-xs text-red-500">{errors.firstName}</p>
                                        )}
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="profile-lastName">Nom</Label>
                                        <Input
                                            id="profile-lastName"
                                            value={editLastName}
                                            onChange={(e) => {
                                                const filtered = e.target.value.replace(/[^a-zA-ZÀ-ÿ\s'-]/g, "");
                                                setEditLastName(filtered);
                                            }}
                                            onBlur={() => {
                                                if (editLastName.trim()) {
                                                    setEditLastName(formatLastName(editLastName));
                                                }
                                            }}
                                            maxLength={50}
                                            className={errors.lastName ? "border-red-500" : ""}
                                        />
                                        {errors.lastName && (
                                            <p className="text-xs text-red-500">{errors.lastName}</p>
                                        )}
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="profile-studentNumber">Numéro étudiant (8 chiffres)</Label>
                                    <Input
                                        id="profile-studentNumber"
                                        inputMode="numeric"
                                        maxLength={8}
                                        value={editStudentNumber}
                                        onChange={(e) => {
                                            setEditStudentNumber(e.target.value.replace(/\D/g, "").slice(0, 8));
                                        }}
                                        placeholder="Ex: 20250001"
                                        className={`font-mono ${errors.studentNumber ? "border-red-500" : ""}`}
                                    />
                                    {errors.studentNumber && (
                                        <p className="text-xs text-red-500">{errors.studentNumber}</p>
                                    )}
                                </div>
                                <div className="flex flex-wrap justify-end gap-2 pt-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={cancelEditing}
                                        disabled={saving}
                                        className="gap-1.5 cursor-pointer"
                                    >
                                        <X className="h-4 w-4" />
                                        Annuler
                                    </Button>
                                    <Button
                                        type="button"
                                        onClick={handleSaveProfile}
                                        disabled={saving}
                                        className="gap-1.5 cursor-pointer"
                                    >
                                        {saving ? (
                                            <>
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                                Enregistrement...
                                            </>
                                        ) : (
                                            <>
                                                <Check className="h-4 w-4" />
                                                Enregistrer
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            /* Personal Info */
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                                    <div className="p-2 rounded-full bg-primary/10">
                                        <Mail className="h-5 w-5 text-primary" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm text-muted-foreground">Email</p>
                                        <p className="font-medium truncate">{profile.email}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                                    <div className="p-2 rounded-full bg-primary/10">
                                        <Hash className="h-5 w-5 text-primary" />
                                    </div>
                                    <div>
                                        <p className="text-sm text-muted-foreground">Numéro étudiant</p>
                                        <p className="font-medium font-mono">{profile.studentNumber}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                                    <div className="p-2 rounded-full bg-primary/10">
                                        <Calendar className="h-5 w-5 text-primary" />
                                    </div>
                                    <div>
                                        <p className="text-sm text-muted-foreground">Membre depuis</p>
                                        <p className="font-medium">{formatDate(profile.createdAt)}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                                    <div className="p-2 rounded-full bg-primary/10">
                                        <User className="h-5 w-5 text-primary" />
                                    </div>
                                    <div>
                                        <p className="text-sm text-muted-foreground">Année d&apos;entrée</p>
                                        <p className="font-medium">{profile.studentNumber.substring(0, 4)}</p>
                                    </div>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Academic Profile Card */}
                <Card className="border-2 border-primary/20">
                    <CardHeader>
                        <div className="flex items-center gap-3">
                            <div className="p-2 rounded-full bg-primary/10">
                                <GraduationCap className="h-6 w-6 text-primary" />
                            </div>
                            <div>
                                <CardTitle>Parcours Académique</CardTitle>
                                <CardDescription>Ton programme actuel</CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        {currentPath ? (
                            <div className="space-y-4">
                                {/* Current Program */}
                                <div className="p-4 rounded-lg border-2 border-primary/30 bg-primary/5">
                                    <div className="flex items-center gap-2 mb-3">
                                        <Badge variant="default">Parcours actif</Badge>
                                        <Badge variant="secondary">{currentPath.academicYear}</Badge>
                                    </div>
                                    <div className={`grid grid-cols-1 ${currentPath.branch ? "sm:grid-cols-4" : "sm:grid-cols-3"} gap-4`}>
                                        <div>
                                            <p className="text-sm text-muted-foreground">Cursus</p>
                                            <p className="font-semibold text-lg">{currentPath.cursus}</p>
                                        </div>
                                        <div>
                                            <p className="text-sm text-muted-foreground">Promo / Niveau</p>
                                            <p className="font-semibold text-lg">{currentPath.filiere}</p>
                                        </div>
                                        <div>
                                            <p className="text-sm text-muted-foreground">Cohorte / Filière</p>
                                            <p className="font-semibold text-lg">{currentPath.groupe}</p>
                                        </div>
                                        {currentPath.branch && (
                                            <div>
                                                <p className="text-sm text-muted-foreground">Classe</p>
                                                <p className="font-semibold text-lg">{currentPath.branch}</p>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Other Programs (if any) */}
                                {academicProfile && academicProfile.paths.length > 1 && (
                                    <div className="space-y-3">
                                        <h4 className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                                            <BookOpen className="h-4 w-4" />
                                            Autres parcours enregistrés
                                        </h4>
                                        <div className="space-y-2">
                                            {academicProfile.paths
                                                .filter(p => p.id !== currentPath.id)
                                                .sort((a, b) => b.academicYear.localeCompare(a.academicYear))
                                                .map((path) => (
                                                    <div
                                                        key={path.id}
                                                        className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-muted/50"
                                                    >
                                                        <Badge variant="outline">{path.academicYear}</Badge>
                                                        <span className="text-sm">
                                                            {path.cursus} • {path.filiere} • {path.groupe}
                                                            {path.branch ? ` • Classe ${path.branch}` : ""}
                                                        </span>
                                                    </div>
                                                ))
                                            }
                                        </div>
                                    </div>
                                )}

                                <div className="pt-3 border-t flex items-center justify-between flex-wrap gap-2">
                                    <span className="text-xs text-muted-foreground">
                                        Ton parcours ou ta cohorte n&apos;est pas encore disponible ?
                                    </span>
                                    <RequestNewPathDialog
                                        triggerLabel="Demander un nouveau parcours"
                                        triggerVariant="outline"
                                    />
                                </div>
                            </div>
                        ) : (
                            <div className="text-center py-8 space-y-4">
                                <div className="p-4 rounded-full bg-muted/50 w-fit mx-auto">
                                    <GraduationCap className="h-8 w-8 text-muted-foreground" />
                                </div>
                                <div>
                                    <p className="font-medium">Aucun parcours configuré</p>
                                    <p className="text-sm text-muted-foreground">
                                        Configure ton parcours académique pour commencer
                                    </p>
                                </div>
                                <div className="flex flex-wrap justify-center gap-2">
                                    <Button onClick={() => router.push('/setup')} className="cursor-pointer">
                                        Configurer mon parcours
                                        <ArrowRight className="ml-2 h-4 w-4" />
                                    </Button>
                                    <RequestNewPathDialog
                                        triggerLabel="Demander un nouveau parcours"
                                        triggerVariant="outline"
                                        triggerSize="default"
                                    />
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Actions */}
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                    <Button
                        variant="outline"
                        onClick={isEditing ? cancelEditing : startEditing}
                        className="gap-2 cursor-pointer"
                    >
                        <Pencil className="h-4 w-4" />
                        {isEditing ? "Annuler la modification" : "Modifier mes informations"}
                    </Button>
                    <Button
                        onClick={() => router.push('/grades')}
                        className="gap-2 cursor-pointer"
                    >
                        <GraduationCap className="h-4 w-4" />
                        Voir mes notes
                    </Button>
                </div>
            </div>
        </div>
    );
}
