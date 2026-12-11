import type { GradeEntry, GradeStatus, GradeType, Module, UE } from "./types";
import { isGradeEntryFilled, normalizeUEsWithSubGrades, parseGradeStatus, resolveGradeEntryValue } from "./utils";

export interface ParsedMyEfreiEvaluation {
    type: GradeType;
    rawType: string;
    label: string;
    weight: number | null;
    grade: number | null;
    status?: GradeStatus;
    rawGrade: string;
}

export interface ParsedMyEfreiModule {
    rawCode: string;
    shortCode: string;
    evaluations: ParsedMyEfreiEvaluation[];
}

export interface MatchedGradeImport {
    id: string;
    ueIndex: number;
    moduleIndex: number;
    gradeIndex: number;
    ueCode: string;
    ueName: string;
    moduleCode: string;
    moduleName: string;
    importedModuleCode: string;
    gradeName: string;
    gradeType: GradeType;
    maxGrade: number;
    currentGrade: number | null;
    currentStatus?: GradeStatus;
    importedGrade: number | null;
    importedStatus?: GradeStatus;
    hasSubGrades: boolean;
    changeType: "new" | "updated" | "unchanged";
}

export interface UnmatchedModuleInfo {
    rawCode: string;
    shortCode: string;
    gradesWithValueCount: number;
}

export interface MyEfreiImportPreview {
    parsedModulesCount: number;
    totalParsedEvaluations: number;
    skippedEmptyCount: number;
    matches: MatchedGradeImport[];
    unmatchedModules: UnmatchedModuleInfo[];
    unmatchedEvaluations: {
        moduleCode: string;
        type: string;
        label: string;
        grade: number | null;
        status?: GradeStatus;
    }[];
}

const KNOWN_GRADE_TYPES = new Set<GradeType>([
    "TP",
    "TD",
    "PRJ",
    "DE",
    "CC",
    "CO",
    "CE",
    "TOEIC",
    "AUTRE",
]);

const CODE_MODULE_REGEX = /^Code\s+module\s*:\s*([A-Za-z0-9_-]+)/i;
const EVAL_LINE_REGEX = /^([A-Za-z0-9_-]{2,10})\s*\(([^)]+)\)(.*)$/;
const EMPTY_GRADE_TOKENS = new Set([
    "...",
    "…",
    "-",
    "--",
    "abi",
    "abj",
    "def",
    "disp",
    "nc",
    "ne",
    "n/a",
    "na",
    "attente",
]);

function normalizeCode(code: string): string {
    return code.trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * Strip the trailing academic year / promo session suffix from a MyEFREI module code.
 * Examples:
 * - "SM302P-2627PSA01" -> "SM302P"
 * - "TI350-2627PSA01" -> "TI350"
 * - "FITOEIC-S3-2627PSA01" -> "FITOEIC-S3"
 */
export function stripSessionSuffix(rawCode: string): string {
    const cleaned = normalizeCode(rawCode);
    return cleaned.replace(/-\d{4}[A-Z0-9]*$/i, "");
}

/**
 * Derive a looser base code (stripping trailing promo suffix like P / PR or -S3)
 * for fallback matching against templates that omit those suffixes.
 */
function toBaseCode(code: string): string {
    const short = stripSessionSuffix(code);
    return short
        .replace(/-S\d+$/i, "")
        .replace(/(?<=\d)(PR|P)$/i, "");
}

function normalizeGradeType(rawType: string): GradeType {
    const upper = rawType.trim().toUpperCase();
    if (KNOWN_GRADE_TYPES.has(upper as GradeType)) {
        return upper as GradeType;
    }
    return "AUTRE";
}

function parseNumericToken(token: string): number | null {
    const trimmed = token.trim();
    if (!trimmed) return null;
    if (EMPTY_GRADE_TOKENS.has(trimmed.toLowerCase())) return null;

    // Accept numbers like "14", "14.28", "14,28", optionally followed by "/20" or "%"
    const cleaned = trimmed.replace(/\/20$/i, "").replace(/%$/, "").replace(",", ".").trim();
    if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;

    const num = parseFloat(cleaned);
    return Number.isNaN(num) ? null : num;
}

function parseGradeToken(token: string): { grade: number | null; status?: GradeStatus } {
    const status = parseGradeStatus(token);
    if (status) {
        return { grade: null, status };
    }
    return { grade: parseNumericToken(token) };
}

function isLikelyGradeOrEmptyToken(token: string): boolean {
    const trimmed = token.trim();
    if (!trimmed) return false;
    if (parseGradeStatus(trimmed) !== undefined) return true;
    if (EMPTY_GRADE_TOKENS.has(trimmed.toLowerCase())) return true;
    return parseNumericToken(trimmed) !== null;
}

/**
 * Parse raw text copied from MyEFREI Grades page (either just the table or full Cmd+A / Cmd+C).
 */
export function parseMyEfreiPaste(rawText: string): ParsedMyEfreiModule[] {
    const lines = rawText
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

    const modules: ParsedMyEfreiModule[] = [];
    let currentModule: ParsedMyEfreiModule | null = null;

    let i = 0;
    while (i < lines.length) {
        const line = lines[i];

        // 1. Detect start of a new module block
        const codeMatch = line.match(CODE_MODULE_REGEX);
        if (codeMatch) {
            const rawCode = normalizeCode(codeMatch[1]);
            currentModule = {
                rawCode,
                shortCode: stripSessionSuffix(rawCode),
                evaluations: [],
            };
            modules.push(currentModule);
            i++;
            continue;
        }

        // Ignore lines before the first module block
        if (!currentModule) {
            i++;
            continue;
        }

        // 2. Detect an evaluation line like "CE (Contrôle écrit)" (optionally with tab-separated weight & grade)
        const evalMatch = line.match(EVAL_LINE_REGEX);
        if (evalMatch) {
            const rawType = evalMatch[1].trim().toUpperCase();
            const label = evalMatch[2].trim();
            const restOfLine = evalMatch[3].trim();

            // Only treat as evaluation if it's a known type OR followed by a numeric weight
            let weight: number | null = null;
            let grade: number | null = null;
            let status: GradeStatus | undefined = undefined;
            let rawGrade = "";

            // Case A: Tab/whitespace-separated values on the same line: "CE (Contrôle écrit)  30  10.5"
            if (restOfLine.length > 0) {
                const restTokens = restOfLine.split(/\t+|\s{2,}/).map((t) => t.trim()).filter(Boolean);
                if (restTokens.length >= 2) {
                    weight = parseNumericToken(restTokens[0]);
                    rawGrade = restTokens[1];
                    const parsedVal = parseGradeToken(rawGrade);
                    grade = parsedVal.grade;
                    status = parsedVal.status;
                } else if (restTokens.length === 1) {
                    weight = parseNumericToken(restTokens[0]);
                    if (i + 1 < lines.length && isLikelyGradeOrEmptyToken(lines[i + 1])) {
                        rawGrade = lines[i + 1];
                        const parsedVal = parseGradeToken(rawGrade);
                        grade = parsedVal.grade;
                        status = parsedVal.status;
                        i++;
                    }
                }
                currentModule.evaluations.push({
                    type: normalizeGradeType(rawType),
                    rawType,
                    label,
                    weight,
                    grade,
                    ...(status ? { status } : {}),
                    rawGrade,
                });
                i++;
                continue;
            }

            // Case B: Standard MyEFREI multi-line format:
            // Line i:   "CE (Contrôle écrit)"
            // Line i+1: "30" (weight/coef)
            // Line i+2: "10.83" or "..." or "ABS" or "ABSEXC" (grade)
            const nextLine = lines[i + 1];
            const nextNextLine = lines[i + 2];

            if (
                nextLine !== undefined &&
                !CODE_MODULE_REGEX.test(nextLine) &&
                !EVAL_LINE_REGEX.test(nextLine) &&
                parseNumericToken(nextLine) !== null
            ) {
                weight = parseNumericToken(nextLine);
                if (
                    nextNextLine !== undefined &&
                    !CODE_MODULE_REGEX.test(nextNextLine) &&
                    !EVAL_LINE_REGEX.test(nextNextLine) &&
                    isLikelyGradeOrEmptyToken(nextNextLine)
                ) {
                    rawGrade = nextNextLine;
                    const parsedVal = parseGradeToken(nextNextLine);
                    grade = parsedVal.grade;
                    status = parsedVal.status;
                    i += 3;
                } else {
                    i += 2;
                }

                currentModule.evaluations.push({
                    type: normalizeGradeType(rawType),
                    rawType,
                    label,
                    weight,
                    grade,
                    ...(status ? { status } : {}),
                    rawGrade,
                });
                continue;
            }
        }

        // Stop current module if we hit a UE-level summary marker like ".../8" or "14/8"
        if (/^(?:\.\.\.|…|\d+(?:[.,]\d+)?)\s*\/\s*\d+$/.test(line)) {
            currentModule = null;
        }

        i++;
    }

    return modules;
}

interface ModuleLocation {
    ueIndex: number;
    moduleIndex: number;
    ue: UE;
    module: Module;
}

function findMatchingModule(
    parsed: ParsedMyEfreiModule,
    locations: ModuleLocation[]
): ModuleLocation | null {
    const parsedRaw = normalizeCode(parsed.rawCode);
    const parsedShort = normalizeCode(parsed.shortCode);
    const parsedBase = toBaseCode(parsed.rawCode);

    // 1. Exact match on full raw code
    for (const loc of locations) {
        if (normalizeCode(loc.module.code) === parsedRaw) return loc;
    }

    // 2. Exact match on short code (without -2627PSA01)
    for (const loc of locations) {
        const modShort = stripSessionSuffix(loc.module.code);
        if (modShort === parsedShort) return loc;
    }

    // 3. Exact match on base code (e.g. SM302 <-> SM302P)
    for (const loc of locations) {
        if (toBaseCode(loc.module.code) === parsedBase) return loc;
    }

    // 4. Special fallback for TOEIC / prefix inclusion (min 4 chars to avoid false positives)
    for (const loc of locations) {
        const modShort = stripSessionSuffix(loc.module.code);
        if (
            modShort.length >= 4 &&
            parsedShort.length >= 4 &&
            (parsedShort.startsWith(modShort) ||
                modShort.startsWith(parsedShort) ||
                (parsedShort.includes("TOEIC") && modShort.includes("TOEIC")))
        ) {
            return loc;
        }
    }

    return null;
}

function pickBestGradeIndex(
    grades: GradeEntry[],
    evalItem: ParsedMyEfreiEvaluation,
    usedIndices: Set<number>
): number {
    const candidates: number[] = [];
    for (let idx = 0; idx < grades.length; idx++) {
        if (usedIndices.has(idx)) continue;
        if (grades[idx].type === evalItem.type) {
            candidates.push(idx);
        }
    }

    if (candidates.length === 0) return -1;
    if (candidates.length === 1) return candidates[0];

    // If multiple grades share the same type, prefer the one whose coefficient best matches weight
    if (evalItem.weight !== null) {
        const targetWeight = evalItem.weight;
        let bestIdx = candidates[0];
        let bestDist = Infinity;
        for (const idx of candidates) {
            const coef = grades[idx].coefficient;
            const dist = Math.min(
                Math.abs(coef - targetWeight),
                Math.abs(coef * 100 - targetWeight)
            );
            if (dist < bestDist) {
                bestDist = dist;
                bestIdx = idx;
            }
        }
        return bestIdx;
    }

    return candidates[0];
}

/**
 * Match parsed MyEFREI modules/evaluations against the current semester's UEs
 * and build a preview of all changes before applying anything.
 */
export function buildMyEfreiImportPreview(
    rawText: string,
    ues: UE[]
): MyEfreiImportPreview {
    const parsedModules = parseMyEfreiPaste(rawText);

    const moduleLocations: ModuleLocation[] = [];
    ues.forEach((ue, ueIndex) => {
        ue.modules.forEach((mod, moduleIndex) => {
            moduleLocations.push({ ueIndex, moduleIndex, ue, module: mod });
        });
    });

    const matches: MatchedGradeImport[] = [];
    const unmatchedModules: UnmatchedModuleInfo[] = [];
    const unmatchedEvaluations: MyEfreiImportPreview["unmatchedEvaluations"] = [];

    let totalParsedEvaluations = 0;
    let skippedEmptyCount = 0;

    for (const parsedMod of parsedModules) {
        totalParsedEvaluations += parsedMod.evaluations.length;
        const loc = findMatchingModule(parsedMod, moduleLocations);

        if (!loc) {
            const gradesWithValueCount = parsedMod.evaluations.filter(
                (e) => e.grade !== null || e.status !== undefined
            ).length;
            unmatchedModules.push({
                rawCode: parsedMod.rawCode,
                shortCode: parsedMod.shortCode,
                gradesWithValueCount,
            });
            continue;
        }

        const usedGradeIndices = new Set<number>();

        for (const evalItem of parsedMod.evaluations) {
            if (evalItem.grade === null && !evalItem.status) {
                skippedEmptyCount++;
                continue;
            }

            const gradeIndex = pickBestGradeIndex(loc.module.grades, evalItem, usedGradeIndices);
            if (gradeIndex === -1) {
                unmatchedEvaluations.push({
                    moduleCode: parsedMod.shortCode,
                    type: evalItem.rawType,
                    label: evalItem.label,
                    grade: evalItem.grade,
                    ...(evalItem.status ? { status: evalItem.status } : {}),
                });
                continue;
            }

            const targetGrade = loc.module.grades[gradeIndex];
            if (
                !evalItem.status &&
                evalItem.grade !== null &&
                (evalItem.grade < 0 || evalItem.grade > targetGrade.maxGrade)
            ) {
                unmatchedEvaluations.push({
                    moduleCode: parsedMod.shortCode,
                    type: evalItem.rawType,
                    label: evalItem.label,
                    grade: evalItem.grade,
                });
                continue;
            }

            usedGradeIndices.add(gradeIndex);

            const currentGrade = resolveGradeEntryValue(targetGrade);
            const currentStatus = targetGrade.status;
            const currentFilled = isGradeEntryFilled(targetGrade);
            const hasSubGrades = Boolean(targetGrade.subGrades && targetGrade.subGrades.length > 0);
            const roundedImported =
                evalItem.status || evalItem.grade === null
                    ? null
                    : Math.round(evalItem.grade * 100) / 100;

            let changeType: MatchedGradeImport["changeType"] = "new";
            if (currentFilled) {
                if (evalItem.status) {
                    changeType =
                        !hasSubGrades && currentStatus === evalItem.status
                            ? "unchanged"
                            : "updated";
                } else if (roundedImported !== null) {
                    changeType =
                        !currentStatus &&
                        currentGrade !== null &&
                        Math.abs(currentGrade - roundedImported) < 0.005
                            ? "unchanged"
                            : "updated";
                }
            }

            matches.push({
                id: `${loc.ueIndex}-${loc.moduleIndex}-${gradeIndex}`,
                ueIndex: loc.ueIndex,
                moduleIndex: loc.moduleIndex,
                gradeIndex,
                ueCode: loc.ue.code,
                ueName: loc.ue.name,
                moduleCode: loc.module.code,
                moduleName: loc.module.name,
                importedModuleCode: parsedMod.shortCode,
                gradeName: targetGrade.name,
                gradeType: targetGrade.type,
                maxGrade: targetGrade.maxGrade,
                currentGrade,
                ...(currentStatus ? { currentStatus } : {}),
                importedGrade: roundedImported,
                ...(evalItem.status ? { importedStatus: evalItem.status } : {}),
                hasSubGrades,
                changeType,
            });
        }
    }

    return {
        parsedModulesCount: parsedModules.length,
        totalParsedEvaluations,
        skippedEmptyCount,
        matches,
        unmatchedModules,
        unmatchedEvaluations,
    };
}

/**
 * Apply the selected matched grades to a clone of `ues` and re-normalize averages.
 */
export function applyImportedGrades(
    ues: UE[],
    selectedMatches: MatchedGradeImport[]
): UE[] {
    const draft: UE[] = structuredClone(ues);

    for (const item of selectedMatches) {
        const target = draft[item.ueIndex]?.modules[item.moduleIndex]?.grades[item.gradeIndex];
        if (!target) continue;
        if (item.importedStatus) {
            target.grade = null;
            target.status = item.importedStatus;
        } else {
            target.grade = item.importedGrade;
            delete target.status;
        }
        // If user explicitly chose to overwrite a grade that had subGrades, collapse to single grade
        if (target.subGrades && target.subGrades.length > 0) {
            delete target.subGrades;
        }
    }

    return normalizeUEsWithSubGrades(draft);
}
