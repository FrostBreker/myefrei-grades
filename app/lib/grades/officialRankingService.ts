import clientPromise from "../mongodb";
import { ObjectId } from "mongodb";
import { isStudentNumberShared } from "@lib/user/duplicateStudentNumbers";
import {
    AcademicPath,
    Cursus,
    Filiere,
    OfficialRankingCohortDB,
    OfficialRankingCohortStats,
    OfficialRankingEntry,
    StudentOfficialRankingView
} from "./types";

const OFFICIAL_RANKINGS_COLLECTION = "officialRankings";

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

function computeMedian(sortedAsc: number[]): number | null {
    if (sortedAsc.length === 0) return null;
    const mid = Math.floor(sortedAsc.length / 2);
    if (sortedAsc.length % 2 === 0) {
        return round2((sortedAsc[mid - 1] + sortedAsc[mid]) / 2);
    }
    return round2(sortedAsc[mid]);
}

function computeLargeThreshold(sortedDesc: number[], ratio: number): number | null {
    if (sortedDesc.length === 0) return null;
    const k = Math.max(1, Math.min(sortedDesc.length, Math.round(ratio * sortedDesc.length)));
    return round2(sortedDesc[k - 1]);
}

/**
 * Compute aggregate cohort statistics from official jury entries
 */
export function computeCohortStats(entries: OfficialRankingEntry[]): OfficialRankingCohortStats {
    const totalStudentsCount = entries.length;
    const rankedAverages = entries
        .map((e) => e.annualAverage)
        .filter((v): v is number => v !== null && !Number.isNaN(v))
        .sort((a, b) => a - b);

    const passedAveragesDesc = entries
        .filter((e) => e.juryDecision.trim().toLowerCase().startsWith("passage"))
        .map((e) => e.annualAverage)
        .filter((v): v is number => v !== null && !Number.isNaN(v))
        .sort((a, b) => b - a);

    const passedStudentsCount = entries.filter((e) =>
        e.juryDecision.trim().toLowerCase().startsWith("passage")
    ).length;

    const rankedDesc = [...rankedAverages].sort((a, b) => b - a);
    const basisForThresholds = passedAveragesDesc.length > 0 ? passedAveragesDesc : rankedDesc;

    return {
        totalStudentsCount,
        rankedStudentsCount: rankedAverages.length,
        passedStudentsCount,
        medianAverage: computeMedian(rankedAverages),
        maxAverage: rankedAverages.length > 0 ? round2(rankedAverages[rankedAverages.length - 1]) : null,
        minAverage: rankedAverages.length > 0 ? round2(rankedAverages[0]) : null,
        top15Threshold: computeLargeThreshold(basisForThresholds, 0.15),
        top40Threshold: computeLargeThreshold(basisForThresholds, 0.4),
        top75Threshold: computeLargeThreshold(basisForThresholds, 0.75)
    };
}

/**
 * Parse TSV (Excel copy-paste), CSV (comma or semicolon), or JSON text into OfficialRankingEntry[]
 * Expected columns: studentNumber | annualAverage | officialRank | juryDecision | nextProgram
 */
export function parseOfficialRankingEntriesText(rawText: string): OfficialRankingEntry[] {
    const trimmed = rawText.trim();
    if (!trimmed) return [];

    // JSON array format
    if (trimmed.startsWith("[")) {
        const parsed = JSON.parse(trimmed);
        if (!Array.isArray(parsed)) {
            throw new Error("Format JSON invalide : tableau attendu");
        }
        return normalizeEntries(
            parsed.map((item) => ({
                studentNumber: String(item.studentNumber ?? item.numeroEtudiant ?? item.id ?? "").trim(),
                annualAverage: parseNullableNumber(item.annualAverage ?? item.moyenne ?? item.average),
                officialRank: parseNullableInt(item.officialRank ?? item.rang ?? item.rank),
                juryDecision: String(item.juryDecision ?? item.decision ?? "").trim(),
                nextProgram: String(item.nextProgram ?? item.programme ?? item.program ?? "").trim()
            }))
        );
    }

    // Delimited lines (TSV from Excel, semicolon CSV, or comma CSV)
    const lines = trimmed
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

    if (lines.length === 0) return [];

    // Detect delimiter from first lines
    const sample = lines.slice(0, 5).join("\n");
    const delimiter = sample.includes("\t") ? "\t" : sample.includes(";") ? ";" : ",";

    const entries: OfficialRankingEntry[] = [];

    for (let i = 0; i < lines.length; i++) {
        const cols = lines[i].split(delimiter).map((c) => c.trim().replace(/^["']|["']$/g, ""));
        const firstCol = cols[0] || "";

        // Skip header line (e.g. "N° étudiant", "studentNumber", etc.)
        if (i === 0 && !/^\d{4,}$/.test(firstCol)) {
            continue;
        }

        if (!firstCol) continue;

        entries.push({
            studentNumber: firstCol,
            annualAverage: parseNullableNumber(cols[1]),
            officialRank: parseNullableInt(cols[2]),
            juryDecision: (cols[3] || "").trim(),
            nextProgram: (cols[4] || "").trim()
        });
    }

    return normalizeEntries(entries);
}

function parseNullableNumber(val: unknown): number | null {
    if (val === null || val === undefined) return null;
    const str = String(val).trim().replace(",", ".");
    if (!str || str === "-" || str === "—") return null;
    const n = parseFloat(str);
    return Number.isNaN(n) ? null : round2(n);
}

function parseNullableInt(val: unknown): number | null {
    if (val === null || val === undefined) return null;
    const str = String(val).trim();
    if (!str || str === "-" || str === "—") return null;
    const n = parseInt(str, 10);
    return Number.isNaN(n) ? null : n;
}

function normalizeEntries(entries: OfficialRankingEntry[]): OfficialRankingEntry[] {
    const map = new Map<string, OfficialRankingEntry>();
    for (const e of entries) {
        const sn = e.studentNumber.trim();
        if (!sn) continue;
        map.set(sn, {
            studentNumber: sn,
            annualAverage: e.annualAverage !== null ? round2(e.annualAverage) : null,
            officialRank: e.officialRank,
            juryDecision: e.juryDecision || "",
            nextProgram: e.nextProgram || ""
        });
    }
    return Array.from(map.values());
}

/**
 * Upsert an official jury ranking cohort for (cursus, filiere, academicYear)
 */
export async function upsertOfficialRankingCohort(params: {
    cursus: Cursus;
    filiere: Filiere;
    academicYear: string;
    label?: string;
    source?: string;
    entries: OfficialRankingEntry[];
}) {
    const client = await clientPromise;
    const db = client.db();

    const normalizedEntries = normalizeEntries(params.entries);
    if (normalizedEntries.length === 0) {
        throw new Error("Aucune entrée valide trouvée dans le classement");
    }

    const stats = computeCohortStats(normalizedEntries);
    const label = params.label?.trim() || `Décisions du jury ${params.filiere} ${params.academicYear}`;
    const now = new Date();

    await db.collection<OfficialRankingCohortDB>(OFFICIAL_RANKINGS_COLLECTION).updateOne(
        {
            cursus: params.cursus,
            filiere: params.filiere,
            academicYear: params.academicYear
        },
        {
            $set: {
                label,
                source: params.source?.trim() || undefined,
                entries: normalizedEntries,
                stats,
                updatedAt: now
            },
            $setOnInsert: {
                createdAt: now
            }
        },
        { upsert: true }
    );

    return db.collection<OfficialRankingCohortDB>(OFFICIAL_RANKINGS_COLLECTION).findOne(
        {
            cursus: params.cursus,
            filiere: params.filiere,
            academicYear: params.academicYear
        },
        { projection: { entries: 0 } }
    );
}

/**
 * List all official ranking cohorts (without raw student entries) for Admin UI
 */
export async function listOfficialRankingCohortsSummary() {
    const client = await clientPromise;
    const db = client.db();

    const cohorts = await db
        .collection<OfficialRankingCohortDB>(OFFICIAL_RANKINGS_COLLECTION)
        .find({}, { projection: { entries: 0 } })
        .sort({ academicYear: -1, cursus: 1, filiere: 1 })
        .toArray();

    return cohorts.map((c) => ({
        ...c,
        _id: c._id.toString()
    }));
}

/**
 * Delete an official ranking cohort by ID
 */
export async function deleteOfficialRankingCohort(id: string): Promise<boolean> {
    const client = await clientPromise;
    const db = client.db();

    const res = await db
        .collection<OfficialRankingCohortDB>(OFFICIAL_RANKINGS_COLLECTION)
        .deleteOne({ _id: new ObjectId(id) });

    return res.deletedCount > 0;
}

function buildStudentOfficialRankingView(
    cohort: OfficialRankingCohortDB,
    entry: OfficialRankingEntry
): StudentOfficialRankingView {
    let realPosition: number | null = null;
    let tiedCount: number | null = null;
    let topPercent: number | null = null;

    if (entry.annualAverage !== null) {
        const avg = entry.annualAverage;
        realPosition =
            cohort.entries.filter((e) => e.annualAverage !== null && e.annualAverage > avg).length + 1;
        tiedCount = cohort.entries.filter((e) => e.annualAverage === avg).length;
        if (cohort.stats.rankedStudentsCount > 0) {
            topPercent = Math.round((realPosition / cohort.stats.rankedStudentsCount) * 1000) / 10;
        }
    }

    return {
        source: "official",
        cursus: cohort.cursus,
        filiere: cohort.filiere,
        academicYear: cohort.academicYear,
        label: cohort.label,
        sourceDocument: cohort.source,
        annualAverage: entry.annualAverage,
        officialRank: entry.officialRank,
        realPosition,
        tiedCount,
        totalRanked: cohort.stats.rankedStudentsCount,
        totalStudents: cohort.stats.totalStudentsCount,
        topPercent,
        juryDecision: entry.juryDecision,
        nextProgram: entry.nextProgram,
        cohortStats: cohort.stats
    };
}

/**
 * Resolve admin-published official jury rankings for a student's academic paths,
 * plus any published official rankings matched by studentNumber for years not yet
 * added to the student's profile (e.g. a new P2 user who was in P1 last year).
 * Never leaks other students' studentNumbers.
 */
export async function getStudentOfficialRankingsBundle(
    paths: AcademicPath[],
    studentNumber?: string
): Promise<{
    rankingsByPath: Record<string, StudentOfficialRankingView | null>;
    unlinkedRankings: StudentOfficialRankingView[];
}> {
    const rankingsByPath: Record<string, StudentOfficialRankingView | null> = {};
    for (const path of paths || []) {
        rankingsByPath[path.id] = null;
    }

    const cleanStudentNum = studentNumber?.trim() || "";
    if (!cleanStudentNum) {
        return { rankingsByPath, unlinkedRankings: [] };
    }

    // A student number claimed by several accounts is unverified: never reveal the
    // official jury result until an admin resolves the conflict.
    if (await isStudentNumberShared(cleanStudentNum)) {
        return { rankingsByPath, unlinkedRankings: [] };
    }

    const client = await clientPromise;
    const db = client.db();

    const cohorts = await db
        .collection<OfficialRankingCohortDB>(OFFICIAL_RANKINGS_COLLECTION)
        .find({ "entries.studentNumber": cleanStudentNum })
        .sort({ academicYear: -1, cursus: 1, filiere: 1 })
        .toArray();

    const matchedCohortKeys = new Set<string>();
    const cohortByKey = new Map<string, { cohort: OfficialRankingCohortDB; entry: OfficialRankingEntry }>();

    for (const cohort of cohorts) {
        const entry = cohort.entries.find((e) => e.studentNumber === cleanStudentNum);
        if (!entry) continue;
        const key = `${cohort.cursus}__${cohort.filiere}__${cohort.academicYear}`;
        cohortByKey.set(key, { cohort, entry });
    }

    for (const path of paths || []) {
        const key = `${path.cursus}__${path.filiere}__${path.academicYear}`;
        const match = cohortByKey.get(key);
        if (match) {
            rankingsByPath[path.id] = buildStudentOfficialRankingView(match.cohort, match.entry);
            matchedCohortKeys.add(key);
        }
    }

    const unlinkedRankings: StudentOfficialRankingView[] = [];
    for (const [key, match] of cohortByKey.entries()) {
        if (!matchedCohortKeys.has(key)) {
            unlinkedRankings.push(buildStudentOfficialRankingView(match.cohort, match.entry));
        }
    }

    return { rankingsByPath, unlinkedRankings };
}

/**
 * Resolve admin-published official jury ranking view for each of a student's academic paths.
 * Never leaks other students' studentNumbers.
 */
export async function getStudentOfficialRankingsForPaths(
    paths: AcademicPath[],
    studentNumber?: string
): Promise<Record<string, StudentOfficialRankingView | null>> {
    const { rankingsByPath } = await getStudentOfficialRankingsBundle(paths, studentNumber);
    return rankingsByPath;
}
