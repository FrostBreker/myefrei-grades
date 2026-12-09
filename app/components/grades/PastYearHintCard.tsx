"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowRight, History, X } from "lucide-react";

interface PastYearHintCardProps {
    entryYear: number;
    currentAcademicYear: string;
}

const STORAGE_KEY = "myefrei_dismissed_past_year_hint";

export function PastYearHintCard({ entryYear, currentAcademicYear }: PastYearHintCardProps) {
    const [dismissed, setDismissed] = useState(false);

    useEffect(() => {
        try {
            if (window.localStorage.getItem(STORAGE_KEY) === "1") {
                setDismissed(true);
            }
        } catch {
            // ignore storage errors
        }
    }, []);

    const handleDismiss = () => {
        setDismissed(true);
        try {
            window.localStorage.setItem(STORAGE_KEY, "1");
        } catch {
            // ignore storage errors
        }
    };

    if (dismissed) return null;

    return (
        <Card className="border-indigo-500/30 bg-indigo-500/5">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5">
                        <History className="h-4 w-4" />
                    </div>
                    <div className="space-y-1 min-w-0">
                        <p className="font-semibold text-sm md:text-base">
                            Déjà à l&apos;EFREI depuis {entryYear} ? Complète ton historique !
                        </p>
                        <p className="text-xs md:text-sm text-muted-foreground">
                            Ajoute tes années précédentes (avant {currentAcademicYear}) dans{" "}
                            <strong className="text-foreground">Mes Notes</strong> pour suivre ta progression
                            globale et retrouver automatiquement tes classements officiels de jury.
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <Button size="sm" variant="outline" asChild className="cursor-pointer">
                        <Link href="/grades">
                            Ajouter une année
                            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                        </Link>
                    </Button>
                    <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={handleDismiss}
                        aria-label="Masquer cette suggestion"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}
