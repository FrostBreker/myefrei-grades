"use client";

import {useState} from "react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {Flag, Loader2} from "lucide-react";
import {Rank} from "@lib/stats/types";
import {TrendIndicator} from "@components/statistics/ComparisonIndicator";


const rankStyles: Record<number, string> = {
    1: "bg-gradient-to-r from-yellow-400 to-yellow-500 text-black shadow-[0_0_20px_rgba(250,204,21,0.5)]",
    2: "bg-gradient-to-r from-zinc-300 to-zinc-400 text-black shadow-[0_0_16px_rgba(161,161,170,0.4)]",
    3: "bg-gradient-to-r from-amber-600 to-amber-700 text-white shadow-[0_0_16px_rgba(180,83,9,0.4)]",
}

interface LeaderboardProps {
    data: Rank[];
    isUser?: boolean;
    currentUserId?: string;
    semester?: number;
    academicYear?: string;
}

// Leaderboard show group rankings
export function Leaderboard({data, isUser = false, currentUserId, semester, academicYear}: LeaderboardProps) {
    const [reportingUser, setReportingUser] = useState<{ userId: string; displayName: string; average: number } | null>(null);
    const [reason, setReason] = useState("Notes incohérentes ou suspectes");
    const [submitting, setSubmitting] = useState(false);
    const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});
    const [feedback, setFeedback] = useState<string | null>(null);

    const handleSubmitReport = async () => {
        if (!reportingUser || !semester || !academicYear) return;
        setSubmitting(true);
        setFeedback(null);
        try {
            const res = await fetch("/api/stats/report", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    reportedUserId: reportingUser.userId,
                    semester,
                    academicYear,
                    reason,
                }),
            });
            const json = await res.json();
            if (res.ok && json.success) {
                setReportedIds((prev) => ({...prev, [reportingUser.userId]: true}));
                setReportingUser(null);
            } else {
                setFeedback(json.error || "Erreur lors du signalement");
            }
        } catch {
            setFeedback("Erreur réseau lors du signalement");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <>
            <Card className="w-full border-muted/40 bg-background/80 backdrop-blur">
                <CardHeader className="pb-4">
                    <CardTitle className="flex items-center gap-2 text-lg">
                        🏆 Classement {isUser ? "des étudiants" : "par groupe"}
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow className="border-muted/40">
                                <TableHead className="w-16"></TableHead>
                                <TableHead>{isUser ? "Étudiant" : "Groupe"}</TableHead>
                                <TableHead className="text-right">Moyenne</TableHead>
                            </TableRow>
                        </TableHeader>

                        <TableBody>
                            {data.map((item) => {
                                const name = item.name.split("/-/")[0];
                                const group = item.name.split("/-/")[1] || "N/A";
                                const shouldBlur = isUser && name === "John Doe";
                                const canReport =
                                    isUser &&
                                    Boolean(item.userId) &&
                                    Boolean(semester) &&
                                    Boolean(academicYear) &&
                                    item.userId !== currentUserId;
                                const alreadyReported = item.userId ? Boolean(reportedIds[item.userId]) : false;

                                return (
                                    <TableRow
                                        key={`${item.rank.current}-${item.userId ?? item.name}`}
                                        className="transition-colors hover:bg-muted/40"
                                    >
                                        {/* Rank */}
                                        <TableCell>
                                            <div
                                                className={`
                        flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold
                        ${rankStyles[item.rank.current] ?? "bg-muted text-muted-foreground"}
                      `}
                                            >
                                                {item.rank.current}
                                            </div>
                                        </TableCell>

                                        {/* Name */}
                                        <TableCell className="font-medium">
                                            <div className="flex items-center gap-2">
                                                {
                                                    shouldBlur ? (
                                                        <a href={"/settings"} className={shouldBlur ? "blur-xs select-none cursor-help" : ""} title={shouldBlur ? "Vous pouvez afficher votre nom dans les paramètres" : ""}>
                                                            {name}
                                                        </a>
                                                    ) : (
                                                        <span>{name}</span>
                                                    )
                                                }

                                                {
                                                    isUser && (
                                                        <Badge variant="secondary" className="text-xs">
                                                            {group}
                                                        </Badge>
                                                    )
                                                }

                                                <TrendIndicator value={item.rank.raw}/>
                                            </div>
                                        </TableCell>

                                        {/* Average + optional report button */}
                                        <TableCell className="text-right font-mono text-sm">
                                            <div className="inline-flex items-center justify-end gap-1.5">
                                                <span>{item.average.current.toFixed(2)}</span>
                                                <TrendIndicator value={item.average.raw}/>
                                                {canReport && item.userId && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        disabled={alreadyReported}
                                                        title={alreadyReported ? "Profil déjà signalé" : "Signaler un profil suspect"}
                                                        onClick={() => {
                                                            setFeedback(null);
                                                            setReason("Notes incohérentes ou suspectes");
                                                            setReportingUser({
                                                                userId: item.userId!,
                                                                displayName: shouldBlur ? `Étudiant #${item.rank.current}` : name,
                                                                average: item.average.current,
                                                            });
                                                        }}
                                                        className="h-6 w-6 text-muted-foreground/60 hover:text-destructive cursor-pointer"
                                                    >
                                                        <Flag className={`h-3.5 w-3.5 ${alreadyReported ? "text-amber-500" : ""}`}/>
                                                    </Button>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            <Dialog open={Boolean(reportingUser)} onOpenChange={(open) => !open && setReportingUser(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Flag className="h-4 w-4 text-destructive"/>
                            Signaler un profil suspect
                        </DialogTitle>
                        <DialogDescription>
                            Le signalement est anonyme et sera examiné par un administrateur pour préserver la fiabilité du classement.
                        </DialogDescription>
                    </DialogHeader>

                    {reportingUser && (
                        <div className="space-y-3 py-2">
                            <div className="text-sm rounded-md bg-muted/50 p-3">
                                Profil : <strong>{reportingUser.displayName}</strong> ({reportingUser.average.toFixed(2)}/20)
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-medium text-muted-foreground">Motif (optionnel)</label>
                                <Input
                                    value={reason}
                                    onChange={(e) => setReason(e.target.value)}
                                    placeholder="Ex: Moyenne incohérente, notes fictives..."
                                    maxLength={300}
                                />
                            </div>
                            {feedback && <p className="text-xs text-destructive">{feedback}</p>}
                        </div>
                    )}

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setReportingUser(null)}
                            className="cursor-pointer"
                        >
                            Annuler
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={handleSubmitReport}
                            disabled={submitting}
                            className="cursor-pointer"
                        >
                            {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin"/>}
                            Envoyer le signalement
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}