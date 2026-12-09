import React from "react";
import {TemplateOption} from "@components/client_types/templates";

interface TemplateSummaryDTO {
    cursus: string;
    filiere: string;
    groupe: string;
    academicYear: string;
    branches?: string[];
    semesters?: { semester: number }[];
}

const CLIENT_CACHE_TTL_MS = 120_000;
let cachedOptions: { data: TemplateOption[]; expiresAt: number } | null = null;
let inFlightPromise: Promise<TemplateOption[]> | null = null;

export function clearAvailableTemplatesCache(): void {
    cachedOptions = null;
}

async function fetchTemplateOptions(): Promise<TemplateOption[]> {
    const now = Date.now();
    if (cachedOptions && cachedOptions.expiresAt > now) {
        return cachedOptions.data;
    }

    if (inFlightPromise) {
        return inFlightPromise;
    }

    inFlightPromise = (async () => {
        try {
            const response = await fetch("/api/admin/year-templates?summary=true");
            const data = await response.json();

            if (data.success && Array.isArray(data.templates)) {
                const options: TemplateOption[] = data.templates.map((template: TemplateSummaryDTO) => ({
                    cursus: template.cursus,
                    filiere: template.filiere,
                    groupe: template.groupe,
                    academicYear: template.academicYear,
                    hasS1: (template.semesters || []).some((s) => s.semester === 1),
                    hasS2: (template.semesters || []).some((s) => s.semester === 2),
                    branches: template.branches || []
                }));

                cachedOptions = {
                    data: options,
                    expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
                };
                return options;
            }
            return [];
        } finally {
            inFlightPromise = null;
        }
    })();

    return inFlightPromise;
}

export const loadAvailableTemplates = async (
    disabled: boolean | undefined,
    setLoadingTemplates: React.Dispatch<React.SetStateAction<boolean>>,
    setTemplateOptions: React.Dispatch<React.SetStateAction<TemplateOption[]>>
) => {
    if (disabled) return;

    // Serve immediately from cache without flashing a spinner if fresh
    if (cachedOptions && cachedOptions.expiresAt > Date.now()) {
        setTemplateOptions(cachedOptions.data);
        setLoadingTemplates(false);
        return;
    }

    setLoadingTemplates(true);
    try {
        const options = await fetchTemplateOptions();
        setTemplateOptions(options);
    } catch (error) {
        console.error("Error loading templates:", error);
    } finally {
        setLoadingTemplates(false);
    }
};
