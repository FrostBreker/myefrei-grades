"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    AlertTriangle,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    ShieldAlert,
    ShieldCheck,
    Sparkles
} from "lucide-react";
import { CohortReliabilitySummary, UserReliabilityInfo } from "@lib/stats/types";

interface ReliabilityBannerProps {
    reliability?: UserReliabilityInfo;
    cohortReliability?: CohortReliabilitySummary;
}

export function ReliabilityBanner({ reliability, cohortReliability }: ReliabilityBannerProps) {
    const [showMissing, setShowMissing] = useState(false);

    if (!reliability) return null;

    const {
        status,
        completionRate,
        filledActiveGrades,
        totalActiveGrades,
        minRequiredGrades,
        reasons,
        missingActiveGrades,
        estimatedRankIfIncluded,
    } = reliability;

    const excludedTotal =
        (cohortReliability?.excludedIncompleteCount ?? 0) +
        (cohortReliability?.excludedSuspiciousCount ?? 0) +
        (cohortReliability?.excludedAdminCount ?? 0);

    if (status === "eligible" || status === "verified") {
        return (
            <Card className="border-emerald-500/30 bg-emerald-500/5">
                <CardContent className="p-3 md:p-4 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            {status === "verified" ? (
                                <Badge className="bg-blue-600 text-white gap-1">
                                    <ShieldCheck className="h-3.5 w-3.5" />
                                    Profil vérifié
                                </Badge>
                            ) : (
                                <Badge className="bg-emerald-600 text-white gap-1">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Classement fiable
                                </Badge>
                            )}
                            <span className="text-xs md:text-sm text-foreground font-medium">
                                {totalActiveGrades > 0
                                    ? `${filledActiveGrades}/${totalActiveGrades} notes publiées renseignées (${completionRate}%)`
                                    : "Profil éligible au classement"}
                            </span>
                            {cohortReliability && excludedTotal > 0 && (
                                <span className="text-xs text-muted-foreground">
                                    • {cohortReliability.eligibleCount} classés ({excludedTotal} profil{excludedTotal > 1 ? "s" : ""} incomplet{excludedTotal > 1 ? "s" : ""} ou écarté{excludedTotal > 1 ? "s" : ""})
                                </span>
                            )}
                        </div>

                        {missingActiveGrades.length > 0 && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setShowMissing((v) => !v)}
                                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer self-start sm:self-auto"
                            >
                                <Sparkles className="h-3.5 w-3.5 mr-1 text-amber-500" />
                                {missingActiveGrades.length} nouvelle{missingActiveGrades.length > 1 ? "s" : ""} note{missingActiveGrades.length > 1 ? "s" : ""} sortie{missingActiveGrades.length > 1 ? "s" : ""}
                                {showMissing ? (
                                    <ChevronUp className="h-3.5 w-3.5 ml-1" />
                                ) : (
                                    <ChevronDown className="h-3.5 w-3.5 ml-1" />
                                )}
                            </Button>
                        )}
                    </div>

                    {showMissing && missingActiveGrades.length > 0 && (
                        <div className="pt-2 border-t border-emerald-500/20 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-1.5">
                                {missingActiveGrades.slice(0, 8).map((g) => (
                                    <Badge
                                        key={`${g.ueCode}-${g.moduleCode}-${g.gradeId}`}
                                        variant="outline"
                                        className="text-xs bg-background"
                                    >
                                        {g.moduleCode} · {g.gradeName}{" "}
                                        <span className="text-muted-foreground ml-1">
                                            ({Math.round(g.filledRatio * 100)}% promo)
                                        </span>
                                    </Badge>
                                ))}
                            </div>
                            <Link href="/grades">
                                <Button size="sm" variant="outline" className="h-7 text-xs cursor-pointer">
                                    Saisir mes notes
                                </Button>
                            </Link>
                        </div>
                    )}
                </CardContent>
            </Card>
        );
    }

    if (status === "incomplete") {
        const estimated =
            estimatedRankIfIncluded?.spe ??
            estimatedRankIfIncluded?.group ??
            estimatedRankIfIncluded?.overall;

        return (
            <Card className="border-amber-500/40 bg-amber-500/10">
                <CardContent className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0" />
                                <span className="font-semibold text-sm md:text-base">
                                    Classement provisoire — Notes incomplètes
                                </span>
                                <Badge variant="outline" className="border-amber-500/50 text-amber-600 dark:text-amber-400">
                                    {filledActiveGrades}/{totalActiveGrades} notes publiées ({completionRate}%)
                                </Badge>
                            </div>
                            <p className="text-xs md:text-sm text-muted-foreground">
                                Pour garantir un classement fiable, il faut renseigner au moins{" "}
                                <strong>{minRequiredGrades}</strong> des {totalActiveGrades} notes déjà sorties dans ta promo.
                                {estimated && (
                                    <>
                                        {" "}
                                        Position estimée avec ta moyenne actuelle :{" "}
                                        <strong>
                                            #{estimated.rank}/{estimated.total}
                                        </strong>
                                        .
                                    </>
                                )}
                            </p>
                        </div>

                        <Link href="/grades" className="shrink-0">
                            <Button size="sm" className="cursor-pointer w-full sm:w-auto">
                                Compléter mes notes
                            </Button>
                        </Link>
                    </div>

                    {missingActiveGrades.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-amber-500/20">
                            <p className="text-xs font-medium text-muted-foreground">
                                Notes déjà sorties chez les autres étudiants qu&apos;il te manque :
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {missingActiveGrades.slice(0, 10).map((g) => (
                                    <Badge
                                        key={`${g.ueCode}-${g.moduleCode}-${g.gradeId}`}
                                        variant="secondary"
                                        className="text-xs"
                                    >
                                        {g.moduleCode} — {g.gradeName} ({Math.round(g.filledRatio * 100)}%)
                                    </Badge>
                                ))}
                                {missingActiveGrades.length > 10 && (
                                    <Badge variant="outline" className="text-xs">
                                        +{missingActiveGrades.length - 10} autres
                                    </Badge>
                                )}
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        );
    }

    // flagged or excluded
    return (
        <Card className="border-destructive/40 bg-destructive/10">
            <CardContent className="p-4 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <ShieldAlert className="h-5 w-5 text-destructive shrink-0" />
                        <span className="font-semibold text-sm md:text-base">
                            {status === "excluded"
                                ? "Profil exclu des classements publics"
                                : "Profil en attente de vérification (anomalie détectée)"}
                        </span>
                    </div>
                    <Link href="/grades">
                        <Button size="sm" variant="outline" className="cursor-pointer">
                            Vérifier mes notes
                        </Button>
                    </Link>
                </div>
                <p className="text-xs md:text-sm text-muted-foreground">
                    {status === "excluded"
                        ? "Un administrateur a exclu ce profil des classements publics. Si tu penses qu'il s'agit d'une erreur, contacte un administrateur."
                        : "Notre système anti-triche a détecté des valeurs inhabituelles sur tes notes. Vérifie qu'il n'y a pas d'erreur de saisie ; un administrateur peut également valider ton profil."}
                </p>
                {reasons.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                        {reasons.map((r, i) => (
                            <Badge key={i} variant="destructive" className="text-xs">
                                {r}
                            </Badge>
                        ))}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
