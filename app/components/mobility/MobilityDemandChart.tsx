"use client";

import React from "react";
import {DestinationLiveStats, MobilityDestination} from "@lib/mobility/types";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {BarChart3} from "lucide-react";
import {
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";

interface MobilityDemandChartProps {
    destinations: MobilityDestination[];
    liveStats: Record<string, DestinationLiveStats>;
}

interface DemandDatum {
    name: string;
    fullName: string;
    firstChoice: number;
    top3: number;
    quotaMax: number;
    avgScore: number | null;
    refAvg: number;
}

interface TooltipPayloadItem {
    payload?: DemandDatum;
}

function DemandTooltip({active, payload}: { active?: boolean; payload?: TooltipPayloadItem[] }) {
    if (!active || !payload || !payload[0]?.payload) return null;
    const d = payload[0].payload;
    return (
        <div className="bg-background border border-border rounded-lg shadow-xl p-3 text-xs space-y-1 min-w-48">
            <p className="font-semibold text-foreground">{d.fullName}</p>
            <div className="border-t border-border/60 pt-1 space-y-0.5 tabular-nums">
                <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Vœux #1 (pool P2)</span>
                    <span className="font-bold text-indigo-500">{d.firstChoice}</span>
                </div>
                <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Dans le Top 3</span>
                    <span className="font-semibold text-amber-500">{d.top3}</span>
                </div>
                <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Places estimées (max)</span>
                    <span className="font-semibold text-emerald-500">{d.quotaMax}</span>
                </div>
                <div className="flex justify-between gap-4 pt-1 border-t border-border/60">
                    <span className="text-muted-foreground">Moy. ref 2029</span>
                    <span>{d.refAvg.toFixed(2)}/20</span>
                </div>
                {d.avgScore !== null && (
                    <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Moy. candidats live</span>
                        <span className="font-semibold">{d.avgScore.toFixed(2)}/20</span>
                    </div>
                )}
            </div>
        </div>
    );
}

export function MobilityDemandChart({destinations, liveStats}: MobilityDemandChartProps) {
    const data: DemandDatum[] = destinations.map((dest) => {
        const stats = liveStats[dest.slug];
        return {
            name: `${dest.flag} ${dest.city}`,
            fullName: `${dest.flag} ${dest.country} (${dest.city})`,
            firstChoice: stats?.firstChoiceCount ?? 0,
            top3: stats?.top3Count ?? 0,
            quotaMax: dest.quotaMax,
            avgScore: stats?.avgApplicantScore ?? null,
            refAvg: dest.refAverage2029,
        };
    });

    return (
        <Card>
            <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-primary"/>
                    Demande en temps réel vs Capacité (Places)
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                    Données 100 % anonymes basées sur les vœux enregistrés par les étudiants P2 (hors apprentissage)
                </p>
            </CardHeader>
            <CardContent className="pt-3 pr-2">
                <ResponsiveContainer width="100%" height={320}>
                    <BarChart data={data} margin={{top: 8, right: 12, left: -12, bottom: 32}} barGap={3}>
                        <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.08} vertical={false}/>
                        <XAxis
                            dataKey="name"
                            tick={{fontSize: 11, fill: "currentColor", opacity: 0.75}}
                            interval={0}
                            angle={-22}
                            textAnchor="end"
                            height={58}
                        />
                        <YAxis allowDecimals={false} tick={{fontSize: 11, fill: "currentColor", opacity: 0.7}}/>
                        <Tooltip content={<DemandTooltip/>} cursor={{fill: "currentColor", fillOpacity: 0.05}}/>
                        <Legend verticalAlign="top" height={28} wrapperStyle={{fontSize: "12px"}}/>
                        <Bar dataKey="firstChoice" name="Vœux #1" fill="#6366f1" radius={[4, 4, 0, 0]} maxBarSize={22}/>
                        <Bar dataKey="top3" name="Dans le Top 3" fill="#f59e0b" fillOpacity={0.8} radius={[4, 4, 0, 0]} maxBarSize={22}/>
                        <Bar dataKey="quotaMax" name="Places max" fill="#10b981" fillOpacity={0.55} radius={[4, 4, 0, 0]} maxBarSize={22}/>
                    </BarChart>
                </ResponsiveContainer>
            </CardContent>
        </Card>
    );
}
