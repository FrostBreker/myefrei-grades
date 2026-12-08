"use client";

import React from "react";
import { CohortDistributionStats, DistributionBucket } from "@lib/stats/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BarChart3 } from "lucide-react";
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";

interface CohortDistributionChartProps {
    distribution: CohortDistributionStats;
    userAverage: number | null;
    groupLabel?: string;
}

interface BucketDatum extends DistributionBucket {
    isUserBucket: boolean;
}

interface DistributionTooltipProps {
    active?: boolean;
    payload?: { payload?: BucketDatum }[];
}

function DistributionTooltip({ active, payload }: DistributionTooltipProps) {
    if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
        return null;
    }
    const item = payload[0].payload;
    return (
        <div className="bg-background border border-border rounded-lg shadow-xl p-3 text-xs space-y-1 min-w-44">
            <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-foreground">Tranche {item.label}/20</span>
                {item.isUserBucket && (
                    <Badge className="bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30 text-[10px] px-1.5 py-0">
                        Ta tranche
                    </Badge>
                )}
            </div>
            <div className="flex items-center justify-between gap-4 text-muted-foreground">
                <span>Étudiants</span>
                <span className="font-bold text-foreground tabular-nums">
                    {item.count} ({item.percent}%)
                </span>
            </div>
        </div>
    );
}

export function CohortDistributionChart({
    distribution,
    userAverage,
    groupLabel,
}: CohortDistributionChartProps) {
    const data: BucketDatum[] = distribution.buckets.map((bucket) => ({
        ...bucket,
        isUserBucket:
            userAverage !== null &&
            userAverage > 0 &&
            userAverage >= bucket.min &&
            userAverage < bucket.max,
    }));

    return (
        <Card className="overflow-hidden flex flex-col">
            <CardHeader className="pb-3 border-b border-border/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <CardTitle className="text-base font-semibold tracking-tight flex items-center gap-2">
                            <BarChart3 className="h-4 w-4 text-primary" />
                            Distribution des moyennes
                        </CardTitle>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Répartition {groupLabel ? `(${groupLabel})` : "de la cohorte"}
                        </p>
                    </div>
                    {distribution.betterThanPercent !== null && (
                        <Badge
                            variant="secondary"
                            className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30 text-xs"
                        >
                            Au-dessus de {distribution.betterThanPercent}% des étudiants
                        </Badge>
                    )}
                </div>

                {/* Quartiles & Top 10% summary */}
                <div className="grid grid-cols-4 gap-2 pt-3 text-center">
                    <div className="rounded-md bg-muted/50 px-2 py-1.5">
                        <div className="text-[10px] text-muted-foreground">Q1 (25%)</div>
                        <div className="text-xs font-bold tabular-nums">{distribution.q1.toFixed(2)}</div>
                    </div>
                    <div className="rounded-md bg-muted/50 px-2 py-1.5">
                        <div className="text-[10px] text-muted-foreground">Médiane</div>
                        <div className="text-xs font-bold tabular-nums">{distribution.median.toFixed(2)}</div>
                    </div>
                    <div className="rounded-md bg-muted/50 px-2 py-1.5">
                        <div className="text-[10px] text-muted-foreground">Q3 (75%)</div>
                        <div className="text-xs font-bold tabular-nums">{distribution.q3.toFixed(2)}</div>
                    </div>
                    <div className="rounded-md bg-amber-500/10 border border-amber-500/20 px-2 py-1.5">
                        <div className="text-[10px] text-amber-700 dark:text-amber-300">Top 10%</div>
                        <div className="text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300">
                            {distribution.p90.toFixed(2)}
                        </div>
                    </div>
                </div>
            </CardHeader>

            <CardContent className="pt-4 pr-2 flex-1 flex flex-col justify-between">
                <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.08} vertical={false} />
                        <XAxis
                            dataKey="label"
                            tick={{ fontSize: 10, fill: "currentColor", opacity: 0.7 }}
                            interval={0}
                            angle={-20}
                            textAnchor="end"
                            height={36}
                        />
                        <YAxis
                            allowDecimals={false}
                            tick={{ fontSize: 11, fill: "currentColor", opacity: 0.7 }}
                        />
                        <Tooltip content={<DistributionTooltip />} cursor={{ fill: "currentColor", fillOpacity: 0.05 }} />
                        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={32}>
                            {data.map((entry) => (
                                <Cell
                                    key={entry.label}
                                    fill={entry.isUserBucket ? "#6366f1" : "#94a3b8"}
                                    fillOpacity={entry.isUserBucket ? 1 : 0.45}
                                />
                            ))}
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>

                <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 px-2">
                    <span className="flex items-center gap-1.5">
                        <span className="inline-block w-2.5 h-2.5 rounded-sm bg-indigo-500" />
                        Ta tranche {userAverage !== null && userAverage > 0 ? `(${userAverage.toFixed(2)}/20)` : ""}
                    </span>
                    <span className="tabular-nums">
                        Min {distribution.min.toFixed(2)} • Max {distribution.max.toFixed(2)}
                    </span>
                </div>
            </CardContent>
        </Card>
    );
}
