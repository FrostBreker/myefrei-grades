"use client";

import React, { useMemo, useState } from "react";
import { SubjectStatSummary, UEWithModulesStats } from "@lib/stats/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Compass } from "lucide-react";
import {
    Legend,
    PolarAngleAxis,
    PolarGrid,
    PolarRadiusAxis,
    Radar,
    RadarChart,
    ResponsiveContainer,
    Tooltip,
} from "recharts";

interface UERadarChartProps {
    ueStats: UEWithModulesStats[];
}

interface RadarDatum {
    subject: string;
    fullName: string;
    code: string;
    userAverage: number;
    groupAverage: number;
    max: number;
    hasUser: boolean;
    hasGroup: boolean;
}

interface RadarTooltipProps {
    active?: boolean;
    payload?: { payload?: RadarDatum }[];
}

function RadarTooltip({ active, payload }: RadarTooltipProps) {
    if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
        return null;
    }
    const item = payload[0].payload;
    const delta = item.hasUser && item.hasGroup ? item.userAverage - item.groupAverage : null;

    return (
        <div className="bg-background border border-border rounded-lg shadow-xl p-3 text-xs space-y-1.5 min-w-48 max-w-60">
            <div>
                <p className="font-semibold text-foreground leading-snug">{item.fullName}</p>
                <p className="text-[11px] text-muted-foreground">{item.code}</p>
            </div>
            <div className="border-t border-border/60 pt-1.5 space-y-1">
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="inline-block w-2 h-2 rounded-full bg-indigo-500" />
                        Ta moyenne
                    </span>
                    <span className="font-bold tabular-nums">
                        {item.hasUser ? `${item.userAverage.toFixed(2)}/20` : "–"}
                    </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="inline-block w-2 h-2 rounded-full bg-amber-500" />
                        Moy. groupe
                    </span>
                    <span className="font-semibold tabular-nums">
                        {item.hasGroup ? `${item.groupAverage.toFixed(2)}/20` : "–"}
                    </span>
                </div>
                {delta !== null && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="text-muted-foreground">Écart</span>
                        <span
                            className={`font-semibold tabular-nums ${
                                delta >= 0 ? "text-emerald-500" : "text-red-500"
                            }`}
                        >
                            {delta >= 0 ? "+" : ""}
                            {delta.toFixed(2)}
                        </span>
                    </div>
                )}
                {item.max > 0 && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="text-muted-foreground">Max groupe</span>
                        <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                            {item.max.toFixed(2)}/20
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
}

function toRadarData(items: SubjectStatSummary[], useCode: boolean): RadarDatum[] {
    return items
        .filter((item) => item.userAverage !== null || item.groupAverage !== null)
        .map((item) => {
            const label = useCode ? item.code : item.name;
            const subject = label.length > 14 ? `${label.slice(0, 13)}…` : label;
            return {
                subject,
                fullName: item.name,
                code: item.code,
                userAverage: item.userAverage !== null ? Number(item.userAverage.toFixed(2)) : 0,
                groupAverage: item.groupAverage !== null ? Number(item.groupAverage.toFixed(2)) : 0,
                max: item.max !== null ? Number(item.max.toFixed(2)) : 0,
                hasUser: item.userAverage !== null,
                hasGroup: item.groupAverage !== null,
            };
        });
}

export function UERadarChart({ ueStats }: UERadarChartProps) {
    const [showMax, setShowMax] = useState(false);

    const { data, isModuleFallback } = useMemo(() => {
        const ueData = toRadarData(ueStats, true);
        if (ueData.length >= 3) {
            return { data: ueData, isModuleFallback: false };
        }
        const moduleData = toRadarData(
            ueStats.flatMap((u) => u.modules),
            true
        ).slice(0, 8);
        return { data: moduleData, isModuleFallback: true };
    }, [ueStats]);

    if (data.length < 3) {
        return null;
    }

    return (
        <Card className="overflow-hidden flex flex-col">
            <CardHeader className="pb-3 border-b border-border/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <CardTitle className="text-base font-semibold tracking-tight flex items-center gap-2">
                            <Compass className="h-4 w-4 text-primary" />
                            Profil Radar par {isModuleFallback ? "matière" : "UE"}
                        </CardTitle>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Visualise tes forces et axes de progression d&apos;un coup d&apos;œil
                        </p>
                    </div>
                    <Button
                        type="button"
                        variant={showMax ? "default" : "outline"}
                        size="sm"
                        onClick={() => setShowMax((prev) => !prev)}
                        className="h-7 px-2.5 text-xs cursor-pointer"
                    >
                        {showMax ? "Masquer max" : "Afficher max"}
                    </Button>
                </div>
            </CardHeader>

            <CardContent className="pt-3 flex-1 flex items-center justify-center">
                <ResponsiveContainer width="100%" height={295}>
                    <RadarChart cx="50%" cy="50%" outerRadius="72%" data={data}>
                        <PolarGrid stroke="currentColor" strokeOpacity={0.15} />
                        <PolarAngleAxis
                            dataKey="subject"
                            tick={{ fontSize: 11, fill: "currentColor", opacity: 0.8 }}
                        />
                        <PolarRadiusAxis
                            angle={90}
                            domain={[0, 20]}
                            tickCount={5}
                            tick={{ fontSize: 10, fill: "currentColor", opacity: 0.5 }}
                        />
                        <Tooltip content={<RadarTooltip />} />
                        <Legend wrapperStyle={{ fontSize: "12px" }} />
                        {showMax && (
                            <Radar
                                name="Max groupe"
                                dataKey="max"
                                stroke="#10b981"
                                fill="#10b981"
                                fillOpacity={0.08}
                                strokeDasharray="4 4"
                                strokeWidth={1.5}
                            />
                        )}
                        <Radar
                            name="Moy. groupe"
                            dataKey="groupAverage"
                            stroke="#f59e0b"
                            fill="#f59e0b"
                            fillOpacity={0.15}
                            strokeWidth={2}
                        />
                        <Radar
                            name="Ta moyenne"
                            dataKey="userAverage"
                            stroke="#6366f1"
                            fill="#6366f1"
                            fillOpacity={0.32}
                            strokeWidth={2.5}
                        />
                    </RadarChart>
                </ResponsiveContainer>
            </CardContent>
        </Card>
    );
}
