"use client";

import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Clock, History, Trophy } from "lucide-react";
import { AcademicPath, StudentOfficialRankingView, UserSemester } from "@lib/grades/types";
import {
    getDisplaySemesterShortLabel,
    isAcademicYearLocked,
    isSemesterComplete
} from "@lib/grades/utils";

interface PathAnnualSummaryCardProps {
    path: AcademicPath;
    s1?: UserSemester;
    s2?: UserSemester;
    officialRanking: StudentOfficialRankingView | null;
    hasStudentNumber?: boolean;
}

export default function PathAnnualSummaryCard({
    path,
    s1,
    s2,
    officialRanking,
    hasStudentNumber = true
}: PathAnnualSummaryCardProps) {
    const isPastYear = isAcademicYearLocked(path.academicYear);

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

    const s1Short = getDisplaySemesterShortLabel(path.filiere, 1);
    const s2Short = getDisplaySemesterShortLabel(path.filiere, 2);
    const hasS1Avg = s1?.average !== null && s1?.average !== undefined;
    const hasS2Avg = s2?.average !== null && s2?.average !== undefined;
    const isS2Partial = Boolean(s2 && hasS2Avg && !isSemesterComplete(s2.ues));

    const isOfficialJury = officialRanking?.source === "official";

    return (
        <Card className="border-primary/20 bg-linear-to-r from-primary/5 via-background to-primary/5">
            <CardContent className="p-4 md:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <Trophy className="h-5 w-5 text-primary shrink-0" />
                        <span className="font-semibold text-sm md:text-base">
                            Bilan annuel — {path.cursus} {path.filiere} {path.groupe} ({path.academicYear})
                        </span>
                        {isPastYear ? (
                            <Badge variant="outline" className="text-xs gap-1 text-amber-600 dark:text-amber-400 border-amber-500/40">
                                <History className="h-3 w-3" />
                                Année passée
                            </Badge>
                        ) : (
                            <Badge variant="secondary" className="text-xs">
                                En cours
                            </Badge>
                        )}
                        {isOfficialJury ? (
                            <Badge variant="default" className="text-xs gap-1">
                                <CheckCircle2 className="h-3 w-3" />
                                Jury officiel vérifié
                            </Badge>
                        ) : (
                            <Badge variant="outline" className="text-xs gap-1 text-muted-foreground">
                                <Clock className="h-3 w-3" />
                                En attente du jury officiel
                            </Badge>
                        )}
                    </div>
                </div>

                {!isOfficialJury && !hasStudentNumber && (
                    <p className="text-xs text-muted-foreground">
                        Renseigne ton numéro étudiant dans{" "}
                        <Link href="/profile" className="underline text-primary hover:opacity-80">
                            ton profil
                        </Link>{" "}
                        pour associer automatiquement ton classement officiel dès sa publication par un administrateur.
                    </p>
                )}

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
                            calculatedAnnualAvg !== null ? (
                                <div className="text-[11px] text-muted-foreground">
                                    Calculée : {calculatedAnnualAvg.toFixed(2)}/20
                                </div>
                            ) : calculatedAnnualAvg !== null && isS2Partial ? (
                                <div className="text-[11px] text-amber-600 dark:text-amber-400">
                                    Provisoire ({s2Short} en cours)
                                </div>
                            ) : calculatedAnnualAvg !== null && hasS1Avg && !hasS2Avg ? (
                                <div className="text-[11px] text-muted-foreground">
                                    Basée sur {s1Short} uniquement
                                </div>
                            ) : null}
                    </div>

                    <div className="p-3 rounded-lg bg-background/80 border">
                        <div className="text-xs text-muted-foreground">ECTS cumulés</div>
                        <div className="text-lg md:text-xl font-bold mt-0.5">
                            {totalEctsTarget > 0 ? `${totalEctsObtained}/${totalEctsTarget}` : "-"}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                            {semAvgs.length === 2
                                ? isS2Partial
                                    ? `${s1Short} + ${s2Short} (en cours)`
                                    : `${s1Short} + ${s2Short}`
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
                                    : "Publié par un admin"}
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
    );
}
