"use client";

import { useMemo, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    CheckCircle2,
    ClipboardPaste,
    FileSpreadsheet,
    Loader2,
    Save,
    Sparkles,
} from "lucide-react";
import { UE } from "@lib/grades/types";
import { toast } from "@components/ui/ToastProvider";
import {
    applyImportedGrades,
    buildMyEfreiImportPreview,
    MatchedGradeImport,
    MyEfreiImportPreview,
    parseMyEfreiPaste,
} from "@lib/grades/myefreiParser";

interface ImportMyEfreiDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    semesterLabel: string;
    ues: UE[];
    onApplyGrades: (updatedUes: UE[], saveImmediately: boolean) => Promise<void> | void;
}

export default function ImportMyEfreiDialog({
    open,
    onOpenChange,
    semesterLabel,
    ues,
    onApplyGrades,
}: ImportMyEfreiDialogProps) {
    const [step, setStep] = useState<"paste" | "preview">("paste");
    const [rawText, setRawText] = useState("");
    const [preview, setPreview] = useState<MyEfreiImportPreview | null>(null);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [applying, setApplying] = useState(false);

    const liveDetectedModules = useMemo(() => {
        if (!rawText.trim()) return 0;
        return parseMyEfreiPaste(rawText).length;
    }, [rawText]);

    const handleClose = (nextOpen: boolean) => {
        if (!nextOpen) {
            setStep("paste");
            setRawText("");
            setPreview(null);
            setSelectedIds(new Set());
            setApplying(false);
        }
        onOpenChange(nextOpen);
    };

    const handlePasteFromClipboard = async () => {
        try {
            const text = await navigator.clipboard.readText();
            if (text) {
                setRawText(text);
            }
        } catch {
            toast.info("Accès au presse-papiers refusé : colle directement avec Cmd/Ctrl + V dans le champ ci-dessous.");
        }
    };

    const handleAnalyze = () => {
        const result = buildMyEfreiImportPreview(rawText, ues);
        setPreview(result);

        // Pre-select new & updated grades that do not overwrite composed sub-grades
        const initialSelected = new Set<string>();
        for (const m of result.matches) {
            if ((m.changeType === "new" || m.changeType === "updated") && !m.hasSubGrades) {
                initialSelected.add(m.id);
            }
        }
        setSelectedIds(initialSelected);
        setStep("preview");
    };

    const toggleItem = (id: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    const selectChangesOnly = () => {
        if (!preview) return;
        const next = new Set<string>();
        for (const m of preview.matches) {
            if ((m.changeType === "new" || m.changeType === "updated") && !m.hasSubGrades) {
                next.add(m.id);
            }
        }
        setSelectedIds(next);
    };

    const selectAll = () => {
        if (!preview) return;
        setSelectedIds(new Set(preview.matches.map((m) => m.id)));
    };

    const clearSelection = () => {
        setSelectedIds(new Set());
    };

    const selectedMatches: MatchedGradeImport[] = useMemo(() => {
        if (!preview) return [];
        return preview.matches.filter((m) => selectedIds.has(m.id));
    }, [preview, selectedIds]);

    const stats = useMemo(() => {
        if (!preview) return { newCount: 0, updatedCount: 0, unchangedCount: 0 };
        let newCount = 0;
        let updatedCount = 0;
        let unchangedCount = 0;
        for (const m of preview.matches) {
            if (m.changeType === "new") newCount++;
            else if (m.changeType === "updated") updatedCount++;
            else unchangedCount++;
        }
        return { newCount, updatedCount, unchangedCount };
    }, [preview]);

    const handleConfirmImport = async (saveImmediately: boolean) => {
        if (selectedMatches.length === 0) return;
        setApplying(true);
        try {
            const updatedUes = applyImportedGrades(ues, selectedMatches);
            await onApplyGrades(updatedUes, saveImmediately);
            handleClose(false);
        } finally {
            setApplying(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={handleClose}>
            <DialogContent className="sm:max-w-2xl max-h-[88vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <ClipboardPaste className="h-5 w-5 text-primary" />
                        Importer depuis MyEFREI — {semesterLabel}
                    </DialogTitle>
                    <DialogDescription>
                        {step === "paste"
                            ? "Copie-colle directement ta page Notes MyEFREI : le texte inutile est filtré automatiquement."
                            : "Vérifie les notes détectées et choisis celles que tu veux importer."}
                    </DialogDescription>
                </DialogHeader>

                {step === "paste" ? (
                    <div className="space-y-4 py-2 overflow-y-auto flex-1">
                        {/* Quick 3-step instructions */}
                        <div className="rounded-lg border bg-muted/40 p-3.5 text-xs space-y-1.5">
                            <div className="font-semibold text-foreground flex items-center gap-1.5">
                                <Sparkles className="h-3.5 w-3.5 text-primary" />
                                Comment faire (10 secondes) :
                            </div>
                            <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                                <li>
                                    Ouvre ta page <strong className="text-foreground">Mes Notes</strong> sur MyEFREI (sur le bon semestre).
                                </li>
                                <li>
                                    Fais <kbd className="px-1.5 py-0.5 rounded bg-background border text-[11px] font-mono">Cmd/Ctrl + A</kbd> puis{" "}
                                    <kbd className="px-1.5 py-0.5 rounded bg-background border text-[11px] font-mono">Cmd/Ctrl + C</kbd> (pas besoin de sélectionner pile le tableau !).
                                </li>
                                <li>
                                    Colle tout ci-dessous avec <kbd className="px-1.5 py-0.5 rounded bg-background border text-[11px] font-mono">Cmd/Ctrl + V</kbd>.
                                </li>
                            </ol>
                        </div>

                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <label htmlFor="myefrei-paste-area" className="text-xs font-medium text-muted-foreground">
                                    Texte copié depuis MyEFREI
                                </label>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={handlePasteFromClipboard}
                                    className="h-7 text-xs cursor-pointer"
                                >
                                    <ClipboardPaste className="h-3.5 w-3.5 mr-1.5" />
                                    Coller le presse-papiers
                                </Button>
                            </div>
                            <textarea
                                id="myefrei-paste-area"
                                value={rawText}
                                onChange={(e) => setRawText(e.target.value)}
                                placeholder={"Colle ici ton copier-coller MyEFREI...\n\nExemple détecté :\nCode module : SM302P-2627PSA01\nCE (Contrôle écrit)\n30\n14.5"}
                                rows={10}
                                className="w-full rounded-md border bg-background px-3 py-2 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/50 resize-y min-h-44"
                            />
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>
                                    {liveDetectedModules > 0 ? (
                                        <span className="text-emerald-600 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                            {liveDetectedModules} module{liveDetectedModules > 1 ? "s" : ""} MyEFREI détecté{liveDetectedModules > 1 ? "s" : ""}
                                        </span>
                                    ) : rawText.trim().length > 0 ? (
                                        <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                                            <AlertTriangle className="h-3.5 w-3.5" />
                                            Aucun bloc « Code module : … » détecté pour l&apos;instant
                                        </span>
                                    ) : (
                                        "Aucune donnée n'est envoyée avant ta confirmation."
                                    )}
                                </span>
                                {rawText.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setRawText("")}
                                        className="text-muted-foreground hover:text-foreground underline cursor-pointer"
                                    >
                                        Effacer
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-4 py-2 overflow-y-auto flex-1">
                        {/* Summary badges */}
                        {preview && (
                            <>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                        {stats.newCount} nouvelle{stats.newCount > 1 ? "s" : ""}
                                    </Badge>
                                    <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30">
                                        {stats.updatedCount} modifiée{stats.updatedCount > 1 ? "s" : ""}
                                    </Badge>
                                    <Badge variant="secondary">
                                        {stats.unchangedCount} identique{stats.unchangedCount > 1 ? "s" : ""}
                                    </Badge>
                                    {preview.skippedEmptyCount > 0 && (
                                        <Badge variant="outline" className="text-muted-foreground">
                                            {preview.skippedEmptyCount} en attente (...)
                                        </Badge>
                                    )}
                                </div>

                                {/* Unmatched modules warning */}
                                {preview.unmatchedModules.length > 0 && (
                                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1">
                                        <div className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                            {preview.unmatchedModules.length} module
                                            {preview.unmatchedModules.length > 1 ? "s" : ""} non trouvé
                                            {preview.unmatchedModules.length > 1 ? "s" : ""} dans {semesterLabel}
                                        </div>
                                        <p className="text-amber-700/90 dark:text-amber-300/90">
                                            Codes ignorés :{" "}
                                            <span className="font-mono">
                                                {preview.unmatchedModules.map((m) => m.shortCode).join(", ")}
                                            </span>
                                            . (Vérifie que tu es sur le bon semestre si la majorité des modules sont absents.)
                                        </p>
                                    </div>
                                )}

                                {/* Unmatched evaluations warning */}
                                {preview.unmatchedEvaluations.length > 0 && (
                                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1.5">
                                        <div className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                            {preview.unmatchedEvaluations.length} évaluation
                                            {preview.unmatchedEvaluations.length > 1 ? "s" : ""} ignorée
                                            {preview.unmatchedEvaluations.length > 1 ? "s" : ""} (non correspondante
                                            {preview.unmatchedEvaluations.length > 1 ? "s" : ""})
                                        </div>
                                        <p className="text-amber-700/90 dark:text-amber-300/90">
                                            Ces notes ont été détectées dans des modules connus mais n&apos;ont pas trouvé d&apos;évaluation correspondante dans la maquette :
                                        </p>
                                        <ul className="space-y-0.5 max-h-28 overflow-y-auto text-amber-800/90 dark:text-amber-200/90 font-mono text-[11px]">
                                            {preview.unmatchedEvaluations.map((ev, idx) => (
                                                <li key={`${ev.moduleCode}-${ev.type}-${idx}`}>
                                                    • {ev.moduleCode} — {ev.type} ({ev.label}) : {ev.status ?? (ev.grade !== null ? ev.grade.toFixed(2) : "-")}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}

                                {/* Matches list */}
                                {preview.matches.length === 0 ? (
                                    <div className="rounded-lg border border-dashed p-8 text-center space-y-2">
                                        <FileSpreadsheet className="h-10 w-10 mx-auto text-muted-foreground opacity-50" />
                                        <p className="font-medium text-sm">
                                            Aucune note renseignée correspondante n&apos;a été trouvée
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            {preview.parsedModulesCount === 0
                                                ? "Le texte collé ne contient aucun bloc « Code module : ... »."
                                                : preview.skippedEmptyCount > 0
                                                ? `Les ${preview.skippedEmptyCount} évaluations détectées sont encore en attente (« ... »).`
                                                : "Vérifie que le copier-coller correspond bien à ce semestre."}
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                            <span className="text-muted-foreground">
                                                <strong className="text-foreground">{selectedIds.size}</strong> /{" "}
                                                {preview.matches.length} sélectionnée{selectedIds.size > 1 ? "s" : ""}
                                            </span>
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={selectChangesOnly}
                                                    className="text-primary hover:underline cursor-pointer"
                                                >
                                                    Nouvelles &amp; modifiées
                                                </button>
                                                <span className="text-muted-foreground">•</span>
                                                <button
                                                    type="button"
                                                    onClick={selectAll}
                                                    className="text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
                                                >
                                                    Tout
                                                </button>
                                                <span className="text-muted-foreground">•</span>
                                                <button
                                                    type="button"
                                                    onClick={clearSelection}
                                                    className="text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
                                                >
                                                    Aucun
                                                </button>
                                            </div>
                                        </div>

                                        <div className="rounded-lg border divide-y max-h-72 overflow-y-auto">
                                            {preview.matches.map((item) => {
                                                const isChecked = selectedIds.has(item.id);
                                                return (
                                                    <label
                                                        key={item.id}
                                                        className={`flex items-center justify-between gap-3 p-3 cursor-pointer transition-colors hover:bg-muted/40 ${
                                                            item.changeType === "unchanged" ? "opacity-70" : ""
                                                        }`}
                                                    >
                                                        <div className="flex items-start gap-2.5 min-w-0">
                                                            <Checkbox
                                                                checked={isChecked}
                                                                onCheckedChange={() => toggleItem(item.id)}
                                                                className="mt-0.5 cursor-pointer"
                                                            />
                                                            <div className="min-w-0">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono">
                                                                        {item.moduleCode}
                                                                    </Badge>
                                                                    <span className="text-xs font-medium truncate">
                                                                        {item.moduleName}
                                                                    </span>
                                                                </div>
                                                                <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs text-muted-foreground">
                                                                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                                                        {item.gradeType}
                                                                    </Badge>
                                                                    <span>{item.gradeName}</span>
                                                                    {item.hasSubGrades && (
                                                                        <Badge
                                                                            variant="outline"
                                                                            className="text-[10px] px-1.5 py-0 border-amber-500/40 text-amber-700 dark:text-amber-300"
                                                                        >
                                                                            Remplacera les sous-notes
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-1.5 shrink-0 text-xs font-mono">
                                                            <span className="text-muted-foreground">
                                                                {item.currentStatus
                                                                    ? item.currentStatus
                                                                    : item.currentGrade !== null
                                                                    ? item.currentGrade.toFixed(2)
                                                                    : "-"}
                                                            </span>
                                                            <ArrowRight className="h-3 w-3 text-muted-foreground" />
                                                            <Badge
                                                                variant="outline"
                                                                className={
                                                                    item.changeType === "new"
                                                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-semibold"
                                                                        : item.changeType === "updated"
                                                                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 font-semibold"
                                                                        : "text-muted-foreground"
                                                                }
                                                            >
                                                                {item.importedStatus
                                                                    ? item.importedStatus
                                                                    : item.importedGrade !== null
                                                                    ? `${item.importedGrade.toFixed(2)}/${item.maxGrade}`
                                                                    : "-"}
                                                            </Badge>
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                )}

                <DialogFooter className="gap-2 sm:gap-2 pt-2 border-t">
                    {step === "paste" ? (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => handleClose(false)}
                                className="cursor-pointer"
                            >
                                Annuler
                            </Button>
                            <Button
                                type="button"
                                onClick={handleAnalyze}
                                disabled={liveDetectedModules === 0}
                                className="cursor-pointer"
                            >
                                Prévisualiser l&apos;import
                                <ArrowRight className="h-4 w-4 ml-1.5" />
                            </Button>
                        </>
                    ) : (
                        <>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setStep("paste")}
                                disabled={applying}
                                className="cursor-pointer sm:mr-auto"
                            >
                                <ArrowLeft className="h-4 w-4 mr-1.5" />
                                Modifier le texte
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => handleConfirmImport(false)}
                                disabled={applying || selectedMatches.length === 0}
                                className="cursor-pointer"
                            >
                                Appliquer sans enregistrer
                            </Button>
                            <Button
                                type="button"
                                onClick={() => handleConfirmImport(true)}
                                disabled={applying || selectedMatches.length === 0}
                                className="cursor-pointer"
                            >
                                {applying ? (
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                ) : (
                                    <Save className="h-4 w-4 mr-2" />
                                )}
                                Importer et enregistrer ({selectedMatches.length})
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
