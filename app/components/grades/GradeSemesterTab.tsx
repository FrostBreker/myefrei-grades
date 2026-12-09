import React, {useEffect, useState} from 'react';
import {TabsContent} from "@/components/ui/tabs";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {BookOpen, ClipboardPaste, Edit, Eye, FlaskConical, Lock, Share2} from "lucide-react";
import SemesterExportDialog from "@components/grades/SemesterExportDialog";
import {Module, UserSemester} from "@lib/grades/types";
import {
    getDisplaySemesterLabel,
    getDisplaySemesterNumber,
    resolveGradeEntryValue
} from "@lib/grades/utils";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog";

type Props = {
    semester: UserSemester | undefined;
    semNumber: number;
    filiere?: string;
    setEditingSemester: (semester: UserSemester, options?: { simulationMode?: boolean; openImport?: boolean }) => void;
    branches?: string[]; // Liste des branches disponibles pour ce semestre
    selectedBranch?: string; // Branche sélectionnée pour ce semestre
    onBranchChange?: (branch: string) => void; // Callback lors du changement de branche
};

function GradeSemesterTab({semester, semNumber, filiere, setEditingSemester, branches = [], selectedBranch = "", onBranchChange}: Props) {
    const [showBranchDialog, setShowBranchDialog] = useState(false);
    const [branchDialogDismissed, setBranchDialogDismissed] = useState(false);
    const [tempSelectedBranch, setTempSelectedBranch] = useState(selectedBranch || "");
    const [exportOpen, setExportOpen] = useState(false);
    const resolvedFiliere = filiere ?? semester?.filiere;
    const displaySemNumber = getDisplaySemesterNumber(resolvedFiliere, semNumber);
    const displaySemLabel = getDisplaySemesterLabel(resolvedFiliere, semNumber);

    // Ouvrir automatiquement la popup si des branches sont disponibles mais aucune n'est sélectionnée (sauf si verrouillé ou fermé)
    useEffect(() => {
        if (branches.length > 0 && !selectedBranch && semester && !semester.locked && !branchDialogDismissed) {
            // Utiliser un microtask pour éviter l'erreur ESLint de setState synchrone
            queueMicrotask(() => setShowBranchDialog(true));
        }
    }, [branches, selectedBranch, semester, branchDialogDismissed]);

    const handleConfirmBranch = () => {
        if (tempSelectedBranch && onBranchChange) {
            onBranchChange(tempSelectedBranch);
            setShowBranchDialog(false);
        }
    };

    return (
        <TabsContent value={"s" + semNumber}>
            {/* Dialog pour inviter à sélectionner la classe (fermable pour pouvoir changer d'onglet) */}
            <Dialog open={showBranchDialog} onOpenChange={(open) => {
                setShowBranchDialog(open);
                if (!open && !selectedBranch) {
                    setBranchDialogDismissed(true);
                }
            }}>
                <DialogContent showCloseButton={true}>
                    <DialogHeader>
                        <DialogTitle>Sélection de la classe</DialogTitle>
                        <DialogDescription>
                            Veuillez sélectionner votre classe pour le semestre {displaySemNumber}. Cette information permet d&apos;afficher vos classements de classe correctement.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4">
                        <Select value={tempSelectedBranch} onValueChange={setTempSelectedBranch}>
                            <SelectTrigger className="w-full cursor-pointer">
                                <SelectValue placeholder="Sélectionnez votre classe"/>
                            </SelectTrigger>
                            <SelectContent>
                                {branches.map((branch) => (
                                    <SelectItem className="cursor-pointer" key={branch} value={branch}>{branch}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                                setShowBranchDialog(false);
                                if (!selectedBranch) setBranchDialogDismissed(true);
                            }}
                            className="cursor-pointer"
                        >
                            Plus tard
                        </Button>
                        <Button
                            onClick={handleConfirmBranch}
                            disabled={!tempSelectedBranch}
                            className="cursor-pointer"
                        >
                            Confirmer
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {semester ? (
                <Card className="hover:shadow-lg transition-shadow">
                    <CardHeader>
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-lg">
                                {displaySemLabel}
                            </CardTitle>
                            {semester.average !== null ? (
                                <Badge
                                    variant={semester.average >= 10 ? "default" : "destructive"}
                                    className="text-lg px-3 py-1"
                                >
                                    {semester.average.toFixed(2)}/20
                                </Badge>
                            ) : (
                                <Badge variant="outline" className="text-lg px-3 py-1">
                                    -/20
                                </Badge>
                            )}
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            {/* Stats summary */}
                            <div className={`grid ${branches.length > 0 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}  gap-2 text-center pb-4 border-b`}>
                                <div>
                                    <div className="text-2xl font-bold">{semester.ues.length}</div>
                                    <div className="text-xs text-muted-foreground">UEs</div>
                                </div>
                                <div>
                                    <div className="text-2xl font-bold">{semester.totalECTS}</div>
                                    <div className="text-xs text-muted-foreground">ECTS Total</div>
                                </div>
                                <div>
                                    <div className="text-2xl font-bold">
                                        {semester.ectsObtained !== null ? semester.ectsObtained : "-"}
                                    </div>
                                    <div className="text-xs text-muted-foreground">ECTS Obtenus</div>
                                </div>
                                {branches.length > 0 && (
                                    <div>
                                        {
                                            onBranchChange && !semester.locked ? (
                                                <Select value={selectedBranch} onValueChange={onBranchChange}>
                                                    <SelectTrigger className="mx-auto cursor-pointer">
                                                        <SelectValue placeholder="Aucun"/>
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {branches.map((branch) => (
                                                            <SelectItem className={"cursor-pointer"} key={branch} value={branch}>{branch}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            ) : (
                                                <div className="text-2xl font-bold">
                                                    {semester.branch ? semester.branch : "-"}
                                                </div>
                                            )
                                        }
                                        <div className="text-xs text-muted-foreground">Classe</div>
                                    </div>
                                )}
                            </div>

                            {/* Grades overview */}
                            {semester.ues.length > 0 && (
                                <div className="space-y-3">
                                    {semester.ues.map((ue) => {
                                        const ueAvg = ue.average ?? null;
                                        const isHorsUE = ue.ects <= 0 && ue.coefficient <= 0;
                                        return (
                                            <div key={ue.id} className="border rounded-lg p-2 md:p-3">
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                                                    <div className="flex flex-wrap items-center gap-1 md:gap-2">
                                                        <Badge variant="outline" className="text-xs">{ue.code}</Badge>
                                                        <span className="font-medium text-xs md:text-sm">{ue.name}</span>
                                                        <Badge variant="secondary" className="text-xs">
                                                            {isHorsUE ? "Hors UE" : `${ue.ects} ECTS`}
                                                        </Badge>
                                                    </div>
                                                    {ueAvg !== null ? (
                                                        <Badge
                                                            variant={isHorsUE ? "secondary" : ueAvg >= 10 ? "default" : "destructive"}
                                                            className="self-end sm:self-auto"
                                                        >
                                                            {ueAvg.toFixed(2)}/20
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="outline" className="self-end sm:self-auto">-/20</Badge>
                                                    )}
                                                </div>
                                                <div className="pl-2 md:pl-4 space-y-1">
                                                    {ue.modules.map((mod: Module) => {
                                                        const modAvg = mod.average ?? null;
                                                        const gradesCount = mod.grades.filter(g => resolveGradeEntryValue(g) !== null).length;
                                                        const totalGrades = mod.grades.length;
                                                        return (
                                                            <div key={mod.id} className="flex flex-col sm:flex-row sm:items-center justify-between text-xs md:text-sm py-1 border-b border-dashed last:border-0 gap-1">
                                                                <div className="flex flex-wrap items-center gap-1 md:gap-2">
                                                                    <span className="text-muted-foreground">{mod.code}</span>
                                                                    <span className="truncate max-w-37.5 md:max-w-none">{mod.name}</span>
                                                                    <span className="text-xs text-muted-foreground">
                                                                                                    ({gradesCount}/{totalGrades})
                                                                                                </span>
                                                                </div>
                                                                {modAvg !== null ? (
                                                                    <span className={`font-medium ${modAvg >= 10 ? 'text-green-600' : 'text-red-600'}`}>
                                                                                                    {modAvg.toFixed(2)}
                                                                                                </span>
                                                                ) : (
                                                                    <span className="text-muted-foreground">-</span>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {semester.locked && (
                                <Badge variant="outline" className="w-full justify-center py-1 gap-1.5 text-amber-600 dark:text-amber-400 border-amber-500/40">
                                    <Lock className="h-3.5 w-3.5"/>
                                    Année {semester.academicYear} clôturée (lecture seule)
                                </Badge>
                            )}
                            <div className="flex flex-col sm:flex-row gap-2">
                                <Button
                                    onClick={() => setEditingSemester(semester)}
                                    variant={semester.locked ? "outline" : "default"}
                                    className="flex-1 cursor-pointer"
                                >
                                    {semester.locked ? (
                                        <>
                                            <Eye className="h-4 w-4 mr-2"/>
                                            Consulter mes notes
                                        </>
                                    ) : (
                                        <>
                                            <Edit className="h-4 w-4 mr-2"/>
                                            Gérer mes notes
                                        </>
                                    )}
                                </Button>
                                {!semester.locked && (
                                    <Button
                                        onClick={() => setEditingSemester(semester, { openImport: true })}
                                        variant="outline"
                                        className="sm:w-auto cursor-pointer"
                                    >
                                        <ClipboardPaste className="h-4 w-4 mr-2"/>
                                        Importer MyEFREI
                                    </Button>
                                )}
                                <Button
                                    onClick={() => setEditingSemester(semester, { simulationMode: true })}
                                    variant="outline"
                                    className="sm:w-auto cursor-pointer border-violet-500/40 text-violet-700 dark:text-violet-300 hover:bg-violet-500/10"
                                >
                                    <FlaskConical className="h-4 w-4 mr-2"/>
                                    Simuler (What-If)
                                </Button>
                                <Button
                                    onClick={() => setExportOpen(true)}
                                    variant="outline"
                                    className="sm:w-auto cursor-pointer"
                                    title="Exporter en PDF ou carte bilan PNG"
                                >
                                    <Share2 className="h-4 w-4 mr-2"/>
                                    Exporter
                                </Button>
                            </div>
                            <SemesterExportDialog
                                open={exportOpen}
                                onOpenChange={setExportOpen}
                                semester={semester}
                            />
                        </div>
                    </CardContent>
                </Card>
            ) : (
                <Card className="border-2 border-dashed">
                    <CardContent className="p-12 text-center">
                        <BookOpen className="h-16 w-16 mx-auto mb-4 text-muted-foreground"/>
                        <h3 className="text-xl font-bold mb-2">📚 {displaySemLabel} non défini</h3>
                        <p className="text-muted-foreground">
                            Le semestre {displaySemNumber} n&apos;est pas encore disponible pour ce parcours.
                            <br/>
                            Il sera automatiquement ajouté quand l&apos;administration le définira.
                        </p>
                    </CardContent>
                </Card>
            )}
        </TabsContent>
    );
}

export default GradeSemesterTab;