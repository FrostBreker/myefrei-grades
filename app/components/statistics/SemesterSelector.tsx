"use client";

import {useQueryState} from "nuqs";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {UserSemestersFormated} from "@components/pages/StatisticsPage";

type StatisticsSemesterSelectorProps = {
    semesters: UserSemestersFormated[];
    selectedSemester: UserSemestersFormated | null;
}

// SemesterSelectorFallbackSkeleton component to show while loading semesters
export function StatisticsSemesterSelectorFallbackSkeleton() {
    return (
        <div className="flex items-center gap-2 animate-pulse">
            <div className="h-4 w-20 bg-muted rounded"/>
            <div className="h-8 w-40 bg-muted rounded"/>
        </div>
    );
}

// Component to select semester for statistics page
export function StatisticsSemesterSelector({semesters, selectedSemester}: StatisticsSemesterSelectorProps) {
    const [semesterId, setSemesterId] = useQueryState("semesterId", {
        defaultValue: "",
        shallow: false,
    });

    const currentValue = semesterId || selectedSemester?._id || "";

    return (
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
            <span className="text-sm text-muted-foreground">Semestre :</span>
            <Select
                value={currentValue}
                onValueChange={(id) => {
                    if (id && id !== currentValue) {
                        setSemesterId(id).then();
                    }
                }}
            >
                <SelectTrigger className="w-full sm:w-70 cursor-pointer">
                    <SelectValue placeholder="Sélectionner un semestre"/>
                </SelectTrigger>
                <SelectContent>
                    {semesters.map(sem => (
                        <SelectItem key={sem._id} value={sem._id} className={"cursor-pointer"}>
                            {sem.name}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    )
}