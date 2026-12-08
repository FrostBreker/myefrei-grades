"use client";

import React, {useMemo, useState} from "react";
import {UEWithModulesStats, SubjectStatSummary} from "@lib/stats/types";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Award, TrendingDown, TrendingUp, BarChart2} from "lucide-react";
import {
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";

interface SubjectComparisonChartProps {
    ueStats: UEWithModulesStats[];
}

interface ChartDatum {
    shortLabel: string;
    fullName: string;
    code: string;
    userAverage: number | null;
    groupAverage: number | null;
    median: number | null;
    min: number | null;
    max: number | null;
    userRank: number | null;
    numberOfStudents: number;
    delta: number | null;
}

interface CustomTooltipPayloadItem {
    payload?: ChartDatum;
}

interface CustomTooltipProps {
    active?: boolean;
    payload?: CustomTooltipPayloadItem[];
}

function SubjectTooltip({active, payload}: CustomTooltipProps) {
    if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
        return null;
    }
    const item = payload[0].payload;
    return (
        <div className="bg-background border border-border rounded-lg shadow-xl p-3 text-xs space-y-1.5 min-w-52 max-w-64">
            <div>
                <p className="font-semibold text-foreground leading-snug">{item.fullName}</p>
                <p className="text-[11px] text-muted-foreground">{item.code}</p>
            </div>
            <div className="border-t border-border/60 pt-1.5 space-y-1">
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="inline-block w-2 h-2 rounded-full bg-indigo-500"/>
                        Ta moyenne
                    </span>
                    <span className="font-bold tabular-nums">
                        {item.userAverage !== null ? `${item.userAverage.toFixed(2)}/20` : "–"}
                    </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="inline-block w-2 h-2 rounded-full bg-amber-500"/>
                        Moy. groupe
                    </span>
                    <span className="font-semibold tabular-nums">
                        {item.groupAverage !== null ? `${item.groupAverage.toFixed(2)}/20` : "–"}
                    </span>
                </div>
                {item.delta !== null && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="text-muted-foreground">Écart</span>
                        <span className={`font-semibold tabular-nums ${item.delta >= 0 ? "text-emerald-500" : "text-red-500"}`}>
                            {item.delta >= 0 ? "+" : ""}{item.delta.toFixed(2)}
                        </span>
                    </div>
                )}
                {item.median !== null && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="text-muted-foreground">Médiane</span>
                        <span className="tabular-nums">{item.median.toFixed(2)}/20</span>
                    </div>
                )}
                {item.min !== null && item.max !== null && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="text-muted-foreground">Min / Max</span>
                        <span className="tabular-nums">
                            {item.min.toFixed(2)} – {item.max.toFixed(2)}
                        </span>
                    </div>
                )}
                {item.userRank !== null && item.numberOfStudents > 0 && (
                    <div className="flex items-center justify-between gap-4 pt-1 border-t border-border/60">
                        <span className="text-muted-foreground">Classement</span>
                        <span className="font-bold tabular-nums text-primary">
                            #{item.userRank}/{item.numberOfStudents}
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
}

function truncateLabel(text: string, maxLen: number): string {
    if (text.length <= maxLen) return text;
    return `${text.slice(0, maxLen - 1)}…`;
}

function toChartDatum(item: SubjectStatSummary, useCodeAsShort: boolean): ChartDatum {
    const shortBase = useCodeAsShort ? item.code : item.name;
    return {
        shortLabel: truncateLabel(shortBase, useCodeAsShort ? 12 : 16),
        fullName: item.name,
        code: item.code,
        userAverage: item.userAverage !== null ? Number(item.userAverage.toFixed(2)) : null,
        groupAverage: item.groupAverage !== null ? Number(item.groupAverage.toFixed(2)) : null,
        median: item.median,
        min: item.min,
        max: item.max,
        userRank: item.userRank,
        numberOfStudents: item.numberOfStudents,
        delta: item.deltaFromAverage,
    };
}

export function SubjectComparisonChart({ueStats}: SubjectComparisonChartProps) {
    const [mode, setMode] = useState<"modules" | "ues">("modules");

    const allModules = useMemo(
        () => ueStats.flatMap((ue) => ue.modules),
        [ueStats]
    );

    const chartData = useMemo(() => {
        const source = mode === "ues" ? ueStats : allModules;
        return source
            .filter((item) => item.userAverage !== null || item.groupAverage !== null)
            .map((item) => toChartDatum(item, mode === "ues"));
    }, [mode, ueStats, allModules]);

    const insights = useMemo(() => {
        const ranked = allModules.filter(
            (m) => m.userAverage !== null && m.groupAverage !== null && m.deltaFromAverage !== null
        );
        if (ranked.length === 0) return null;

        const sortedByDelta = [...ranked].sort(
            (a, b) => (b.deltaFromAverage ?? 0) - (a.deltaFromAverage ?? 0)
        );
        const best = sortedByDelta[0];
        const weakest = sortedByDelta[sortedByDelta.length - 1];
        const aboveCount = ranked.filter((m) => (m.deltaFromAverage ?? 0) >= 0).length;

        return {
            best,
            weakest: sortedByDelta.length > 1 ? weakest : null,
            aboveCount,
            total: ranked.length,
        };
    }, [allModules]);

    if (chartData.length === 0) {
        return null;
    }

    return (
        <Card className="overflow-hidden">
            <CardHeader className="pb-3 border-b border-border/50">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <CardTitle className="text-base font-semibold tracking-tight flex items-center gap-2">
                            <BarChart2 className="h-4 w-4 text-primary"/>
                            Comparaison par {mode === "modules" ? "matière" : "UE"}
                        </CardTitle>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Ta moyenne face à la moyenne du groupe
                        </p>
                    </div>
                    <div className="inline-flex items-center rounded-lg bg-muted p-1 self-start sm:self-auto">
                        <Button
                            type="button"
                            size="sm"
                            variant={mode === "modules" ? "default" : "ghost"}
                            className="h-7 px-3 text-xs cursor-pointer"
                            onClick={() => setMode("modules")}
                        >
                            Par matière
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant={mode === "ues" ? "default" : "ghost"}
                            className="h-7 px-3 text-xs cursor-pointer"
                            onClick={() => setMode("ues")}
                        >
                            Par UE
                        </Button>
                    </div>
                </div>

                {insights && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3">
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs">
                            <div className="min-w-0">
                                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                                    <TrendingUp className="h-3 w-3 shrink-0"/>
                                    Point fort
                                </div>
                                <div className="font-semibold truncate">{insights.best.name}</div>
                            </div>
                            <Badge variant="secondary" className="shrink-0 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 tabular-nums">
                                {(insights.best.deltaFromAverage ?? 0) >= 0 ? "+" : ""}
                                {(insights.best.deltaFromAverage ?? 0).toFixed(2)}
                            </Badge>
                        </div>

                        {insights.weakest && (
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-xs">
                                <div className="min-w-0">
                                    <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1">
                                        <TrendingDown className="h-3 w-3 shrink-0"/>
                                        À renforcer
                                    </div>
                                    <div className="font-semibold truncate">{insights.weakest.name}</div>
                                </div>
                                <Badge variant="secondary" className="shrink-0 bg-amber-500/15 text-amber-600 dark:text-amber-400 tabular-nums">
                                    {(insights.weakest.deltaFromAverage ?? 0) >= 0 ? "+" : ""}
                                    {(insights.weakest.deltaFromAverage ?? 0).toFixed(2)}
                                </Badge>
                            </div>
                        )}

                        <div className="flex items-center justify-between gap-2 rounded-lg bg-indigo-500/10 border border-indigo-500/20 px-3 py-2 text-xs">
                            <div className="min-w-0">
                                <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium flex items-center gap-1">
                                    <Award className="h-3 w-3 shrink-0"/>
                                    Au-dessus de la moyenne
                                </div>
                                <div className="font-semibold">
                                    {insights.aboveCount} / {insights.total} matières
                                </div>
                            </div>
                            <Badge variant="secondary" className="shrink-0 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 tabular-nums">
                                {Math.round((insights.aboveCount / insights.total) * 100)}%
                            </Badge>
                        </div>
                    </div>
                )}
            </CardHeader>

            <CardContent className="pt-4 pr-2">
                <ResponsiveContainer width="100%" height={280}>
                    <BarChart
                        data={chartData}
                        margin={{top: 8, right: 12, left: -12, bottom: 28}}
                        barGap={3}
                    >
                        <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.08} vertical={false}/>
                        <XAxis
                            dataKey="shortLabel"
                            tick={{fontSize: 11, fill: "currentColor", opacity: 0.7}}
                            interval={0}
                            angle={chartData.length > 5 ? -22 : 0}
                            textAnchor={chartData.length > 5 ? "end" : "middle"}
                            height={chartData.length > 5 ? 52 : 30}
                        />
                        <YAxis
                            domain={[0, 20]}
                            ticks={[0, 5, 10, 15, 20]}
                            tick={{fontSize: 11, fill: "currentColor", opacity: 0.7}}
                        />
                        <Tooltip content={<SubjectTooltip/>} cursor={{fill: "currentColor", fillOpacity: 0.05}}/>
                        <Legend
                            verticalAlign="top"
                            height={28}
                            wrapperStyle={{fontSize: "12px"}}
                        />
                        <ReferenceLine y={10} stroke="#ef4444" strokeDasharray="4 4" strokeOpacity={0.45}/>
                        <Bar
                            dataKey="userAverage"
                            name="Ta moyenne"
                            fill="#6366f1"
                            radius={[4, 4, 0, 0]}
                            maxBarSize={28}
                        />
                        <Bar
                            dataKey="groupAverage"
                            name="Moy. groupe"
                            fill="#f59e0b"
                            fillOpacity={0.75}
                            radius={[4, 4, 0, 0]}
                            maxBarSize={28}
                        />
                    </BarChart>
                </ResponsiveContainer>
            </CardContent>
        </Card>
    );
}
