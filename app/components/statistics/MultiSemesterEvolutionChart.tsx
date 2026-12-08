"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TrendingDown, TrendingUp, Activity } from "lucide-react";
import {
    Area,
    AreaChart,
    CartesianGrid,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";

export interface SemesterTimelinePoint {
    id: string;
    shortLabel: string;
    fullLabel: string;
    filiere: string;
    academicYear: string;
    average: number;
    ectsObtained: number;
    totalECTS: number;
    isCurrent: boolean;
}

interface MultiSemesterEvolutionChartProps {
    points: SemesterTimelinePoint[];
}

interface TimelineTooltipProps {
    active?: boolean;
    payload?: { payload?: SemesterTimelinePoint }[];
}

function TimelineTooltip({ active, payload }: TimelineTooltipProps) {
    if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
        return null;
    }
    const item = payload[0].payload;
    return (
        <div className="bg-background border border-border rounded-lg shadow-xl p-3 text-xs space-y-1 min-w-44">
            <div className="font-semibold text-foreground">{item.fullLabel}</div>
            <div className="text-[11px] text-muted-foreground">
                {item.filiere} • {item.academicYear}
            </div>
            <div className="border-t border-border/60 pt-1.5 space-y-1">
                <div className="flex items-center justify-between gap-4">
                    <span className="text-muted-foreground">Moyenne</span>
                    <span className="font-bold text-indigo-600 dark:text-indigo-300 tabular-nums">
                        {item.average.toFixed(2)}/20
                    </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                    <span className="text-muted-foreground">ECTS</span>
                    <span className="font-medium tabular-nums">
                        {item.ectsObtained}/{item.totalECTS}
                    </span>
                </div>
            </div>
        </div>
    );
}

export function MultiSemesterEvolutionChart({ points }: MultiSemesterEvolutionChartProps) {
    if (points.length < 2) {
        return null;
    }

    const cumulativeAvg =
        points.reduce((sum, p) => sum + p.average, 0) / points.length;
    const bestSemester = points.reduce((best, p) => (p.average > best.average ? p : best), points[0]);
    const totalEctsObtained = points.reduce((sum, p) => sum + p.ectsObtained, 0);
    const lastDelta =
        Math.round((points[points.length - 1].average - points[points.length - 2].average) * 100) / 100;

    return (
        <Card className="overflow-hidden">
            <CardHeader className="pb-3 border-b border-border/50">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <CardTitle className="text-base font-semibold tracking-tight flex items-center gap-2">
                            <Activity className="h-4 w-4 text-primary" />
                            Évolution multi-semestres
                        </CardTitle>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Ta progression sur l&apos;ensemble de ton parcours EFREI
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="text-xs tabular-nums">
                            Moy. cumulée : {cumulativeAvg.toFixed(2)}/20
                        </Badge>
                        <Badge variant="outline" className="text-xs tabular-nums">
                            Meilleur : {bestSemester.shortLabel} ({bestSemester.average.toFixed(2)})
                        </Badge>
                        <Badge
                            variant="outline"
                            className={`text-xs tabular-nums ${
                                lastDelta >= 0
                                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                    : "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30"
                            }`}
                        >
                            {lastDelta >= 0 ? (
                                <TrendingUp className="h-3 w-3 mr-1" />
                            ) : (
                                <TrendingDown className="h-3 w-3 mr-1" />
                            )}
                            {lastDelta >= 0 ? `+${lastDelta.toFixed(2)}` : lastDelta.toFixed(2)} pts
                        </Badge>
                        <Badge variant="outline" className="text-xs tabular-nums">
                            {totalEctsObtained} ECTS validés
                        </Badge>
                    </div>
                </div>
            </CardHeader>

            <CardContent className="pt-4 pr-3">
                <ResponsiveContainer width="100%" height={220}>
                    <AreaChart data={points} margin={{ top: 10, right: 16, left: -16, bottom: 4 }}>
                        <defs>
                            <linearGradient id="multiSemGradient" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                                <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.08} vertical={false} />
                        <XAxis
                            dataKey="shortLabel"
                            tick={{ fontSize: 12, fill: "currentColor", opacity: 0.75 }}
                        />
                        <YAxis
                            domain={[0, 20]}
                            ticks={[0, 5, 10, 15, 20]}
                            tick={{ fontSize: 11, fill: "currentColor", opacity: 0.7 }}
                        />
                        <Tooltip content={<TimelineTooltip />} />
                        <ReferenceLine y={10} stroke="#ef4444" strokeDasharray="4 4" strokeOpacity={0.45} />
                        <Area
                            type="monotone"
                            dataKey="average"
                            stroke="#6366f1"
                            strokeWidth={2.5}
                            fill="url(#multiSemGradient)"
                            dot={{ r: 5, fill: "#6366f1", strokeWidth: 2, stroke: "#fff" }}
                            activeDot={{ r: 7, fill: "#6366f1" }}
                        />
                    </AreaChart>
                </ResponsiveContainer>
            </CardContent>
        </Card>
    );
}
