"use client";

import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    AlertTriangle,
    ArrowDownRight,
    ArrowRight,
    ArrowUpRight,
    CheckCircle2,
    FlaskConical,
    Loader2,
    RotateCcw,
    Sparkles,
    Target,
    Trophy,
    Wand2,
} from "lucide-react";
import { UE } from "@lib/grades/types";
import {
    CohortDistributionPayload,
    computeRankTargetPresets,
    computeRequiredGradeForTarget,
    computeUERecoveryTargets,
    estimateRankInCohort,
} from "@lib/grades/whatIf";

interface WhatIfPanelProps {
    realUes: UE[];
    simulatedUes: UE[];
    baseUes?: UE[];
    realAverage: number | null;
    simulatedAverage: number | null;
    diffCount: number;
    locked: boolean;
    cohortDistribution: CohortDistributionPayload | null;
    loadingCohort: boolean;
    onResetSimulation: () => void;
    onApplyToReal: () => void;
    onFillMissingGrades: (gradeOn20: number) => void;
}

const TARGET_PRESETS = [
    { label: "Valider", value: 10 },
    { label: "Assez Bien", value: 12 },
    { label: "Bien", value: 14 },
    { label: "Très Bien", value: 16 },
];

function getDifficultyBadge(grade: number): { label: string; className: string } {
    if (grade <= 10) {
        return {
            label: "Confortable",
            className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
        };
    }
    if (grade <= 13.5) {
        return {
            label: "Accessible",
            className: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
        };
    }
    if (grade <= 16.5) {
        return {
            label: "Ambitieux",
            className: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
        };
    }
    return {
        label: "Très exigeant",
        className: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
    };
}

export default function WhatIfPanel({
    realUes,
    simulatedUes,
    baseUes,
    realAverage,
    simulatedAverage,
    diffCount,
    locked,
    cohortDistribution,
    loadingCohort,
    onResetSimulation,
    onApplyToReal,
    onFillMissingGrades,
}: WhatIfPanelProps) {
    const [targetInput, setTargetInput] = useState<string>("12");
    const [rankScope, setRankScope] = useState<"filiere" | "groupe">("filiere");

    const parsedTarget = useMemo(() => {
        const val = parseFloat(targetInput.replace(",", "."));
        if (Number.isNaN(val)) return 12;
        return Math.max(0, Math.min(20, val));
    }, [targetInput]);

    // Use baseUes (preserving originally missing slots even after pre-filling) so the target calculator stays usable
    const effectiveBaseUes = baseUes ?? simulatedUes;

    const targetResult = useMemo(
        () => computeRequiredGradeForTarget(effectiveBaseUes, parsedTarget),
        [effectiveBaseUes, parsedTarget]
    );

    const ueRecoveries = useMemo(
        () => computeUERecoveryTargets(effectiveBaseUes, 10),
        [effectiveBaseUes]
    );

    const activeDistribution = useMemo(() => {
        if (!cohortDistribution) return null;
        if (rankScope === "groupe" && cohortDistribution.groupe) {
            return cohortDistribution.groupe;
        }
        return cohortDistribution.filiere;
    }, [cohortDistribution, rankScope]);

    const realRank = useMemo(
        () => estimateRankInCohort(realAverage, activeDistribution),
        [realAverage, activeDistribution]
    );

    const simulatedRank = useMemo(
        () => estimateRankInCohort(simulatedAverage, activeDistribution),
        [simulatedAverage, activeDistribution]
    );

    const rankDelta =
        realRank && simulatedRank ? realRank.rank - simulatedRank.rank : null;

    const rankPresets = useMemo(
        () => computeRankTargetPresets(effectiveBaseUes, activeDistribution),
        [effectiveBaseUes, activeDistribution]
    );

    // Reference range from real UEs when user hasn't modified anything yet, or simulated UEs
    const realMissingCount = useMemo(
        () => computeRequiredGradeForTarget(realUes, 10).missingGradesCount,
        [realUes]
    );

    return (
        <Card className="border-violet-500/40 bg-violet-500/[0.04] dark:bg-violet-500/[0.07] shadow-sm">
            <CardContent className="p-4 md:p-5 space-y-4">
                {/* Banner header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-violet-500/20">
                    <div className="flex items-start sm:items-center gap-2.5">
                        <div className="p-2 rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-300 shrink-0">
                            <FlaskConical className="h-4 w-4 md:h-5 md:w-5" />
                        </div>
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-semibold text-sm md:text-base">
                                    Mode Simulation (What-If)
                                </h3>
                                <Badge
                                    variant="secondary"
                                    className="bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30 text-xs"
                                >
                                    Aucune écriture en base
                                </Badge>
                                {diffCount > 0 && (
                                    <Badge variant="outline" className="text-xs border-violet-500/40">
                                        {diffCount} note{diffCount > 1 ? "s" : ""} simulée{diffCount > 1 ? "s" : ""}
                                    </Badge>
                                )}
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Modifie librement les notes ci-dessous ou utilise le calculateur d&apos;objectifs pour projeter ta moyenne et ton classement.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={onResetSimulation}
                            disabled={diffCount === 0}
                            className="h-8 text-xs cursor-pointer"
                        >
                            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                            Réinitialiser
                        </Button>
                        {!locked && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={onApplyToReal}
                                disabled={diffCount === 0}
                                className="h-8 text-xs cursor-pointer bg-violet-600 hover:bg-violet-700 text-white"
                            >
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                                Appliquer à mes notes
                            </Button>
                        )}
                    </div>
                </div>

                {/* Optimizer Tabs */}
                <Tabs defaultValue="average" className="space-y-4">
                    <TabsList className="grid w-full grid-cols-2 sm:w-auto sm:inline-grid">
                        <TabsTrigger value="average" className="cursor-pointer gap-1.5 text-xs sm:text-sm">
                            <Target className="h-3.5 w-3.5" />
                            Objectif de moyenne
                        </TabsTrigger>
                        <TabsTrigger value="rank" className="cursor-pointer gap-1.5 text-xs sm:text-sm">
                            <Trophy className="h-3.5 w-3.5" />
                            Objectif de rang
                        </TabsTrigger>
                    </TabsList>

                    {/* Tab 1: Target Average Calculator */}
                    <TabsContent value="average" className="space-y-4 mt-0">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                            {/* Left: Target selector */}
                            <div className="lg:col-span-5 rounded-lg border bg-background/80 p-3.5 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <label
                                        htmlFor="whatif-target-input"
                                        className="text-xs font-medium text-muted-foreground"
                                    >
                                        Moyenne visée (/20)
                                    </label>
                                    {targetResult.minPossibleAverage !== null &&
                                        targetResult.maxPossibleAverage !== null &&
                                        targetResult.missingGradesCount > 0 && (
                                            <span className="text-[11px] text-muted-foreground">
                                                Plage :{" "}
                                                <strong className="text-foreground">
                                                    {targetResult.minPossibleAverage.toFixed(2)}
                                                </strong>{" "}
                                                –{" "}
                                                <strong className="text-foreground">
                                                    {targetResult.maxPossibleAverage.toFixed(2)}
                                                </strong>
                                            </span>
                                        )}
                                </div>

                                <div className="flex items-center gap-2">
                                    <Input
                                        id="whatif-target-input"
                                        type="number"
                                        min="0"
                                        max="20"
                                        step="0.25"
                                        value={targetInput}
                                        onChange={(e) => setTargetInput(e.target.value)}
                                        className="w-24 text-center font-semibold"
                                    />
                                    <span className="text-sm text-muted-foreground">/ 20</span>
                                </div>

                                <div className="flex flex-wrap gap-1.5">
                                    {TARGET_PRESETS.map((preset) => {
                                        const isSelected = Math.abs(parsedTarget - preset.value) < 0.01;
                                        return (
                                            <Button
                                                key={preset.value}
                                                type="button"
                                                variant={isSelected ? "default" : "outline"}
                                                size="sm"
                                                onClick={() => setTargetInput(String(preset.value))}
                                                className="h-7 px-2.5 text-xs cursor-pointer"
                                            >
                                                {preset.value} ({preset.label})
                                            </Button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Right: Computed result */}
                            <div className="lg:col-span-7 rounded-lg border bg-background/80 p-3.5 flex flex-col justify-between gap-3">
                                {targetResult.status === "no_missing" && (
                                    <div className="flex items-start gap-2.5">
                                        <Sparkles className="h-4 w-4 text-violet-500 mt-0.5 shrink-0" />
                                        <div className="text-sm">
                                            <p className="font-medium">
                                                Toutes les évaluations sont déjà remplies
                                                {diffCount > 0 && realMissingCount > 0
                                                    ? " dans cette simulation."
                                                    : "."}
                                            </p>
                                            <p className="text-xs text-muted-foreground mt-1">
                                                {diffCount > 0 && realMissingCount > 0
                                                    ? "Clique sur « Réinitialiser » pour recalculer à partir de tes notes réelles, ou ajuste directement une note ci-dessous."
                                                    : "Modifie directement n'importe quelle note dans le tableau ci-dessous pour tester son impact sur ta moyenne."}
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {targetResult.status === "already_guaranteed" && (
                                    <div className="flex items-start gap-2.5">
                                        <CheckCircle2 className="h-5 w-5 text-emerald-500 mt-0.5 shrink-0" />
                                        <div>
                                            <p className="font-semibold text-sm text-emerald-700 dark:text-emerald-300">
                                                Objectif {parsedTarget.toFixed(2)}/20 déjà garanti !
                                            </p>
                                            <p className="text-xs text-muted-foreground mt-1">
                                                Même avec 0/20 aux {targetResult.missingGradesCount} évaluation
                                                {targetResult.missingGradesCount > 1 ? "s" : ""} restante
                                                {targetResult.missingGradesCount > 1 ? "s" : ""}, ta moyenne
                                                restera au minimum à{" "}
                                                <strong className="text-foreground">
                                                    {targetResult.minPossibleAverage?.toFixed(2)}/20
                                                </strong>
                                                .
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {targetResult.status === "impossible" && (
                                    <div className="flex items-start gap-2.5">
                                        <AlertTriangle className="h-5 w-5 text-red-500 mt-0.5 shrink-0" />
                                        <div>
                                            <p className="font-semibold text-sm text-red-700 dark:text-red-300">
                                                Objectif {parsedTarget.toFixed(2)}/20 hors de portée
                                            </p>
                                            <p className="text-xs text-muted-foreground mt-1">
                                                Même avec 20/20 aux {targetResult.missingGradesCount} évaluation
                                                {targetResult.missingGradesCount > 1 ? "s" : ""} restante
                                                {targetResult.missingGradesCount > 1 ? "s" : ""}, le plafond
                                                atteignable est de{" "}
                                                <strong className="text-foreground">
                                                    {targetResult.maxPossibleAverage?.toFixed(2)}/20
                                                </strong>
                                                .
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {targetResult.status === "achievable" &&
                                    targetResult.requiredGradeOn20 !== null && (
                                        <>
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="text-xs text-muted-foreground">
                                                            Note moyenne requise sur les{" "}
                                                            <strong className="text-foreground">
                                                                {targetResult.missingGradesCount}
                                                            </strong>{" "}
                                                            note{targetResult.missingGradesCount > 1 ? "s" : ""} restante
                                                            {targetResult.missingGradesCount > 1 ? "s" : ""} :
                                                        </span>
                                                        <Badge
                                                            variant="outline"
                                                            className={`text-[11px] ${
                                                                getDifficultyBadge(targetResult.requiredGradeOn20).className
                                                            }`}
                                                        >
                                                            {getDifficultyBadge(targetResult.requiredGradeOn20).label}
                                                        </Badge>
                                                    </div>
                                                    <div className="text-2xl md:text-3xl font-bold text-violet-600 dark:text-violet-300 mt-1">
                                                        {targetResult.requiredGradeOn20.toFixed(2)}
                                                        <span className="text-sm font-normal text-muted-foreground">
                                                            {" "}
                                                            / 20
                                                        </span>
                                                    </div>
                                                </div>

                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={() =>
                                                        onFillMissingGrades(targetResult.requiredGradeOn20!)
                                                    }
                                                    className="cursor-pointer text-xs shrink-0"
                                                >
                                                    <Wand2 className="h-3.5 w-3.5 mr-1.5" />
                                                    Pré-remplir les notes vides
                                                </Button>
                                            </div>

                                            {/* Visual progress bar on 0..20 */}
                                            <div className="space-y-1">
                                                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                                    <div
                                                        className="h-full rounded-full bg-violet-500 transition-all"
                                                        style={{
                                                            width: `${Math.min(
                                                                100,
                                                                (targetResult.requiredGradeOn20 / 20) * 100
                                                            )}%`,
                                                        }}
                                                    />
                                                </div>
                                                <div className="flex justify-between text-[10px] text-muted-foreground">
                                                    <span>0/20</span>
                                                    <span>10/20</span>
                                                    <span>20/20</span>
                                                </div>
                                            </div>
                                        </>
                                    )}
                            </div>
                        </div>

                        {/* UE recovery hints for UEs below 10/20 */}
                        {ueRecoveries.length > 0 && (
                            <div className="rounded-lg border bg-background/80 p-3.5 space-y-2.5">
                                <div className="flex items-center gap-2 text-xs font-semibold">
                                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                                    <span>
                                        UEs à valider (atteindre 10/20 pour débloquer les ECTS)
                                    </span>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {ueRecoveries.map((ue) => (
                                        <div
                                            key={ue.ueId}
                                            className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                                        >
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                                        {ue.ueCode}
                                                    </Badge>
                                                    <span className="font-medium truncate">{ue.ueName}</span>
                                                </div>
                                                <div className="text-[11px] text-muted-foreground mt-0.5">
                                                    Actuel :{" "}
                                                    {ue.currentAverage !== null
                                                        ? `${ue.currentAverage.toFixed(2)}/20`
                                                        : "Aucune note"}{" "}
                                                    • {ue.ects} ECTS
                                                </div>
                                            </div>
                                            <div className="shrink-0 text-right">
                                                {ue.status === "achievable" && ue.requiredGradeOn20 !== null ? (
                                                    <Badge
                                                        variant="outline"
                                                        className={getDifficultyBadge(ue.requiredGradeOn20).className}
                                                    >
                                                        {ue.requiredGradeOn20.toFixed(2)}/20 requis
                                                    </Badge>
                                                ) : ue.status === "impossible" ? (
                                                    <Badge variant="destructive" className="text-[10px]">
                                                        Hors de portée
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="secondary" className="text-[10px]">
                                                        Complet
                                                    </Badge>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </TabsContent>

                    {/* Tab 2: Rank Optimizer */}
                    <TabsContent value="rank" className="space-y-4 mt-0">
                        {loadingCohort ? (
                            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Chargement de la distribution de la promo…
                            </div>
                        ) : !activeDistribution || activeDistribution.otherAverages.length < 3 ? (
                            <div className="rounded-lg border border-dashed bg-background/60 p-6 text-center text-sm text-muted-foreground">
                                <Trophy className="h-8 w-8 mx-auto mb-2 opacity-50" />
                                <p className="font-medium text-foreground">
                                    Classement de cohorte indisponible pour ce semestre
                                </p>
                                <p className="text-xs mt-1">
                                    Il faut suffisamment d&apos;étudiants ayant saisi leurs notes dans ta filière pour projeter un rang.
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                {/* Scope switcher + Live Rank Projection */}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border bg-background/80 p-3.5">
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-xs font-medium text-muted-foreground">
                                                Projection dans{" "}
                                                <strong className="text-foreground">
                                                    {activeDistribution.name}
                                                </strong>{" "}
                                                ({activeDistribution.totalIncludingSelf} étudiants classés)
                                            </span>
                                            {activeDistribution.cohortAverage !== null && (
                                                <Badge variant="secondary" className="text-[11px]">
                                                    Moy. promo : {activeDistribution.cohortAverage.toFixed(2)}/20
                                                </Badge>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                                            <div className="flex items-baseline gap-1">
                                                <span className="text-xs text-muted-foreground">Réel :</span>
                                                <span className="text-base font-semibold">
                                                    {realRank ? `${realRank.rank}e` : "-"}
                                                </span>
                                            </div>
                                            <ArrowRight className="h-4 w-4 text-muted-foreground" />
                                            <div className="flex items-baseline gap-1.5">
                                                <span className="text-xs text-muted-foreground">Simulé :</span>
                                                <span className="text-xl font-bold text-violet-600 dark:text-violet-300">
                                                    {simulatedRank
                                                        ? `${simulatedRank.rank}e / ${simulatedRank.total}`
                                                        : "-"}
                                                </span>
                                                {simulatedRank && (
                                                    <Badge variant="outline" className="text-xs">
                                                        Top {simulatedRank.topPercent}%
                                                    </Badge>
                                                )}
                                            </div>

                                            {rankDelta !== null && rankDelta !== 0 && (
                                                <Badge
                                                    variant="outline"
                                                    className={
                                                        rankDelta > 0
                                                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                                            : "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30"
                                                    }
                                                >
                                                    {rankDelta > 0 ? (
                                                        <ArrowUpRight className="h-3.5 w-3.5 mr-0.5" />
                                                    ) : (
                                                        <ArrowDownRight className="h-3.5 w-3.5 mr-0.5" />
                                                    )}
                                                    {rankDelta > 0 ? `+${rankDelta}` : rankDelta} place
                                                    {Math.abs(rankDelta) > 1 ? "s" : ""}
                                                </Badge>
                                            )}
                                        </div>
                                    </div>

                                    {cohortDistribution?.groupe && cohortDistribution?.filiere && (
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <Button
                                                type="button"
                                                variant={rankScope === "filiere" ? "default" : "outline"}
                                                size="sm"
                                                onClick={() => setRankScope("filiere")}
                                                className="h-7 text-xs cursor-pointer"
                                            >
                                                {cohortDistribution.filiere.name}
                                            </Button>
                                            <Button
                                                type="button"
                                                variant={rankScope === "groupe" ? "default" : "outline"}
                                                size="sm"
                                                onClick={() => setRankScope("groupe")}
                                                className="h-7 text-xs cursor-pointer"
                                            >
                                                {cohortDistribution.groupe.name}
                                            </Button>
                                        </div>
                                    )}
                                </div>

                                {/* Clickable Rank Targets */}
                                {rankPresets.length > 0 && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                        {rankPresets.map((preset) => {
                                            const canSimulate =
                                                preset.status === "achievable" &&
                                                preset.requiredGradeOn20 !== null;

                                            return (
                                                <div
                                                    key={preset.id}
                                                    className="rounded-lg border bg-background/80 p-3 flex flex-col justify-between gap-2"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div>
                                                            <div className="font-semibold text-sm flex items-center gap-1.5">
                                                                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                                                                {preset.label}
                                                            </div>
                                                            <div className="text-[11px] text-muted-foreground">
                                                                Rang ≤ {preset.targetRank}e • Moy. ≥{" "}
                                                                <strong className="text-foreground">
                                                                    {preset.requiredAverage.toFixed(2)}/20
                                                                </strong>
                                                            </div>
                                                        </div>

                                                        {preset.status === "already_achieved" && (
                                                            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px]">
                                                                Atteint
                                                            </Badge>
                                                        )}
                                                        {preset.status === "impossible" && (
                                                            <Badge variant="destructive" className="text-[10px]">
                                                                Hors de portée
                                                            </Badge>
                                                        )}
                                                    </div>

                                                    {canSimulate && (
                                                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-dashed">
                                                            <span className="text-xs text-muted-foreground">
                                                                Requis :{" "}
                                                                <strong className="text-violet-600 dark:text-violet-300">
                                                                    {preset.requiredGradeOn20!.toFixed(2)}/20
                                                                </strong>
                                                            </span>
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="sm"
                                                                onClick={() =>
                                                                    onFillMissingGrades(preset.requiredGradeOn20!)
                                                                }
                                                                className="h-7 px-2 text-xs cursor-pointer text-violet-600 dark:text-violet-300 hover:bg-violet-500/10"
                                                            >
                                                                <Wand2 className="h-3 w-3 mr-1" />
                                                                Simuler
                                                            </Button>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}
                    </TabsContent>
                </Tabs>
            </CardContent>
        </Card>
    );
}
