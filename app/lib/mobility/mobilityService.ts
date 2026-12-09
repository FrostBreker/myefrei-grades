import {ObjectId} from "mongodb";
import clientPromise from "@lib/mongodb";
import {getCurrentAcademicYear} from "@lib/grades/utils";
import {DEFAULT_MOBILITY_DESTINATIONS} from "@lib/mobility/defaultDestinations";
import {DEFAULT_MOBILITY_MAJORS, DEFAULT_MOBILITY_MINORS} from "@lib/mobility/defaultMajors";
import {
    AutoDetectedAverages,
    MajorBreakdownItem,
    MinorBreakdownItem,
    MobilityDestination,
    MobilityDestinationDB,
    MobilityMajor,
    MobilityMajorDB,
    MobilityOverviewResponse,
    MobilityProfile,
    MobilityProfileDB,
    OrientationBreakdown,
} from "@lib/mobility/types";
import {
    computeAcademicScore,
    evaluateUserMobility,
    LiveCohortCandidate,
    runLiveCohortSimulation,
} from "@lib/mobility/simulator";

const DESTINATIONS_COLLECTION = "mobilityDestinations";
const MAJORS_COLLECTION = "mobilityMajors";
const PROFILES_COLLECTION = "mobilityProfiles";

function serializeMajor(doc: MobilityMajorDB): MobilityMajor {
    return {
        _id: doc._id?.toString(),
        slug: doc.slug,
        name: doc.name,
        shortName: doc.shortName,
        track: doc.track,
        startLevel: doc.startLevel,
        isEnglish: Boolean(doc.isEnglish),
        description: doc.description,
        isOpen: doc.isOpen,
        updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : undefined,
    };
}

function serializeDestination(doc: MobilityDestinationDB): MobilityDestination {
    return {
        _id: doc._id?.toString(),
        slug: doc.slug,
        country: doc.country,
        city: doc.city,
        universityName: doc.universityName,
        region: doc.region,
        flag: doc.flag,
        isEU: doc.isEU,
        isOpen: doc.isOpen,
        quotaMin: doc.quotaMin,
        quotaMax: doc.quotaMax,
        additionalCostEur: doc.additionalCostEur,
        minPassportExpiry: doc.minPassportExpiry,
        financialProofEur: doc.financialProofEur,
        financialProofNote: doc.financialProofNote,
        medicalExamRequired: doc.medicalExamRequired,
        englishRequirement: doc.englishRequirement,
        selectivity: doc.selectivity,
        refAverage2029: doc.refAverage2029,
        refRankMin: doc.refRankMin,
        refRankMax: doc.refRankMax,
        refMaxAvg2029: doc.refMaxAvg2029,
        refMinAvg2029: doc.refMinAvg2029,
        placed2029: doc.placed2029,
        remaining2029: doc.remaining2029,
        quotaReached2029: doc.quotaReached2029,
        rankBands2029: doc.rankBands2029,
        refNotes: doc.refNotes,
        updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : undefined,
    };
}

function defaultMobilityProfile(userId: string, isP2: boolean): MobilityProfile {
    return {
        userId,
        orientation: "UNDECIDED",
        majorSlug: null,
        minorSlug: null,
        entryTrack: "P1",
        isP2Pool: isP2,
        customAverages: {
            s1: null,
            s2: null,
            s3: null,
        },
        hasValidPassport: true,
        passportExpiry: null,
        financialCapacityEur: null,
        medicalOk: true,
        englishTest: "NONE",
        englishScore: null,
        unexcusedAbsences: 0,
        wishes: [],
    };
}

function serializeProfile(doc: MobilityProfileDB, isP2Fallback: boolean): MobilityProfile {
    return {
        userId: doc.userId.toString(),
        orientation: doc.orientation ?? "UNDECIDED",
        majorSlug: doc.majorSlug ?? null,
        minorSlug: doc.minorSlug ?? null,
        entryTrack: doc.entryTrack ?? "P1",
        isP2Pool: typeof doc.isP2Pool === "boolean" ? doc.isP2Pool : isP2Fallback,
        customAverages: {
            s1: doc.customAverages?.s1 ?? null,
            s2: doc.customAverages?.s2 ?? null,
            s3: doc.customAverages?.s3 ?? null,
        },
        hasValidPassport: doc.hasValidPassport ?? true,
        passportExpiry: doc.passportExpiry ?? null,
        financialCapacityEur: doc.financialCapacityEur ?? null,
        medicalOk: doc.medicalOk ?? true,
        englishTest: doc.englishTest ?? "NONE",
        englishScore: doc.englishScore ?? null,
        unexcusedAbsences: doc.unexcusedAbsences ?? 0,
        wishes: Array.isArray(doc.wishes) ? doc.wishes : [],
        updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : undefined,
    };
}

export async function getMobilityDestinations(): Promise<MobilityDestination[]> {
    const client = await clientPromise;
    const db = client.db();
    const col = db.collection<MobilityDestinationDB>(DESTINATIONS_COLLECTION);

    const count = await col.countDocuments();
    if (count === 0) {
        const now = new Date();
        await col.insertMany(
            DEFAULT_MOBILITY_DESTINATIONS.map((dest) => ({
                ...dest,
                updatedAt: now,
            }))
        );
    }

    const docs = await col.find({}).sort({refAverage2029: -1, country: 1}).toArray();
    return docs.map(serializeDestination);
}

export async function upsertMobilityDestination(
    dest: Omit<MobilityDestination, "_id" | "updatedAt">
): Promise<MobilityDestination> {
    const client = await clientPromise;
    const db = client.db();
    const col = db.collection<MobilityDestinationDB>(DESTINATIONS_COLLECTION);

    const now = new Date();
    await col.updateOne(
        {slug: dest.slug},
        {
            $set: {
                ...dest,
                updatedAt: now,
            },
        },
        {upsert: true}
    );

    const updated = await col.findOne({slug: dest.slug});
    if (!updated) {
        throw new Error("Impossible de récupérer la destination mise à jour");
    }
    return serializeDestination(updated);
}

export async function deleteMobilityDestination(slug: string): Promise<boolean> {
    const client = await clientPromise;
    const db = client.db();
    const res = await db.collection<MobilityDestinationDB>(DESTINATIONS_COLLECTION).deleteOne({slug});
    return res.deletedCount > 0;
}

export async function resetDefaultDestinations(): Promise<MobilityDestination[]> {
    const client = await clientPromise;
    const db = client.db();
    const col = db.collection<MobilityDestinationDB>(DESTINATIONS_COLLECTION);
    const now = new Date();

    for (const dest of DEFAULT_MOBILITY_DESTINATIONS) {
        await col.updateOne(
            {slug: dest.slug},
            {$set: {...dest, updatedAt: now}},
            {upsert: true}
        );
    }

    return getMobilityDestinations();
}

export async function getMobilityMajors(): Promise<MobilityMajor[]> {
    const client = await clientPromise;
    const db = client.db();
    const col = db.collection<MobilityMajorDB>(MAJORS_COLLECTION);

    const count = await col.countDocuments();
    if (count === 0) {
        const now = new Date();
        await col.insertMany(
            DEFAULT_MOBILITY_MAJORS.map((m) => ({
                ...m,
                updatedAt: now,
            }))
        );
    }

    const docs = await col.find({}).sort({track: 1, name: 1}).toArray();
    return docs.map(serializeMajor);
}

export async function upsertMobilityMajor(
    major: Omit<MobilityMajor, "_id" | "updatedAt">
): Promise<MobilityMajor> {
    const client = await clientPromise;
    const db = client.db();
    const col = db.collection<MobilityMajorDB>(MAJORS_COLLECTION);

    const now = new Date();
    await col.updateOne(
        {slug: major.slug},
        {$set: {...major, updatedAt: now}},
        {upsert: true}
    );

    const updated = await col.findOne({slug: major.slug});
    if (!updated) {
        throw new Error("Impossible de récupérer la majeure mise à jour");
    }
    return serializeMajor(updated);
}

export async function deleteMobilityMajor(slug: string): Promise<boolean> {
    const client = await clientPromise;
    const db = client.db();
    const res = await db.collection<MobilityMajorDB>(MAJORS_COLLECTION).deleteOne({slug});
    return res.deletedCount > 0;
}

export async function resetDefaultMajors(): Promise<MobilityMajor[]> {
    const client = await clientPromise;
    const db = client.db();
    const col = db.collection<MobilityMajorDB>(MAJORS_COLLECTION);
    const now = new Date();

    for (const major of DEFAULT_MOBILITY_MAJORS) {
        await col.updateOne(
            {slug: major.slug},
            {$set: {...major, updatedAt: now}},
            {upsert: true}
        );
    }

    return getMobilityMajors();
}

export async function detectUserAveragesBatch(
    userIds: string[]
): Promise<Map<string, AutoDetectedAverages>> {
    const result = new Map<string, AutoDetectedAverages>();
    if (userIds.length === 0) return result;

    const client = await clientPromise;
    const db = client.db();
    const objectIds = userIds
        .filter((id) => ObjectId.isValid(id))
        .map((id) => new ObjectId(id));

    const [semesters, academicProfiles, users] = await Promise.all([
        db
            .collection("userSemesters")
            .find(
                {userId: {$in: objectIds}},
                {projection: {userId: 1, filiere: 1, semester: 1, academicYear: 1, average: 1}}
            )
            .sort({academicYear: -1})
            .toArray(),
        db
            .collection("academicProfiles")
            .find(
                {userId: {$in: objectIds}},
                {projection: {userId: 1, paths: 1}}
            )
            .toArray(),
        db
            .collection("users")
            .find(
                {_id: {$in: objectIds}},
                {projection: {_id: 1, studentNumber: 1}}
            )
            .toArray(),
    ]);

    const currentAcademicYear = getCurrentAcademicYear();
    const usersWithAcademicPaths = new Set<string>();

    for (const uid of userIds) {
        result.set(uid, {s1: null, s2: null, s3: null, isP2: false, latestLevel: null});
    }

    for (const ap of academicProfiles) {
        const uid = ap.userId.toString();
        const entry = result.get(uid);
        if (!entry || !Array.isArray(ap.paths) || ap.paths.length === 0) continue;

        usersWithAcademicPaths.add(uid);
        const sortedPaths = [...ap.paths].sort(
            (
                a: { academicYear?: string; isActive?: boolean },
                b: { academicYear?: string; isActive?: boolean }
            ) => {
                const yearCmp = (b.academicYear ?? "").localeCompare(a.academicYear ?? "");
                if (yearCmp !== 0) return yearCmp;
                return Number(Boolean(b.isActive)) - Number(Boolean(a.isActive));
            }
        );

        const activeCurrentYearPath = sortedPaths.find(
            (p: { isActive?: boolean; academicYear?: string }) =>
                Boolean(p.isActive) && p.academicYear === currentAcademicYear
        );
        const currentPath = activeCurrentYearPath ?? sortedPaths[0];

        entry.latestLevel = currentPath?.filiere ?? null;
        entry.isP2 = Boolean(
            currentPath &&
                currentPath.filiere === "P2" &&
                currentPath.academicYear === currentAcademicYear
        );
    }

    for (const sem of semesters) {
        const uid = sem.userId.toString();
        const entry = result.get(uid);
        if (!entry) continue;

        // Only infer level/isP2 from userSemesters when no academicProfiles path exists
        if (!usersWithAcademicPaths.has(uid) && entry.latestLevel === null) {
            entry.latestLevel = sem.filiere ?? null;
            entry.isP2 = sem.filiere === "P2" && sem.academicYear === currentAcademicYear;
        }

        const avg = typeof sem.average === "number" && Number.isFinite(sem.average) ? sem.average : null;
        if (avg === null) continue;

        if (sem.filiere === "P1" && sem.semester === 1 && entry.s1 === null) {
            entry.s1 = Math.round(avg * 100) / 100;
        } else if (sem.filiere === "P1" && sem.semester === 2 && entry.s2 === null) {
            entry.s2 = Math.round(avg * 100) / 100;
        } else if (sem.filiere === "P2" && sem.semester === 1 && entry.s3 === null) {
            entry.s3 = Math.round(avg * 100) / 100;
        }
    }

    // Reconcile missing P1 averages from admin-published official jury rankings via studentNumber
    const studentNumberToUserIds = new Map<string, string[]>();
    for (const u of users) {
        const uid = u._id.toString();
        const entry = result.get(uid);
        const sn = typeof u.studentNumber === "string" ? u.studentNumber.trim() : "";
        if (!entry || !sn) continue;
        if (entry.s1 === null && entry.s2 === null) {
            const list = studentNumberToUserIds.get(sn) ?? [];
            list.push(uid);
            studentNumberToUserIds.set(sn, list);
        }
    }

    if (studentNumberToUserIds.size > 0) {
        const studentNumbers = Array.from(studentNumberToUserIds.keys());
        const p1Cohorts = await db
            .collection("officialRankings")
            .find(
                {
                    filiere: "P1",
                    "entries.studentNumber": {$in: studentNumbers},
                },
                {projection: {academicYear: 1, entries: 1}}
            )
            .sort({academicYear: -1})
            .toArray();

        for (const cohort of p1Cohorts) {
            if (!Array.isArray(cohort.entries)) continue;
            for (const row of cohort.entries) {
                const sn = typeof row.studentNumber === "string" ? row.studentNumber.trim() : "";
                const avg =
                    typeof row.annualAverage === "number" && Number.isFinite(row.annualAverage)
                        ? Math.round(row.annualAverage * 100) / 100
                        : null;
                if (!sn || avg === null) continue;
                const uids = studentNumberToUserIds.get(sn);
                if (!uids) continue;
                for (const uid of uids) {
                    const entry = result.get(uid);
                    if (entry && entry.s1 === null && entry.s2 === null) {
                        entry.s1 = avg;
                        entry.s2 = avg;
                    }
                }
            }
        }
    }

    return result;
}

export async function saveMobilityProfile(
    userId: string,
    payload: Partial<Omit<MobilityProfile, "userId" | "isP2Pool" | "updatedAt">>
): Promise<MobilityProfile> {
    const client = await clientPromise;
    const db = client.db();
    const userObjectId = new ObjectId(userId);

    const existing = await db
        .collection<MobilityProfileDB>(PROFILES_COLLECTION)
        .findOne({userId: userObjectId});
    const isP2Cached = existing?.isP2Pool ?? false;
    const base = existing ? serializeProfile(existing, isP2Cached) : defaultMobilityProfile(userId, isP2Cached);

    const cleanNum = (v: unknown): number | null => {
        if (v === null || v === undefined || v === "") return null;
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(0, Math.min(20, Math.round(n * 100) / 100)) : null;
    };

    const dedupWishes = Array.isArray(payload.wishes)
        ? Array.from(new Set(payload.wishes.filter((w): w is string => typeof w === "string" && w.length > 0)))
        : base.wishes;

    const updatedDoc: Omit<MobilityProfileDB, "_id"> = {
        userId: userObjectId,
        orientation: payload.orientation ?? base.orientation,
        majorSlug: payload.majorSlug !== undefined ? (payload.majorSlug || null) : base.majorSlug,
        minorSlug: payload.minorSlug !== undefined ? (payload.minorSlug || null) : base.minorSlug,
        entryTrack: payload.entryTrack ?? base.entryTrack,
        isP2Pool: isP2Cached,
        customAverages: {
            s1: payload.customAverages !== undefined ? cleanNum(payload.customAverages.s1) : base.customAverages.s1,
            s2: payload.customAverages !== undefined ? cleanNum(payload.customAverages.s2) : base.customAverages.s2,
            s3: payload.customAverages !== undefined ? cleanNum(payload.customAverages.s3) : base.customAverages.s3,
        },
        hasValidPassport: payload.hasValidPassport !== undefined ? Boolean(payload.hasValidPassport) : base.hasValidPassport,
        passportExpiry: payload.passportExpiry !== undefined ? (payload.passportExpiry || null) : base.passportExpiry,
        financialCapacityEur:
            payload.financialCapacityEur !== undefined
                ? payload.financialCapacityEur === null || payload.financialCapacityEur === ("" as unknown)
                    ? null
                    : Math.max(0, Math.round(Number(payload.financialCapacityEur)))
                : base.financialCapacityEur,
        medicalOk: payload.medicalOk !== undefined ? Boolean(payload.medicalOk) : base.medicalOk,
        englishTest: payload.englishTest ?? base.englishTest,
        englishScore:
            payload.englishScore !== undefined
                ? payload.englishScore === null || payload.englishScore === ("" as unknown)
                    ? null
                    : Math.max(0, Number(payload.englishScore))
                : base.englishScore,
        unexcusedAbsences:
            payload.unexcusedAbsences !== undefined
                ? Math.max(0, Math.round(Number(payload.unexcusedAbsences) || 0))
                : base.unexcusedAbsences,
        wishes: dedupWishes,
        updatedAt: new Date(),
    };

    await db.collection<MobilityProfileDB>(PROFILES_COLLECTION).updateOne(
        {userId: userObjectId},
        {$set: updatedDoc},
        {upsert: true}
    );

    return serializeProfile(updatedDoc, isP2Cached);
}

export async function getMobilityOverviewForUser(userId: string): Promise<MobilityOverviewResponse> {
    const client = await clientPromise;
    const db = client.db();

    const [destinations, majors, allProfileDocs] = await Promise.all([
        getMobilityDestinations(),
        getMobilityMajors(),
        db.collection<MobilityProfileDB>(PROFILES_COLLECTION).find({}).toArray(),
    ]);

    const allUserIds = Array.from(new Set([userId, ...allProfileDocs.map((p) => p.userId.toString())]));
    const autoMap = await detectUserAveragesBatch(allUserIds);

    const userAuto = autoMap.get(userId) ?? {s1: null, s2: null, s3: null, isP2: false, latestLevel: null};
    const userDoc = allProfileDocs.find((p) => p.userId.toString() === userId);
    const userProfile = userDoc
        ? {...serializeProfile(userDoc, userAuto.isP2), isP2Pool: userAuto.isP2}
        : defaultMobilityProfile(userId, userAuto.isP2);

    // Orientation breakdown across all saved profiles + build live P2 CLASSIQUE pool
    const orientationBreakdown: OrientationBreakdown = {
        classique: 0,
        apprentissage: 0,
        undecided: 0,
        total: allProfileDocs.length,
        p2PoolCount: 0,
    };

    const liveCandidates: LiveCohortCandidate[] = [];
    const majorCounts = new Map<string, number>();
    const minorCounts = new Map<string, number>();

    for (const doc of allProfileDocs) {
        const uid = doc.userId.toString();
        const auto = autoMap.get(uid) ?? {s1: null, s2: null, s3: null, isP2: false, latestLevel: null};
        const prof = serializeProfile(doc, auto.isP2);
        const isInP2Pool = auto.isP2;

        if (prof.orientation === "CLASSIQUE") {
            orientationBreakdown.classique += 1;
        } else if (prof.orientation === "APPRENTISSAGE") {
            orientationBreakdown.apprentissage += 1;
        } else {
            orientationBreakdown.undecided += 1;
        }

        if (prof.majorSlug) {
            majorCounts.set(prof.majorSlug, (majorCounts.get(prof.majorSlug) ?? 0) + 1);
        }
        if (prof.minorSlug) {
            minorCounts.set(prof.minorSlug, (minorCounts.get(prof.minorSlug) ?? 0) + 1);
        }

        // Only current-year P2 CLASSIQUE students with at least 1 wish and a verified/detected score enter the live S5 pool.
        // Never use personal customAverages simulations in the collective Live Pool!
        if (isInP2Pool && prof.orientation === "CLASSIQUE" && prof.wishes.length > 0) {
            const verifiedAverages = {s1: auto.s1, s2: auto.s2, s3: auto.s3};
            const {score} = computeAcademicScore(prof.entryTrack, verifiedAverages);
            if (score !== null) {
                liveCandidates.push({
                    userId: uid,
                    academicScore: score,
                    unexcusedAbsences: prof.unexcusedAbsences,
                    wishes: prof.wishes,
                    hasValidPassport: prof.hasValidPassport,
                    passportExpiry: prof.passportExpiry,
                    financialCapacityEur: prof.financialCapacityEur,
                    medicalOk: prof.medicalOk,
                    englishTest: prof.englishTest,
                    englishScore: prof.englishScore,
                });
            }
        }
    }

    orientationBreakdown.p2PoolCount = liveCandidates.length;

    const liveSim = runLiveCohortSimulation(destinations, liveCandidates, userId);
    const evaluation = evaluateUserMobility(userProfile, userAuto, destinations, liveSim);

    const majorBreakdown: MajorBreakdownItem[] = majors.map((m) => ({
        slug: m.slug,
        name: m.name,
        shortName: m.shortName,
        track: m.track,
        count: majorCounts.get(m.slug) ?? 0,
    }));

    const minorBreakdown: MinorBreakdownItem[] = DEFAULT_MOBILITY_MINORS.map((m) => ({
        slug: m.slug,
        name: m.name,
        count: minorCounts.get(m.slug) ?? 0,
    }));

    return {
        profile: userProfile,
        autoAverages: userAuto,
        destinations,
        majors,
        minors: DEFAULT_MOBILITY_MINORS,
        evaluation,
        liveStats: liveSim.liveStats,
        orientationBreakdown,
        majorBreakdown,
        minorBreakdown,
    };
}
