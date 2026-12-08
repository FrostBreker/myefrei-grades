"use client";

import React, {useMemo, useState} from "react";
import {UE} from "@lib/grades/types";
import {SubjectStatSummary, UEWithModulesStats} from "@lib/stats/types";
import {Accordion, AccordionContent, AccordionItem, AccordionTrigger} from "@/components/ui/accordion";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {BookOpen, ChevronsDownUp, ChevronsUpDown} from "lucide-react";
import {RankDisplay} from "@components/statistics/RankDisplay";
import {TrendIndicator} from "@components/statistics/ComparisonIndicator";

function getGradeColorClass(grade: number | null): string {
    if (grade === null) return "text-muted-foreground";
    if (grade >= 14) return "text-emerald-500";
    if (grade >= 10) return "text-indigo-500";
    if (grade >= 8) return "text-amber-500";
    return "text-red-500";
}

function DeltaBadge({delta}: { delta: number | null }) {
    if (delta === null) return null;
    const isPositive = delta >= 0;
    return (
        <span
            className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                isPositive
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    : "bg-red-500/15 text-red-600 dark:text-red-400"
            }`}
            title="Écart par rapport à la moyenne du groupe"
        >
            {isPositive ? "+" : ""}{delta.toFixed(2)}
        </span>
    );
}

function PositionRangeBar({
    min,
    max,
    groupAverage,
    userAverage,
}: {
    min: number | null;
    max: number | null;
    groupAverage: number | null;
    userAverage: number | null;
}) {
    if (min === null || max === null) return null;

    const clamp = (val: number) => Math.max(0, Math.min(100, (val / 20) * 100));
    const minPct = clamp(min);
    const maxPct = clamp(max);
    const widthPct = Math.max(2, maxPct - minPct);
    const avgPct = groupAverage !== null ? clamp(groupAverage) : null;
    const userPct = userAverage !== null ? clamp(userAverage) : null;

    return (
        <div
            className="relative h-2 w-full rounded-full bg-muted overflow-visible"
            title={`Min: ${min.toFixed(2)} | Moy: ${groupAverage?.toFixed(2) ?? "-"} | Max: ${max.toFixed(2)}${userAverage !== null ? ` | Toi: ${userAverage.toFixed(2)}` : ""}`}
        >
            {/* [min, max] spread */}
            <div
                className="absolute top-0 h-full rounded-full bg-primary/25"
                style={{left: `${minPct}%`, width: `${widthPct}%`}}
            />
            {/* Group average marker */}
            {avgPct !== null && (
                <div
                    className="absolute -top-0.5 h-3 w-0.5 bg-amber-500 rounded-full"
                    style={{left: `${avgPct}%`}}
                />
            )}
            {/* User average dot */}
            {userPct !== null && (
                <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3 w-3 rounded-full bg-indigo-500 ring-2 ring-background shadow-sm"
                    style={{left: `${userPct}%`}}
                />
            )}
        </div>
    );
}

function buildFallbackUEStats(ues: UE[]): UEWithModulesStats[] {
    return ues.map((ue) => ({
        id: ue.id,
        code: ue.code,
        name: ue.name,
        ects: ue.ects,
        coefficient: ue.coefficient,
        userAverage: ue.average ?? null,
        groupAverage: null,
        median: null,
        min: null,
        max: null,
        userRank: null,
        userRankDelta: 0,
        numberOfStudents: 0,
        deltaFromAverage: null,
        modules: ue.modules.map((mod) => ({
            id: mod.id,
            code: mod.code,
            name: mod.name,
            coefficient: mod.coefficient,
            userAverage: mod.average ?? null,
            groupAverage: null,
            median: null,
            min: null,
            max: null,
            userRank: null,
            userRankDelta: 0,
            numberOfStudents: 0,
            deltaFromAverage: null,
        })),
    }));
}

function ModuleStatRow({mod}: { mod: SubjectStatSummary }) {
    const hasGroupData = mod.numberOfStudents > 0 && mod.groupAverage !== null;

    return (
        <div className="p-3 bg-muted/35 hover:bg-muted/55 transition-colors rounded-lg border border-border/40 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <Badge variant="outline" className="text-[11px] font-mono shrink-0">
                        {mod.code}
                    </Badge>
                    <span className="font-medium text-xs md:text-sm">{mod.name}</span>
                    {mod.coefficient !== undefined && mod.coefficient > 0 && (
                        <span className="text-[11px] text-muted-foreground">
                            (coef. {mod.coefficient})
                        </span>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs shrink-0">
                    <div className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">Toi :</span>
                        <span className={`font-bold tabular-nums ${getGradeColorClass(mod.userAverage)}`}>
                            {mod.userAverage !== null ? `${mod.userAverage.toFixed(2)}/20` : "–"}
                        </span>
                        <DeltaBadge delta={mod.deltaFromAverage}/>
                    </div>

                    {hasGroupData && (
                        <div className="flex items-center gap-1 pl-2 border-l border-border/60">
                            <RankDisplay rank={mod.userRank} total={mod.numberOfStudents}/>
                            <TrendIndicator value={mod.userRankDelta}/>
                        </div>
                    )}
                </div>
            </div>

            {hasGroupData ? (
                <div className="space-y-1.5">
                    <PositionRangeBar
                        min={mod.min}
                        max={mod.max}
                        groupAverage={mod.groupAverage}
                        userAverage={mod.userAverage}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                            <span>
                                Moy. <strong className="text-foreground">{mod.groupAverage?.toFixed(2)}</strong>
                            </span>
                            {mod.median !== null && (
                                <span>
                                    Méd. <strong className="text-foreground">{mod.median.toFixed(2)}</strong>
                                </span>
                            )}
                            {mod.min !== null && mod.max !== null && (
                                <span>
                                    Min/Max{" "}
                                    <strong className="text-foreground">
                                        {mod.min.toFixed(2)} – {mod.max.toFixed(2)}
                                    </strong>
                                </span>
                            )}
                        </div>
                        <span>{mod.numberOfStudents} étudiant{mod.numberOfStudents > 1 ? "s" : ""}</span>
                    </div>
                </div>
            ) : (
                <p className="text-[11px] text-muted-foreground italic">
                    Pas encore de statistiques de groupe pour cette matière.
                </p>
            )}
        </div>
    );
}

export function UEList({ues, ueStats}: { ues: UE[]; ueStats?: UEWithModulesStats[]; semesterId?: string }) {
    const items = useMemo(
        () => (ueStats && ueStats.length > 0 ? ueStats : buildFallbackUEStats(ues)),
        [ueStats, ues]
    );

    const [openItems, setOpenItems] = useState<string[]>(() =>
        items.length > 0 ? [items[0].id] : []
    );

    if (items.length === 0) {
        return (
            <p className="text-sm text-muted-foreground">Aucune UE trouvée pour ce groupe.</p>
        );
    }

    const allExpanded = openItems.length === items.length;
    const toggleAll = () => {
        setOpenItems(allExpanded ? [] : items.map((ue) => ue.id));
    };

    return (
        <Card>
            <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <CardTitle className="text-base font-semibold tracking-tight flex items-center gap-2">
                            <BookOpen className="h-4 w-4 text-primary"/>
                            Détail par UE et par matière
                        </CardTitle>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Barre de position : <span className="inline-block w-2 h-2 rounded-full bg-indigo-500 align-middle mx-0.5"/> ta note ·{" "}
                            <span className="inline-block w-1.5 h-2.5 bg-amber-500 align-middle mx-0.5 rounded-xs"/> moy. groupe · zone [min – max]
                        </p>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5 self-start sm:self-auto cursor-pointer"
                        onClick={toggleAll}
                    >
                        {allExpanded ? (
                            <>
                                <ChevronsDownUp className="h-3.5 w-3.5"/>
                                Tout replier
                            </>
                        ) : (
                            <>
                                <ChevronsUpDown className="h-3.5 w-3.5"/>
                                Tout déplier
                            </>
                        )}
                    </Button>
                </div>
            </CardHeader>

            <CardContent className="pt-0">
                <Accordion
                    type="multiple"
                    value={openItems}
                    onValueChange={setOpenItems}
                    className="space-y-2.5"
                >
                    {items.map((ue) => {
                        const hasUeGroupData = ue.numberOfStudents > 0 && ue.groupAverage !== null;
                        return (
                            <AccordionItem key={ue.id} value={ue.id} className="border rounded-lg px-0">
                                <AccordionTrigger className="px-3 md:px-4 py-3 hover:no-underline cursor-pointer">
                                    <div className="flex flex-col md:flex-row md:items-center justify-between w-full mr-2 md:mr-4 gap-2 text-left">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <Badge variant="outline" className="text-xs font-mono">
                                                {ue.code}
                                            </Badge>
                                            <span className="font-semibold text-xs md:text-sm">
                                                {ue.name}
                                            </span>
                                            {ue.ects !== undefined && (
                                                <Badge variant="secondary" className="text-[10px]">
                                                    {ue.ects > 0 ? `${ue.ects} ECTS` : "Hors UE"}
                                                </Badge>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 md:gap-3 text-xs">
                                            <div className="flex items-center gap-1.5">
                                                <span className={`font-bold tabular-nums ${getGradeColorClass(ue.userAverage)}`}>
                                                    {ue.userAverage !== null ? `${ue.userAverage.toFixed(2)}/20` : "–"}
                                                </span>
                                                <DeltaBadge delta={ue.deltaFromAverage}/>
                                            </div>
                                            {hasUeGroupData && (
                                                <>
                                                    <span className="text-muted-foreground tabular-nums hidden sm:inline">
                                                        Moy. {ue.groupAverage?.toFixed(2)}
                                                    </span>
                                                    <div className="flex items-center gap-1 pl-2 border-l border-border/60">
                                                        <RankDisplay rank={ue.userRank} total={ue.numberOfStudents}/>
                                                        <TrendIndicator value={ue.userRankDelta}/>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </AccordionTrigger>

                                <AccordionContent className="px-3 md:px-4 pb-4 space-y-3">
                                    {hasUeGroupData && (
                                        <div className="p-2.5 rounded-lg bg-primary/5 border border-primary/15 space-y-1.5">
                                            <PositionRangeBar
                                                min={ue.min}
                                                max={ue.max}
                                                groupAverage={ue.groupAverage}
                                                userAverage={ue.userAverage}
                                            />
                                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                                    <span>
                                                        Moy. UE <strong className="text-foreground">{ue.groupAverage?.toFixed(2)}</strong>
                                                    </span>
                                                    {ue.median !== null && (
                                                        <span>
                                                            Médiane <strong className="text-foreground">{ue.median.toFixed(2)}</strong>
                                                        </span>
                                                    )}
                                                    {ue.min !== null && ue.max !== null && (
                                                        <span>
                                                            Min / Max <strong className="text-foreground">{ue.min.toFixed(2)} – {ue.max.toFixed(2)}</strong>
                                                        </span>
                                                    )}
                                                </div>
                                                <span>{ue.numberOfStudents} étudiant{ue.numberOfStudents > 1 ? "s" : ""}</span>
                                            </div>
                                        </div>
                                    )}

                                    <div className="space-y-2">
                                        {ue.modules.map((mod) => (
                                            <ModuleStatRow key={mod.id} mod={mod}/>
                                        ))}
                                    </div>
                                </AccordionContent>
                            </AccordionItem>
                        );
                    })}
                </Accordion>
            </CardContent>
        </Card>
    );
}

export function SkeletonUEList() {
    return (
        <Card>
            <CardHeader className="pb-3">
                <div className="h-5 w-48 bg-muted rounded animate-pulse"/>
            </CardHeader>
            <CardContent className="space-y-2.5">
                {[...Array(4)].map((_, i) => (
                    <div key={i} className="border rounded-lg p-3 md:p-4 animate-pulse space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <div className="h-5 w-14 bg-muted rounded"/>
                                <div className="h-5 w-40 bg-muted rounded"/>
                            </div>
                            <div className="h-5 w-24 bg-muted rounded"/>
                        </div>
                    </div>
                ))}
            </CardContent>
        </Card>
    );
}
