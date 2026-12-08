"use client";

import { toast } from "@components/ui/ToastProvider";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Award, CheckCircle2, Edit3, Loader2, Lock, Trash2, Trophy } from "lucide-react";
import { AcademicPath, StudentOfficialRankingView, UserSemester } from "@lib/grades/types";
import {
    getAcademicYearLockDate,
    getDisplaySemesterShortLabel,
    isAcademicYearLocked
} from "@lib/grades/utils";

interface PathAnnualSummaryCardProps {
    path: AcademicPath;
    s1?: UserSemester;
    s2?: UserSemester;
    officialRanking: StudentOfficialRankingView | null;
    onRankingUpdated: () => void;
}

export default function PathAnnualSummaryCard({
    path,
    s1,
    s2,
    officialRanking,
    onRankingUpdated
}: PathAnnualSummaryCardProps) {
    const [dialogOpen, setDialogOpen] = useState(false);
    const [saving, setSaving] = useState(false);

    const [annualAverage, setAnnualAverage] = useState<string>(
        path.manualOfficialRanking?.annualAverage?.toString() ?? ""
    );
    const [officialRank, setOfficialRank] = useState<string>(
        path.manualOfficialRanking?.officialRank?.toString() ?? ""
    );
    const [realPosition, setRealPosition] = useState<string>(
        path.manualOfficialRanking?.realPosition?.toString() ?? ""
    );
    const [totalRanked, setTotalRanked] = useState<string>(
        path.manualOfficialRanking?.totalRanked?.toString() ?? ""
    );
    const [juryDecision, setJuryDecision] = useState<string>(
        path.manualOfficialRanking?.juryDecision ?? ""
    );
    const [nextProgram, setNextProgram] = useState<string>(
        path.manualOfficialRanking?.nextProgram ?? ""
    );

    const isLocked = isAcademicYearLocked(path.academicYear);
    const lockDate = getAcademicYearLockDate(path.academicYear);

    // Annual calculated average: simple average of available semester averages (matches EFREI Jury rule: (S1 + S2) / 2)
    const semAvgs = [s1?.average, s2?.average].filter(
        (v): v is number => v !== null && v !== undefined
    );
    const calculatedAnnualAvg =
        semAvgs.length > 0
            ? Math.round((semAvgs.reduce((a, b) => a + b, 0) / semAvgs.length) * 100) / 100
            : null;

    const totalEctsObtained = (s1?.ectsObtained ?? 0) + (s2?.ectsObtained ?? 0);
    const totalEctsTarget = (s1?.totalECTS ?? 0) + (s2?.totalECTS ?? 0);

    const openEditDialog = () => {
        setAnnualAverage(
            path.manualOfficialRanking?.annualAverage?.toString() ??
                (officialRanking?.source === "manual" && officialRanking.annualAverage !== null
                    ? officialRanking.annualAverage.toString()
                    : "")
        );
        setOfficialRank(path.manualOfficialRanking?.officialRank?.toString() ?? "");
        setRealPosition(path.manualOfficialRanking?.realPosition?.toString() ?? "");
        setTotalRanked(path.manualOfficialRanking?.totalRanked?.toString() ?? "");
        setJuryDecision(path.manualOfficialRanking?.juryDecision ?? "");
        setNextProgram(path.manualOfficialRanking?.nextProgram ?? "");
        setDialogOpen(true);
    };

    const handleSaveManualRanking = async () => {
        setSaving(true);
        try {
            const response = await fetch("/api/grades/official-rankings", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    pathId: path.id,
                    ranking: {
                        annualAverage: annualAverage !== "" ? parseFloat(annualAverage) : null,
                        officialRank: officialRank !== "" ? parseInt(officialRank, 10) : null,
                        realPosition: realPosition !== "" ? parseInt(realPosition, 10) : null,
                        totalRanked: totalRanked !== "" ? parseInt(totalRanked, 10) : null,
                        juryDecision,
                        nextProgram
                    }
                })
            });
            const data = await response.json();
            if (data.success) {
                setDialogOpen(false);
                toast.success("Classement enregistré !");
                onRankingUpdated();
            } else {
                toast.error(`Erreur : ${data.error}`);
            }
        } catch (err) {
            console.error("Error saving manual ranking:", err);
            toast.error("Erreur lors de l'enregistrement du classement");
        } finally {
            setSaving(false);
        }
    };

    const handleClearManualRanking = async () => {
        if (!confirm("Supprimer le classement saisi manuellement pour ce parcours ?")) return;
        setSaving(true);
        try {
            const response = await fetch("/api/grades/official-rankings", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    pathId: path.id,
                    ranking: null
                })
            });
            const data = await response.json();
            if (data.success) {
                setDialogOpen(false);
                toast.success("Classement manuel supprimé.");
                onRankingUpdated();
            } else {
                toast.error(`Erreur : ${data.error}`);
            }
        } catch (err) {
            console.error("Error clearing manual ranking:", err);
        } finally {
            setSaving(false);
        }
    };

    const isOfficialJury = officialRanking?.source === "official";

    return (
        <>
            <Card className="border-primary/20 bg-linear-to-r from-primary/5 via-background to-primary/5">
                <CardContent className="p-4 md:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <Trophy className="h-5 w-5 text-primary shrink-0" />
                            <span className="font-semibold text-sm md:text-base">
                                Bilan annuel — {path.cursus} {path.filiere} {path.groupe} ({path.academicYear})
                            </span>
                            {isLocked ? (
                                <Badge variant="outline" className="text-xs gap-1 text-amber-600 dark:text-amber-400 border-amber-500/40">
                                    <Lock className="h-3 w-3" />
                                    Clôturée
                                </Badge>
                            ) : (
                                <Badge variant="secondary" className="text-xs">
                                    En cours
                                    {lockDate
                                        ? ` • verrouillage auto le ${lockDate.toLocaleDateString("fr-FR")}`
                                        : ""}
                                </Badge>
                            )}
                            {officialRanking && (
                                <Badge
                                    variant={isOfficialJury ? "default" : "outline"}
                                    className="text-xs gap-1"
                                >
                                    {isOfficialJury ? (
                                        <>
                                            <CheckCircle2 className="h-3 w-3" />
                                            Jury officiel
                                        </>
                                    ) : (
                                        "Classement manuel"
                                    )}
                                </Badge>
                            )}
                        </div>

                        {!isOfficialJury && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={openEditDialog}
                                className="cursor-pointer self-start sm:self-auto"
                            >
                                <Edit3 className="h-3.5 w-3.5 mr-1.5" />
                                {officialRanking ? "Modifier mon classement" : "Ajouter mon classement"}
                            </Button>
                        )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                        <div className="p-3 rounded-lg bg-background/80 border">
                            <div className="text-xs text-muted-foreground">
                                Moyenne annuelle {officialRanking?.annualAverage !== null && officialRanking?.annualAverage !== undefined ? "(jury)" : "(calculée)"}
                            </div>
                            <div className="text-lg md:text-xl font-bold text-primary mt-0.5">
                                {officialRanking?.annualAverage !== null && officialRanking?.annualAverage !== undefined
                                    ? `${officialRanking.annualAverage.toFixed(2)}/20`
                                    : calculatedAnnualAvg !== null
                                        ? `${calculatedAnnualAvg.toFixed(2)}/20`
                                        : "-/20"}
                            </div>
                            {officialRanking?.annualAverage !== null &&
                                officialRanking?.annualAverage !== undefined &&
                                calculatedAnnualAvg !== null && (
                                    <div className="text-[11px] text-muted-foreground">
                                        Calculée : {calculatedAnnualAvg.toFixed(2)}/20
                                    </div>
                                )}
                        </div>

                        <div className="p-3 rounded-lg bg-background/80 border">
                            <div className="text-xs text-muted-foreground">ECTS cumulés</div>
                            <div className="text-lg md:text-xl font-bold mt-0.5">
                                {totalEctsTarget > 0 ? `${totalEctsObtained}/${totalEctsTarget}` : "-"}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                                {semAvgs.length === 2
                                    ? `${getDisplaySemesterShortLabel(path.filiere, 1)} + ${getDisplaySemesterShortLabel(path.filiere, 2)}`
                                    : semAvgs.length === 1
                                        ? "Provisoire (1 sem.)"
                                        : "En attente"}
                            </div>
                        </div>

                        <div className="p-3 rounded-lg bg-background/80 border">
                            <div className="text-xs text-muted-foreground">Rang officiel (jury)</div>
                            <div className="text-lg md:text-xl font-bold mt-0.5">
                                {officialRanking?.officialRank
                                    ? `#${officialRanking.officialRank}`
                                    : "-"}
                                {officialRanking?.topPercent !== null && officialRanking?.topPercent !== undefined && (
                                    <span className="ml-1.5 text-xs font-medium text-green-600 dark:text-green-400">
                                        (Top {officialRanking.topPercent}%)
                                    </span>
                                )}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                                {officialRanking?.realPosition && officialRanking?.totalRanked
                                    ? `Position réelle : ${officialRanking.realPosition}e / ${officialRanking.totalRanked}`
                                    : officialRanking?.totalRanked
                                        ? `Sur ${officialRanking.totalRanked} classés`
                                        : "Non publié"}
                            </div>
                        </div>

                        <div className="p-3 rounded-lg bg-background/80 border">
                            <div className="text-xs text-muted-foreground">Décision du jury</div>
                            <div className="text-sm md:text-base font-semibold mt-1 truncate" title={
                                officialRanking?.juryDecision
                                    ? `${officialRanking.juryDecision}${officialRanking.nextProgram ? ` → ${officialRanking.nextProgram}` : ""}`
                                    : ""
                            }>
                                {officialRanking?.juryDecision ? (
                                    <>
                                        {officialRanking.juryDecision}
                                        {officialRanking.nextProgram ? ` → ${officialRanking.nextProgram}` : ""}
                                    </>
                                ) : (
                                    <span className="text-muted-foreground font-normal">—</span>
                                )}
                            </div>
                            {officialRanking?.cohortStats?.medianAverage !== null &&
                                officialRanking?.cohortStats?.medianAverage !== undefined && (
                                    <div className="text-[11px] text-muted-foreground">
                                        Médiane promo : {officialRanking.cohortStats.medianAverage.toFixed(2)}/20
                                    </div>
                                )}
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Dialog for manual official ranking entry */}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Award className="h-5 w-5 text-primary" />
                            Classement officiel — {path.filiere} ({path.academicYear})
                        </DialogTitle>
                        <DialogDescription>
                            Renseigne ton rang et ta moyenne officielle du bulletin / jury si le classement global n&apos;a pas encore été importé par un administrateur.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label className="text-xs">Moyenne annuelle (/20)</Label>
                                <Input
                                    type="number"
                                    min="0"
                                    max="20"
                                    step="0.01"
                                    placeholder="ex: 13.98"
                                    value={annualAverage}
                                    onChange={(e) => setAnnualAverage(e.target.value)}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">Rang officiel (ex æquo)</Label>
                                <Input
                                    type="number"
                                    min="1"
                                    step="1"
                                    placeholder="ex: 49"
                                    value={officialRank}
                                    onChange={(e) => setOfficialRank(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label className="text-xs">Position réelle (optionnel)</Label>
                                <Input
                                    type="number"
                                    min="1"
                                    step="1"
                                    placeholder="ex: 59"
                                    value={realPosition}
                                    onChange={(e) => setRealPosition(e.target.value)}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">Total d&apos;élèves classés</Label>
                                <Input
                                    type="number"
                                    min="1"
                                    step="1"
                                    placeholder="ex: 389"
                                    value={totalRanked}
                                    onChange={(e) => setTotalRanked(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label className="text-xs">Décision du jury</Label>
                                <Input
                                    type="text"
                                    placeholder="ex: Passage de plein droit"
                                    value={juryDecision}
                                    onChange={(e) => setJuryDecision(e.target.value)}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">Programme suivant</Label>
                                <Input
                                    type="text"
                                    placeholder="ex: P2-PLUS"
                                    value={nextProgram}
                                    onChange={(e) => setNextProgram(e.target.value)}
                                />
                            </div>
                        </div>
                    </div>

                    <DialogFooter className="flex flex-row items-center justify-between gap-2">
                        {path.manualOfficialRanking ? (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={handleClearManualRanking}
                                disabled={saving}
                                className="text-destructive hover:text-destructive cursor-pointer"
                            >
                                <Trash2 className="h-4 w-4 mr-1" />
                                Effacer
                            </Button>
                        ) : (
                            <div />
                        )}
                        <div className="flex gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setDialogOpen(false)}
                                className="cursor-pointer"
                            >
                                Annuler
                            </Button>
                            <Button
                                type="button"
                                onClick={handleSaveManualRanking}
                                disabled={saving}
                                className="cursor-pointer"
                            >
                                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                Enregistrer
                            </Button>
                        </div>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
