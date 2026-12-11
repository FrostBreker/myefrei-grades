"use client";

import { useMemo, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Download, FileText, Image as ImageIcon, Printer, Share2 } from "lucide-react";
import { UE, UserSemester } from "@lib/grades/types";
import {
    calculateECTSObtained,
    calculateModuleAverage,
    calculateSemesterAverage,
    calculateUEAverage,
    getDisplaySemesterLabel,
    getDisplaySemesterShortLabel,
    isGradeEntryExcused,
    isGradeEntryFilled,
    resolveGradeEntryValue,
} from "@lib/grades/utils";
import { toast } from "@components/ui/ToastProvider";

interface SemesterExportDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    semester: UserSemester;
    uesOverride?: UE[];
    isSimulation?: boolean;
}

function getMentionLabel(average: number | null): string {
    if (average === null) return "En cours";
    if (average >= 16) return "Mention Très Bien";
    if (average >= 14) return "Mention Bien";
    if (average >= 12) return "Mention Assez Bien";
    if (average >= 10) return "Semestre validé";
    return "À rattraper";
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

export default function SemesterExportDialog({
    open,
    onOpenChange,
    semester,
    uesOverride,
    isSimulation = false,
}: SemesterExportDialogProps) {
    const [showExactAverage, setShowExactAverage] = useState(true);
    const [showUeDetails, setShowUeDetails] = useState(true);
    const [cardTheme, setCardTheme] = useState<"dark" | "light">("dark");

    const ues = uesOverride ?? semester.ues;
    const semLabel = getDisplaySemesterLabel(semester.filiere, semester.semester);
    const semShort = getDisplaySemesterShortLabel(semester.filiere, semester.semester);

    const summary = useMemo(() => {
        const { average } = calculateSemesterAverage(ues);
        const countedUes = ues.filter((u) => !(u.ects <= 0 && u.coefficient <= 0));
        const totalECTS = countedUes.reduce((s, u) => s + Math.max(0, u.ects), 0);
        const ueRows = countedUes.map((u) => {
            const totalGrades = u.modules.reduce((acc, m) => acc + m.grades.length, 0);
            const filledGrades = u.modules.reduce(
                (acc, m) => acc + m.grades.filter((g) => isGradeEntryFilled(g)).length,
                0
            );
            return {
                code: u.code,
                name: u.name,
                ects: u.ects,
                avg: calculateUEAverage(u),
                isComplete: totalGrades > 0 && filledGrades === totalGrades,
            };
        });
        const ectsObtained = calculateECTSObtained(ues);
        const validatedCount = ueRows.filter((u) => u.avg !== null && u.avg >= 10).length;
        return {
            average,
            totalECTS,
            ectsObtained,
            validatedCount,
            totalUes: ueRows.length,
            ueRows,
            mention: getMentionLabel(average),
        };
    }, [ues]);

    const handlePrintPdf = () => {
        const printWindow = window.open("", "_blank", "width=900,height=1000");
        if (!printWindow) {
            toast.error("Autorise les popups pour ouvrir l'aperçu d'impression PDF.");
            return;
        }

        const today = new Date().toLocaleDateString("fr-FR", {
            day: "2-digit",
            month: "long",
            year: "numeric",
        });

        const ueSectionsHtml = ues
            .map((ue) => {
                const ueAvg = calculateUEAverage(ue);
                const isHorsUE = ue.ects <= 0 && ue.coefficient <= 0;
                const modulesHtml = ue.modules
                    .map((mod) => {
                        const modAvg = calculateModuleAverage(mod);
                        const gradesText = mod.grades
                            .map((g) => {
                                if (isGradeEntryExcused(g)) {
                                    return `${escapeHtml(g.type)}: ABSEXC (non compté)`;
                                }
                                if (g.status === "ABS") {
                                    return `${escapeHtml(g.type)}: ABS (0/${g.maxGrade}, coef ${g.coefficient})`;
                                }
                                const val = resolveGradeEntryValue(g);
                                return `${escapeHtml(g.type)}: ${val !== null ? `${val.toFixed(2)}/${g.maxGrade}` : "–"} (coef ${g.coefficient})`;
                            })
                            .join(" • ");

                        return `
                            <tr>
                                <td class="code">${escapeHtml(mod.code)}</td>
                                <td>
                                    <div class="mod-name">${escapeHtml(mod.name)}</div>
                                    <div class="grades-sub">${gradesText || "Aucune évaluation"}</div>
                                </td>
                                <td class="num">${mod.coefficient}</td>
                                <td class="num bold ${modAvg !== null ? (modAvg >= 10 ? "pass" : "fail") : ""}">
                                    ${modAvg !== null ? `${modAvg.toFixed(2)}/20` : "–"}
                                </td>
                            </tr>
                        `;
                    })
                    .join("");

                return `
                    <div class="ue-block">
                        <div class="ue-header">
                            <div>
                                <span class="ue-code">${escapeHtml(ue.code)}</span>
                                <span class="ue-name">${escapeHtml(ue.name)}</span>
                                <span class="ue-meta">${isHorsUE ? "Hors UE" : `${ue.ects} ECTS • Coef ${ue.coefficient}`}</span>
                            </div>
                            <div class="ue-avg ${ueAvg !== null && !isHorsUE ? (ueAvg >= 10 ? "pass" : "fail") : ""}">
                                ${ueAvg !== null ? `${ueAvg.toFixed(2)}/20` : "–/20"}
                            </div>
                        </div>
                        <table>
                            <thead>
                                <tr>
                                    <th style="width:95px">Code</th>
                                    <th>Module &amp; Évaluations</th>
                                    <th class="num" style="width:55px">Coef</th>
                                    <th class="num" style="width:90px">Moyenne</th>
                                </tr>
                            </thead>
                            <tbody>${modulesHtml}</tbody>
                        </table>
                    </div>
                `;
            })
            .join("");

        const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Relevé ${escapeHtml(semLabel)} - ${escapeHtml(semester.filiere)} ${escapeHtml(semester.academicYear)}</title>
<style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; margin: 28px; font-size: 12px; line-height: 1.45; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #4f46e5; padding-bottom: 14px; margin-bottom: 18px; }
    .brand { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #4f46e5; font-weight: 700; }
    h1 { margin: 4px 0; font-size: 22px; }
    .subtitle { color: #4b5563; font-size: 12px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px; }
    .kpi { border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px 14px; background: #f9fafb; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #6b7280; letter-spacing: 0.04em; }
    .kpi-val { font-size: 20px; font-weight: 700; margin-top: 2px; color: #111827; }
    .ue-block { margin-bottom: 16px; page-break-inside: avoid; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; }
    .ue-header { display: flex; justify-content: space-between; align-items: center; background: #f3f4f6; padding: 8px 12px; border-bottom: 1px solid #e5e7eb; }
    .ue-code { font-family: monospace; font-weight: 700; background: #fff; border: 1px solid #d1d5db; border-radius: 4px; padding: 1px 6px; margin-right: 6px; font-size: 11px; }
    .ue-name { font-weight: 600; font-size: 13px; }
    .ue-meta { color: #6b7280; font-size: 11px; margin-left: 8px; }
    .ue-avg { font-weight: 700; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 6px 10px; border-bottom: 1px solid #f3f4f6; text-align: left; vertical-align: top; }
    th { font-size: 10px; text-transform: uppercase; color: #6b7280; background: #fafafa; }
    .code { font-family: monospace; color: #4b5563; font-size: 11px; }
    .mod-name { font-weight: 600; }
    .grades-sub { font-size: 10.5px; color: #6b7280; margin-top: 2px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .bold { font-weight: 700; }
    .pass { color: #059669; }
    .fail { color: #dc2626; }
    .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #e5e7eb; font-size: 10px; color: #9ca3af; display: flex; justify-content: space-between; }
    .sim-banner { background: #f5f3ff; border: 1px solid #c4b5fd; color: #6d28d9; border-radius: 8px; padding: 8px 12px; margin-bottom: 16px; font-weight: 700; font-size: 11px; letter-spacing: 0.04em; text-transform: uppercase; }
    @media print { body { margin: 12mm; } }
</style>
</head>
<body>
    ${isSimulation ? `<div class="sim-banner">SIMULATION (WHAT-IF) — Notes projetées non enregistrées</div>` : ""}
    <div class="header">
        <div>
            <div class="brand">MyEFREI Grades — ${isSimulation ? "Relevé de simulation" : "Relevé récapitulatif"}</div>
            <h1>${escapeHtml(semLabel)}</h1>
            <div class="subtitle">${escapeHtml(semester.cursus)} • ${escapeHtml(semester.filiere)} • ${escapeHtml(semester.groupe)}${semester.branch ? ` (${escapeHtml(semester.branch)})` : ""} • ${escapeHtml(semester.academicYear)}</div>
        </div>
        <div style="text-align:right;color:#6b7280;font-size:11px;">
            Édité le ${escapeHtml(today)}
        </div>
    </div>

    <div class="kpi-grid">
        <div class="kpi">
            <div class="kpi-label">Moyenne générale</div>
            <div class="kpi-val">${summary.average !== null ? `${summary.average.toFixed(2)} / 20` : "– / 20"}</div>
        </div>
        <div class="kpi">
            <div class="kpi-label">ECTS validés</div>
            <div class="kpi-val">${summary.ectsObtained} / ${summary.totalECTS}</div>
        </div>
        <div class="kpi">
            <div class="kpi-label">Statut</div>
            <div class="kpi-val" style="font-size:16px;padding-top:3px;">${escapeHtml(summary.mention)}</div>
        </div>
    </div>

    ${ueSectionsHtml}

    <div class="footer">
        <span>Document généré automatiquement depuis MyEFREI Grades (non officiel).</span>
        <span>${escapeHtml(semShort)} • ${escapeHtml(semester.academicYear)}</span>
    </div>
    <script>window.onload = () => { window.focus(); window.print(); };</script>
</body>
</html>`;

        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
        toast.info("Fenêtre d'impression PDF ouverte.");
    };

    const handleDownloadCardPng = () => {
        const width = 1080;
        const ueSlice = showUeDetails ? summary.ueRows.slice(0, 6) : [];
        const hiddenUesCount = showUeDetails ? Math.max(0, summary.ueRows.length - ueSlice.length) : 0;
        const extraHeight = hiddenUesCount > 0 ? 44 : 0;
        const height = showUeDetails && ueSlice.length > 0 ? 780 + ueSlice.length * 76 + extraHeight : 740;

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            toast.error("Impossible de générer l'image sur ce navigateur.");
            return;
        }

        const isDark = cardTheme === "dark";

        // Background gradient
        const grad = ctx.createLinearGradient(0, 0, width, height);
        if (isDark) {
            grad.addColorStop(0, "#0f172a");
            grad.addColorStop(0.55, "#1e1b4b");
            grad.addColorStop(1, "#312e81");
        } else {
            grad.addColorStop(0, "#f8fafc");
            grad.addColorStop(0.6, "#eef2ff");
            grad.addColorStop(1, "#e0e7ff");
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        // Decorative subtle glow circle
        ctx.save();
        ctx.globalAlpha = isDark ? 0.14 : 0.25;
        ctx.fillStyle = "#6366f1";
        ctx.beginPath();
        ctx.arc(width - 120, 120, 220, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const textPrimary = isDark ? "#ffffff" : "#0f172a";
        const textMuted = isDark ? "#cbd5e1" : "#475569";
        const cardBg = isDark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.85)";
        const cardBorder = isDark ? "rgba(255,255,255,0.14)" : "rgba(99,102,241,0.2)";

        // Header badge
        ctx.fillStyle = "#6366f1";
        drawRoundedRect(ctx, 72, 68, 250, 44, 22);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 20px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillText("MYEFREI GRADES", 104, 97);

        if (isSimulation) {
            ctx.fillStyle = "#7c3aed";
            drawRoundedRect(ctx, 340, 68, 190, 44, 22);
            ctx.fill();
            ctx.fillStyle = "#ffffff";
            ctx.font = "bold 20px -apple-system, BlinkMacSystemFont, sans-serif";
            ctx.fillText("SIMULATION", 374, 97);
        }

        // Title & Path
        ctx.fillStyle = textPrimary;
        ctx.font = "bold 56px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillText(`Bilan ${semLabel}`, 72, 196);

        ctx.fillStyle = textMuted;
        ctx.font = "500 26px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillText(
            `${semester.cursus} • ${semester.filiere} ${semester.groupe} • ${semester.academicYear}`,
            72,
            242
        );

        // Main KPI card
        drawRoundedRect(ctx, 72, 290, width - 144, 240, 28);
        ctx.fillStyle = cardBg;
        ctx.fill();
        ctx.strokeStyle = cardBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Left: Average or Mention
        ctx.fillStyle = textMuted;
        ctx.font = "600 22px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillText(showExactAverage ? "MOYENNE GÉNÉRALE" : "RÉSULTAT", 120, 354);

        ctx.fillStyle = isDark ? "#a5b4fc" : "#4f46e5";
        ctx.font = showExactAverage
            ? "bold 88px -apple-system, BlinkMacSystemFont, sans-serif"
            : "bold 54px -apple-system, BlinkMacSystemFont, sans-serif";
        const mainText = showExactAverage
            ? summary.average !== null
                ? `${summary.average.toFixed(2)}/20`
                : "–/20"
            : summary.mention;
        ctx.fillText(mainText, 120, 452);

        if (showExactAverage) {
            ctx.fillStyle = textMuted;
            ctx.font = "500 24px -apple-system, BlinkMacSystemFont, sans-serif";
            ctx.fillText(summary.mention, 120, 498);
        }

        // Right: ECTS & UEs
        ctx.fillStyle = textMuted;
        ctx.font = "600 22px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillText("ECTS VALIDÉS", 670, 354);
        ctx.fillStyle = textPrimary;
        ctx.font = "bold 54px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillText(`${summary.ectsObtained} / ${summary.totalECTS}`, 670, 424);

        ctx.fillStyle = textMuted;
        ctx.font = "500 24px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillText(`${summary.validatedCount}/${summary.totalUes} UEs validées`, 670, 474);

        // UE Bars section
        let cursorY = 586;
        if (showUeDetails && ueSlice.length > 0) {
            ctx.fillStyle = textMuted;
            ctx.font = "600 22px -apple-system, BlinkMacSystemFont, sans-serif";
            ctx.fillText("DÉTAIL PAR UE", 72, cursorY);
            cursorY += 34;

            for (const ue of ueSlice) {
                const label = `${ue.code} — ${ue.name}`;
                const clipped = label.length > 42 ? `${label.slice(0, 41)}…` : label;

                ctx.fillStyle = textPrimary;
                ctx.font = "600 23px -apple-system, BlinkMacSystemFont, sans-serif";
                ctx.fillText(clipped, 72, cursorY + 22);

                const valText = showExactAverage
                    ? ue.avg !== null
                        ? `${ue.avg.toFixed(2)}/20`
                        : "–"
                    : ue.avg !== null && ue.avg >= 10
                    ? "Validée ✓"
                    : ue.avg !== null && ue.isComplete
                    ? "Non validée"
                    : "En cours";
                ctx.textAlign = "right";
                ctx.fillStyle =
                    ue.avg !== null && ue.avg >= 10
                        ? isDark
                            ? "#34d399"
                            : "#059669"
                        : ue.avg !== null && ue.isComplete
                        ? isDark
                            ? "#f87171"
                            : "#dc2626"
                        : textMuted;
                ctx.fillText(valText, width - 72, cursorY + 22);
                ctx.textAlign = "left";

                // Progress track
                const barY = cursorY + 36;
                const barW = width - 144;
                drawRoundedRect(ctx, 72, barY, barW, 14, 7);
                ctx.fillStyle = isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.1)";
                ctx.fill();

                if (ue.avg !== null) {
                    const fillW = Math.max(14, Math.min(barW, (ue.avg / 20) * barW));
                    drawRoundedRect(ctx, 72, barY, fillW, 14, 7);
                    ctx.fillStyle = ue.avg >= 10 ? "#6366f1" : "#f59e0b";
                    ctx.fill();
                }

                cursorY += 76;
            }

            if (hiddenUesCount > 0) {
                ctx.fillStyle = textMuted;
                ctx.font = "500 20px -apple-system, BlinkMacSystemFont, sans-serif";
                ctx.fillText(
                    `+${hiddenUesCount} autre${hiddenUesCount > 1 ? "s" : ""} UE${hiddenUesCount > 1 ? "s" : ""}`,
                    72,
                    cursorY + 18
                );
            }
        }

        // Footer
        ctx.fillStyle = textMuted;
        ctx.font = "500 20px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillText("myefrei-grades • Bilan généré automatiquement", 72, height - 48);

        const link = document.createElement("a");
        link.download = `bilan-${semShort.toLowerCase()}-${semester.filiere.toLowerCase()}-${semester.academicYear}.png`;
        link.href = canvas.toDataURL("image/png");
        link.click();
        toast.success("Carte bilan téléchargée en PNG !");
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Share2 className="h-5 w-5 text-primary" />
                        Exporter &amp; Bilan — {semLabel}
                    </DialogTitle>
                    <DialogDescription>
                        Télécharge un relevé PDF complet ou une carte visuelle prête à partager.
                    </DialogDescription>
                </DialogHeader>

                <Tabs defaultValue="card" className="space-y-4">
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="card" className="cursor-pointer gap-1.5 text-xs sm:text-sm">
                            <ImageIcon className="h-3.5 w-3.5" />
                            Carte Bilan (PNG)
                        </TabsTrigger>
                        <TabsTrigger value="pdf" className="cursor-pointer gap-1.5 text-xs sm:text-sm">
                            <FileText className="h-3.5 w-3.5" />
                            Relevé complet (PDF)
                        </TabsTrigger>
                    </TabsList>

                    {/* Tab 1: Shareable Card */}
                    <TabsContent value="card" className="space-y-4 mt-0">
                        {/* Live Preview */}
                        <div
                            className={`rounded-xl p-5 space-y-4 border transition-colors ${
                                cardTheme === "dark"
                                    ? "bg-linear-to-br from-slate-900 via-indigo-950 to-indigo-900 text-white border-indigo-500/30"
                                    : "bg-linear-to-br from-slate-50 via-indigo-50 to-indigo-100 text-slate-900 border-indigo-200"
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                    <Badge className="bg-indigo-600 text-white border-0 text-[10px] tracking-wider">
                                        MYEFREI GRADES
                                    </Badge>
                                    {isSimulation && (
                                        <Badge className="bg-violet-600 text-white border-0 text-[10px] tracking-wider">
                                            SIMULATION
                                        </Badge>
                                    )}
                                </div>
                                <span className="text-[11px] opacity-75">
                                    {semester.filiere} {semester.groupe} • {semester.academicYear}
                                </span>
                            </div>

                            <div>
                                <div className="text-lg font-bold">Bilan {semLabel}</div>
                                <div className="mt-2 flex items-end justify-between gap-4 rounded-lg bg-white/10 border border-white/15 p-3.5">
                                    <div>
                                        <div className="text-[10px] uppercase tracking-wider opacity-75">
                                            {showExactAverage ? "Moyenne générale" : "Résultat"}
                                        </div>
                                        <div
                                            className={`font-bold leading-tight mt-0.5 ${
                                                showExactAverage ? "text-3xl" : "text-xl"
                                            } ${cardTheme === "dark" ? "text-indigo-200" : "text-indigo-600"}`}
                                        >
                                            {showExactAverage
                                                ? summary.average !== null
                                                    ? `${summary.average.toFixed(2)}/20`
                                                    : "–/20"
                                                : summary.mention}
                                        </div>
                                        {showExactAverage && (
                                            <div className="text-xs opacity-75 mt-0.5">{summary.mention}</div>
                                        )}
                                    </div>
                                    <div className="text-right">
                                        <div className="text-[10px] uppercase tracking-wider opacity-75">ECTS</div>
                                        <div className="text-xl font-bold">
                                            {summary.ectsObtained}/{summary.totalECTS}
                                        </div>
                                        <div className="text-[11px] opacity-75">
                                            {summary.validatedCount}/{summary.totalUes} UEs validées
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {showUeDetails && summary.ueRows.length > 0 && (
                                <div className="space-y-2">
                                    {summary.ueRows.slice(0, 6).map((ue) => (
                                        <div key={ue.code} className="space-y-1 text-xs">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="truncate font-medium">
                                                    {ue.code} — {ue.name}
                                                </span>
                                                <span className="shrink-0 font-semibold tabular-nums">
                                                    {showExactAverage
                                                        ? ue.avg !== null
                                                            ? `${ue.avg.toFixed(2)}/20`
                                                            : "–"
                                                        : ue.avg !== null && ue.avg >= 10
                                                        ? "Validée ✓"
                                                        : ue.avg !== null && ue.isComplete
                                                        ? "Non validée"
                                                        : "En cours"}
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full rounded-full bg-current/15 overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-indigo-500"
                                                    style={{
                                                        width: `${
                                                            ue.avg !== null ? Math.min(100, (ue.avg / 20) * 100) : 0
                                                        }%`,
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                    {summary.ueRows.length > 6 && (
                                        <p className="text-[11px] opacity-75 pt-0.5">
                                            +{summary.ueRows.length - 6} autre{summary.ueRows.length - 6 > 1 ? "s" : ""} UE{summary.ueRows.length - 6 > 1 ? "s" : ""}
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Privacy & Theme controls */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border p-3.5 bg-muted/30">
                            <div className="flex items-center justify-between gap-2">
                                <Label htmlFor="export-show-avg" className="text-xs cursor-pointer">
                                    Afficher ma moyenne exacte
                                </Label>
                                <Switch
                                    id="export-show-avg"
                                    checked={showExactAverage}
                                    onCheckedChange={setShowExactAverage}
                                />
                            </div>
                            <div className="flex items-center justify-between gap-2">
                                <Label htmlFor="export-show-ues" className="text-xs cursor-pointer">
                                    Afficher le détail des UEs
                                </Label>
                                <Switch
                                    id="export-show-ues"
                                    checked={showUeDetails}
                                    onCheckedChange={setShowUeDetails}
                                />
                            </div>
                            <div className="sm:col-span-2 flex items-center justify-between gap-2 pt-2 border-t">
                                <span className="text-xs text-muted-foreground">Style de la carte</span>
                                <div className="flex items-center gap-1.5">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant={cardTheme === "dark" ? "default" : "outline"}
                                        onClick={() => setCardTheme("dark")}
                                        className="h-7 text-xs cursor-pointer"
                                    >
                                        Nuit Indigo
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant={cardTheme === "light" ? "default" : "outline"}
                                        onClick={() => setCardTheme("light")}
                                        className="h-7 text-xs cursor-pointer"
                                    >
                                        Clair
                                    </Button>
                                </div>
                            </div>
                        </div>

                        <Button
                            type="button"
                            onClick={handleDownloadCardPng}
                            className="w-full cursor-pointer"
                        >
                            <Download className="h-4 w-4 mr-2" />
                            Télécharger la carte bilan (.png)
                        </Button>
                    </TabsContent>

                    {/* Tab 2: PDF Transcript */}
                    <TabsContent value="pdf" className="space-y-4 mt-0">
                        <div className="rounded-lg border p-4 bg-muted/30 space-y-3">
                            <div className="flex items-center justify-between">
                                <div>
                                    <div className="font-semibold text-sm">
                                        Relevé détaillé — {semLabel}
                                    </div>
                                    <div className="text-xs text-muted-foreground">
                                        {semester.cursus} • {semester.filiere} {semester.groupe} • {semester.academicYear}
                                    </div>
                                </div>
                                <Badge variant="secondary">
                                    {summary.average !== null ? `${summary.average.toFixed(2)}/20` : "–/20"}
                                </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                Génère un relevé propre et prêt à imprimer contenant l&apos;ensemble de tes{" "}
                                <strong className="text-foreground">{ues.length} UEs</strong>, modules, coefficients et notes.
                                Choisis <em>« Enregistrer au format PDF »</em> dans la boîte de dialogue d&apos;impression.
                            </p>
                        </div>

                        <Button
                            type="button"
                            onClick={handlePrintPdf}
                            className="w-full cursor-pointer"
                        >
                            <Printer className="h-4 w-4 mr-2" />
                            Ouvrir l&apos;aperçu &amp; Enregistrer en PDF
                        </Button>
                    </TabsContent>
                </Tabs>
            </DialogContent>
        </Dialog>
    );
}
