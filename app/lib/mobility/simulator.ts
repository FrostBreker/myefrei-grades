import {
    AutoDetectedAverages,
    DestinationEligibilityResult,
    DestinationEvaluation,
    DestinationLiveStats,
    MobilityDestination,
    MobilityEntryTrack,
    MobilityProbabilityLevel,
    MobilityProfile,
    MobilityUserEvaluation,
} from "@lib/mobility/types";

export const ESTIMATED_PROMO_SIZE = 360;

export function resolveEffectiveAverages(
    profile: Pick<MobilityProfile, "customAverages">,
    auto: Pick<AutoDetectedAverages, "s1" | "s2" | "s3">
): { s1: number | null; s2: number | null; s3: number | null } {
    return {
        s1: profile.customAverages.s1 ?? auto.s1 ?? null,
        s2: profile.customAverages.s2 ?? auto.s2 ?? null,
        s3: profile.customAverages.s3 ?? auto.s3 ?? null,
    };
}

export function computeAcademicScore(
    entryTrack: MobilityEntryTrack,
    averages: { s1: number | null; s2: number | null; s3: number | null }
): { score: number | null; usedSemesters: ("S1" | "S2" | "S3")[] } {
    const entries: { key: "S1" | "S2" | "S3"; val: number | null }[] =
        entryTrack === "P1"
            ? [
                {key: "S1", val: averages.s1},
                {key: "S2", val: averages.s2},
                {key: "S3", val: averages.s3},
            ]
            : entryTrack === "P1D"
                ? [
                    {key: "S2", val: averages.s2},
                    {key: "S3", val: averages.s3},
                ]
                : [{key: "S3", val: averages.s3}];

    const valid = entries.filter((e): e is { key: "S1" | "S2" | "S3"; val: number } =>
        e.val !== null && Number.isFinite(e.val)
    );

    if (valid.length === 0) {
        return {score: null, usedSemesters: []};
    }

    const sum = valid.reduce((acc, item) => acc + item.val, 0);
    return {
        score: Math.round((sum / valid.length) * 100) / 100,
        usedSemesters: valid.map((v) => v.key),
    };
}

function parseEnglishThresholds(requirement: string): {
    isRequired: boolean;
    isHighLevel: boolean;
    acceptedTests: ("TOEIC" | "IELTS" | "TOEFL")[];
    thresholds: Partial<Record<"TOEIC" | "IELTS" | "TOEFL", number>>;
} {
    const text = requirement || "";
    const thresholds: Partial<Record<"TOEIC" | "IELTS" | "TOEFL", number>> = {};

    const toeicMatch = text.match(/toeic[^0-9]{0,12}(\d{3})/i);
    if (toeicMatch) thresholds.TOEIC = Number(toeicMatch[1]);

    const ieltsMatch = text.match(/ielts[^0-9]{0,12}(\d(?:[.,]\d)?)/i);
    if (ieltsMatch) thresholds.IELTS = Number(ieltsMatch[1].replace(",", "."));

    const toeflMatch = text.match(/toefl[^0-9]{0,12}(\d{2,3})/i);
    if (toeflMatch) thresholds.TOEFL = Number(toeflMatch[1]);

    const acceptedTests: ("TOEIC" | "IELTS" | "TOEFL")[] = [];
    if (/toeic/i.test(text)) acceptedTests.push("TOEIC");
    if (/ielts/i.test(text)) acceptedTests.push("IELTS");
    if (/toefl/i.test(text)) acceptedTests.push("TOEFL");

    const hasExplicitThreshold = Object.keys(thresholds).length > 0;
    const isRequired = hasExplicitThreshold || /requis|obligatoire|exig[eé]|minimum/i.test(text);
    const isHighLevel = /[eé]lev[eé]|c1/i.test(text);

    return {isRequired, isHighLevel, acceptedTests, thresholds};
}

export function checkDestinationEligibility(
    dest: MobilityDestination,
    profile: Pick<
        MobilityProfile,
        "hasValidPassport" | "passportExpiry" | "financialCapacityEur" | "medicalOk"
    > &
        Partial<Pick<MobilityProfile, "englishTest" | "englishScore">>
): DestinationEligibilityResult {
    const blockingReasons: string[] = [];
    const warningReasons: string[] = [];

    if (!dest.isOpen) {
        blockingReasons.push("Destination fermée pour cette promotion");
    }

    // Passport check
    if (!profile.hasValidPassport) {
        if (dest.isEU) {
            warningReasons.push("Sans passeport valide : accès restreint UE (carte d'identité requise)");
        } else {
            blockingReasons.push("Passeport valide obligatoire hors UE");
        }
    } else if (profile.passportExpiry && dest.minPassportExpiry) {
        if (profile.passportExpiry < dest.minPassportExpiry) {
            const formattedMin = new Date(`${dest.minPassportExpiry}T00:00:00Z`).toLocaleDateString("fr-FR");
            warningReasons.push(`Passeport à renouveler (validité min. ${formattedMin})`);
        }
    }

    // Financial proof check (only checked when user entered a budget/capacity)
    if (
        dest.financialProofEur > 0 &&
        profile.financialCapacityEur !== null &&
        profile.financialCapacityEur !== undefined
    ) {
        if (profile.financialCapacityEur < dest.financialProofEur) {
            blockingReasons.push(
                `Justificatif financier visa requis : ${dest.financialProofEur.toLocaleString("fr-FR")} €`
            );
        }
    }

    // Medical exam check
    if (dest.medicalExamRequired && !profile.medicalOk) {
        blockingReasons.push("Visite médicale éliminatoire requise");
    }

    // English test & score check
    if (dest.englishRequirement) {
        const {isRequired, isHighLevel, acceptedTests, thresholds} = parseEnglishThresholds(
            dest.englishRequirement
        );
        const test = profile.englishTest ?? "NONE";
        const score =
            typeof profile.englishScore === "number" && Number.isFinite(profile.englishScore)
                ? profile.englishScore
                : null;

        const defaultMinByTest: Record<"TOEIC" | "IELTS" | "TOEFL", number> = isHighLevel
            ? {TOEIC: 850, IELTS: 6.5, TOEFL: 85}
            : {TOEIC: 785, IELTS: 6.0, TOEFL: 72};

        if (isRequired) {
            if (test === "NONE" || score === null) {
                warningReasons.push(`Score anglais requis (${dest.englishRequirement}) — non renseigné`);
            } else {
                if (acceptedTests.length > 0 && !acceptedTests.includes(test)) {
                    warningReasons.push(
                        `Test ${test} potentiellement non accepté (requis : ${acceptedTests.join(" / ")})`
                    );
                }
                const requiredMin = thresholds[test] ?? defaultMinByTest[test];
                if (score < requiredMin) {
                    blockingReasons.push(
                        `Score ${test} insuffisant (${score} < ${requiredMin} requis)`
                    );
                }
            }
        } else if (test !== "NONE" && score !== null) {
            const b2Min: Record<"TOEIC" | "IELTS" | "TOEFL", number> = {
                TOEIC: 785,
                IELTS: 5.5,
                TOEFL: 72,
            };
            if (score < b2Min[test]) {
                warningReasons.push(
                    `Score ${test} (${score}) inférieur au niveau B2 recommandé (${b2Min[test]})`
                );
            }
        }
    }

    if (blockingReasons.length > 0) {
        return {status: "ineligible", reasons: [...blockingReasons, ...warningReasons]};
    }
    if (warningReasons.length > 0) {
        return {status: "warning", reasons: warningReasons};
    }
    return {status: "eligible", reasons: []};
}

/**
 * Piecewise calibration based on EFREI Promo 2029 benchmarks (~360 ranked students):
 *  - M >= 14.5       => Rank 1..40   (Top 10%)
 *  - 13.0 <= M < 14.5 => Rank 41..110 (Top 10-30%)
 *  - 11.5 <= M < 13.0 => Rank 111..230 (Mid promo)
 *  - M < 11.5        => Rank 231..360 (Lower promo)
 */
export function estimatePromoRank(score: number | null, promoSize = ESTIMATED_PROMO_SIZE): number | null {
    if (score === null || !Number.isFinite(score)) return null;

    let rawRank: number;
    if (score >= 14.5) {
        const ratio = Math.min(1, Math.max(0, (score - 14.5) / 3.5));
        rawRank = Math.round(40 - ratio * 39);
    } else if (score >= 13.0) {
        const ratio = (score - 13.0) / 1.5;
        rawRank = Math.round(110 - ratio * 69);
    } else if (score >= 11.5) {
        const ratio = (score - 11.5) / 1.5;
        rawRank = Math.round(230 - ratio * 119);
    } else {
        const ratio = Math.min(1, Math.max(0, (11.5 - score) / 3.5));
        rawRank = Math.round(231 + ratio * 129);
    }

    const scaled = Math.round((rawRank / 360) * promoSize);
    return Math.max(1, Math.min(promoSize, scaled));
}

export function estimateDestinationProbability(
    dest: MobilityDestination,
    estimatedRank: number | null,
    score: number | null,
    wishIndex: number | null,
    eligibility: DestinationEligibilityResult
): { level: MobilityProbabilityLevel; percent: number; explanation: string } {
    if (eligibility.status === "ineligible") {
        return {
            level: "ineligible",
            percent: 0,
            explanation: eligibility.reasons[0] || "Conditions non remplies",
        };
    }

    if (estimatedRank === null || score === null) {
        return {
            level: "moyenne",
            percent: 50,
            explanation: "Renseigne au moins une moyenne (S1/S2/S3) pour estimer tes chances",
        };
    }

    let percent = 50;
    let explanation = "";

    // Selectivity-calibrated model (factoring in Toronto closure shift for 2026-2027)
    if (dest.selectivity === "tres_haute") {
        // Chine (Nankin) / Malaisie (KL)
        if (estimatedRank <= 100 && score >= 13.2) {
            percent = Math.min(95, Math.round(85 + ((100 - estimatedRank) / 100) * 10));
            explanation = "Excellent dossier pour cette destination très sélective";
        } else if (estimatedRank <= 160) {
            const ratio = (160 - estimatedRank) / 60;
            percent = Math.round(20 + ratio * 55);
            explanation = "Zone de concurrence serrée — place-la en vœu 1 ou 2";
        } else {
            percent = Math.max(3, Math.round(12 - ((estimatedRank - 160) / 200) * 10));
            explanation = "Très sélective (moy. 2029 > 14,4) — chances très faibles à ce rang";
        }
    } else if (dest.selectivity === "haute") {
        // Canada (Montréal) — impacted by Toronto closure (+40 candidates)
        if (estimatedRank <= 165 && score >= 12.2) {
            percent = Math.min(94, Math.round(80 + ((165 - estimatedRank) / 165) * 14));
            explanation = "Bon positionnement malgré le report des candidats de Toronto";
        } else if (estimatedRank <= 240) {
            const ratio = (240 - estimatedRank) / 75;
            percent = Math.round(25 + ratio * 50);
            explanation = "Concurrence renforcée en 2027 (fermeture de Toronto)";
        } else {
            percent = Math.max(8, Math.round(20 - ((estimatedRank - 240) / 120) * 12));
            explanation = "Chute forte des chances après le rang 240";
        }
    } else if (dest.selectivity === "moyenne") {
        // Inde, Hongrie, Pologne ("tampons" qui saturent plus vite sans Toronto)
        if (estimatedRank <= 220) {
            percent = Math.min(95, Math.round(78 + ((220 - estimatedRank) / 220) * 17));
            explanation = "Très bien positionné dans le quota cible";
        } else if (estimatedRank <= 300) {
            const ratio = (300 - estimatedRank) / 80;
            percent = Math.round(45 + ratio * 30);
            explanation = "Accessible mais risque de saturation plus rapide sans Toronto";
        } else {
            percent = 35;
            explanation = "Possible selon l'ordre des vœux et les désistements";
        }
    } else {
        // Accessible: Afrique du Sud, Rép. Tchèque, USA, Angleterre
        if (dest.slug === "usa-irvine" || dest.slug === "uk-stoke" || dest.slug === "czech-ostrava") {
            percent = wishIndex !== null && wishIndex <= 2 ? 93 : 88;
            explanation =
                dest.financialProofEur > 0
                    ? `Très accessible sous réserve du justificatif financier (${dest.financialProofEur.toLocaleString("fr-FR")} €)`
                    : "Destination très accessible quel que soit le rang";
        } else {
            percent = estimatedRank <= 280 ? 85 : 65;
            explanation = "Accessible, quota atteint en 2029";
        }
    }

    // Small penalty if passport needs renewal warning
    if (eligibility.status === "warning") {
        percent = Math.max(10, percent - 10);
    }

    // Priority adjustment if placed very low in wish list
    if (wishIndex !== null && wishIndex >= 4 && dest.selectivity !== "accessible") {
        percent = Math.max(5, percent - 12);
    }

    let level: MobilityProbabilityLevel;
    if (percent >= 70) {
        level = "elevee";
    } else if (percent >= 40) {
        level = "moyenne";
    } else {
        level = "faible";
    }

    return {level, percent, explanation};
}

export interface LiveCohortCandidate {
    userId: string;
    academicScore: number;
    unexcusedAbsences: number;
    wishes: string[];
    hasValidPassport: boolean;
    passportExpiry: string | null;
    financialCapacityEur: number | null;
    medicalOk: boolean;
    englishTest?: MobilityProfile["englishTest"];
    englishScore?: number | null;
}

export interface LiveCohortSimulationResult {
    assignments: Map<string, { slug: string; wishIndex: number }>;
    rankByUserId: Map<string, number>;
    liveStats: Record<string, DestinationLiveStats>;
    poolSize: number;
}

/**
 * Runs the 3-step EFREI Jury Allocation Algorithm on the live P2 CLASSIQUE cohort:
 *  Step 1: Check strict eligibility per wish
 *  Step 2: Sequential merit allocation (S_acad desc, unexcusedAbsences asc)
 *  Step 3: Minimum quota balancing (only when cohort size >= 40 so small pools aren't distorted)
 */
export function runLiveCohortSimulation(
    destinations: MobilityDestination[],
    candidates: LiveCohortCandidate[],
    currentUserId?: string
): LiveCohortSimulationResult {
    const destMap = new Map<string, MobilityDestination>();
    for (const d of destinations) {
        destMap.set(d.slug, d);
    }

    // Sort candidates by academicScore DESC, then unexcusedAbsences ASC
    const sorted = [...candidates].sort((a, b) => {
        if (b.academicScore !== a.academicScore) {
            return b.academicScore - a.academicScore;
        }
        return a.unexcusedAbsences - b.unexcusedAbsences;
    });

    const rankByUserId = new Map<string, number>();
    sorted.forEach((c, idx) => rankByUserId.set(c.userId, idx + 1));

    // Demand counters per destination (100% anonymous aggregates)
    const firstChoiceCounts = new Map<string, number>();
    const top3Counts = new Map<string, number>();
    const totalWishCounts = new Map<string, number>();
    const applicantScores = new Map<string, { userId: string; score: number }[]>();

    for (const d of destinations) {
        firstChoiceCounts.set(d.slug, 0);
        top3Counts.set(d.slug, 0);
        totalWishCounts.set(d.slug, 0);
        applicantScores.set(d.slug, []);
    }

    for (const c of sorted) {
        c.wishes.forEach((slug, idx) => {
            if (!destMap.has(slug)) return;
            totalWishCounts.set(slug, (totalWishCounts.get(slug) ?? 0) + 1);
            if (idx === 0) {
                firstChoiceCounts.set(slug, (firstChoiceCounts.get(slug) ?? 0) + 1);
            }
            if (idx < 3) {
                top3Counts.set(slug, (top3Counts.get(slug) ?? 0) + 1);
            }
            applicantScores.get(slug)?.push({userId: c.userId, score: c.academicScore});
        });
    }

    // Step 1 & Step 2: Sequential merit allocation
    const occupied = new Map<string, string[]>(); // slug -> list of assigned userIds (in merit order)
    for (const d of destinations) {
        occupied.set(d.slug, []);
    }
    const assignments = new Map<string, { slug: string; wishIndex: number }>();

    for (const c of sorted) {
        for (let idx = 0; idx < c.wishes.length; idx++) {
            const slug = c.wishes[idx];
            const dest = destMap.get(slug);
            if (!dest || !dest.isOpen) continue;

            const eligibility = checkDestinationEligibility(dest, c);
            if (eligibility.status === "ineligible") continue;

            const currentSeatList = occupied.get(slug) ?? [];
            if (currentSeatList.length < dest.quotaMax) {
                currentSeatList.push(c.userId);
                occupied.set(slug, currentSeatList);
                assignments.set(c.userId, {slug, wishIndex: idx});
                break;
            }
        }
    }

    // Step 3: Minimum quota balancing (only active once cohort has enough students)
    if (sorted.length >= 40) {
        for (const dest of destinations) {
            if (!dest.isOpen || dest.quotaMin <= 0) continue;
            const seatList = occupied.get(dest.slug) ?? [];
            if (seatList.length >= dest.quotaMin) continue;

            // Walk from lowest-ranked candidates upwards
            for (let i = sorted.length - 1; i >= 0 && seatList.length < dest.quotaMin; i--) {
                const c = sorted[i];
                const wishIdx = c.wishes.indexOf(dest.slug);
                if (wishIdx === -1) continue;

                const currentAssign = assignments.get(c.userId);
                if (currentAssign?.slug === dest.slug) continue;

                const eligibility = checkDestinationEligibility(dest, c);
                if (eligibility.status === "ineligible") continue;

                // Only move from a destination that stays above its own quotaMin
                if (currentAssign) {
                    const prevDest = destMap.get(currentAssign.slug);
                    const prevSeats = occupied.get(currentAssign.slug) ?? [];
                    if (prevDest && prevSeats.length <= prevDest.quotaMin) {
                        continue;
                    }
                    const removeIdx = prevSeats.indexOf(c.userId);
                    if (removeIdx !== -1) prevSeats.splice(removeIdx, 1);
                }

                seatList.push(c.userId);
                assignments.set(c.userId, {slug: dest.slug, wishIndex: wishIdx});
            }
        }
    }

    // Build anonymous liveStats per destination
    const liveStats: Record<string, DestinationLiveStats> = {};
    const scoreByUserId = new Map<string, number>();
    sorted.forEach((c) => scoreByUserId.set(c.userId, c.academicScore));

    for (const d of destinations) {
        const applicants = applicantScores.get(d.slug) ?? [];
        const avgApplicantScore =
            applicants.length > 0
                ? Math.round((applicants.reduce((acc, a) => acc + a.score, 0) / applicants.length) * 100) / 100
                : null;

        const seats = occupied.get(d.slug) ?? [];
        let cutoffScore: number | null = null;
        if (seats.length > 0) {
            const seatScores = seats
                .map((uid) => scoreByUserId.get(uid))
                .filter((s): s is number => s !== undefined);
            if (seatScores.length > 0) {
                cutoffScore = Math.min(...seatScores);
            }
        }

        let userQueueRank: number | null = null;
        if (currentUserId) {
            const idx = applicants.findIndex((a) => a.userId === currentUserId);
            if (idx !== -1) {
                userQueueRank = idx + 1;
            }
        }

        liveStats[d.slug] = {
            slug: d.slug,
            firstChoiceCount: firstChoiceCounts.get(d.slug) ?? 0,
            top3Count: top3Counts.get(d.slug) ?? 0,
            totalWishCount: totalWishCounts.get(d.slug) ?? 0,
            avgApplicantScore,
            cutoffScore,
            filledSeats: seats.length,
            userQueueRank,
        };
    }

    return {
        assignments,
        rankByUserId,
        liveStats,
        poolSize: sorted.length,
    };
}

export function evaluateUserMobility(
    profile: MobilityProfile,
    autoAverages: AutoDetectedAverages,
    destinations: MobilityDestination[],
    liveSim: LiveCohortSimulationResult
): MobilityUserEvaluation {
    const effectiveAverages = resolveEffectiveAverages(profile, autoAverages);
    const {score: academicScore, usedSemesters} = computeAcademicScore(
        profile.entryTrack,
        effectiveAverages
    );
    const estimatedPromoRank = estimatePromoRank(academicScore, ESTIMATED_PROMO_SIZE);
    const estimatedTopPercent =
        estimatedPromoRank !== null
            ? Math.max(1, Math.round((estimatedPromoRank / ESTIMATED_PROMO_SIZE) * 100))
            : null;

    const destinationsEval: Record<string, DestinationEvaluation> = {};
    for (const dest of destinations) {
        const wishIdx = profile.wishes.indexOf(dest.slug);
        const eligibility = checkDestinationEligibility(dest, profile);
        const probability = estimateDestinationProbability(
            dest,
            estimatedPromoRank,
            academicScore,
            wishIdx === -1 ? null : wishIdx,
            eligibility
        );

        destinationsEval[dest.slug] = {
            slug: dest.slug,
            eligibility,
            probability,
            wishIndex: wishIdx === -1 ? null : wishIdx,
        };
    }

    // Predictive best wish: first eligible wish with probability >= 55%, else highest-probability eligible wish
    let predictedBestSlug: string | null = null;
    let predictedBestWishIndex: number | null = null;
    for (let i = 0; i < profile.wishes.length; i++) {
        const slug = profile.wishes[i];
        const ev = destinationsEval[slug];
        if (!ev || ev.eligibility.status === "ineligible") continue;
        if (ev.probability.percent >= 55) {
            predictedBestSlug = slug;
            predictedBestWishIndex = i;
            break;
        }
    }
    if (!predictedBestSlug && profile.wishes.length > 0) {
        let bestPercent = -1;
        profile.wishes.forEach((slug, i) => {
            const ev = destinationsEval[slug];
            if (ev && ev.eligibility.status !== "ineligible" && ev.probability.percent > bestPercent) {
                bestPercent = ev.probability.percent;
                predictedBestSlug = slug;
                predictedBestWishIndex = i;
            }
        });
    }

    const liveAssign = liveSim.assignments.get(profile.userId);
    const livePoolRank = liveSim.rankByUserId.get(profile.userId) ?? null;

    return {
        academicScore,
        usedSemesters,
        effectiveAverages,
        estimatedPromoRank,
        estimatedPromoSize: ESTIMATED_PROMO_SIZE,
        estimatedTopPercent,
        predictedBestSlug,
        predictedBestWishIndex,
        livePoolRank,
        livePoolSize: liveSim.poolSize,
        liveAssignedSlug: liveAssign?.slug ?? null,
        liveAssignedWishIndex: liveAssign?.wishIndex ?? null,
        destinations: destinationsEval,
    };
}
