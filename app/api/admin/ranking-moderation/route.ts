import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { requestAdminCheck } from "@lib/api/request_check";
import { UserSemesterDB } from "@lib/grades/types";
import { UserRankingStatus } from "@lib/user/types";
import { evaluateCohortReliability } from "@lib/stats/reliability";
import { DUPLICATE_STUDENT_NUMBER_REASON, getSharedStudentNumbers } from "@lib/user/duplicateStudentNumbers";
import {
    ConstructGlobalStatisticsDocument,
    UpdateLastGlobalStatistics
} from "@lib/stats/global_statistics";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

const USER_SEMESTERS_COLLECTION = "userSemesters";
const REPORTS_COLLECTION = "rankingReports";

export async function GET(request: NextRequest) {
    return instrumentApiRoute("admin/ranking-moderation/GET", async () => {
        try {
            const isAuthorized = await requestAdminCheck();
            if (!isAuthorized) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const academicYearFilter = searchParams.get("academicYear") || "";
            const filiereFilter = searchParams.get("filiere") || "";

            const client = await clientPromise;
            const db = client.db();

            const semQuery: Record<string, unknown> = {
                average: { $ne: null },
            };
            if (academicYearFilter) semQuery.academicYear = academicYearFilter;
            if (filiereFilter) semQuery.filiere = filiereFilter;

            const [allSemesters, openReports] = await Promise.all([
                db
                    .collection<UserSemesterDB>(USER_SEMESTERS_COLLECTION)
                    .find(semQuery)
                    .sort({ academicYear: -1, semester: -1 })
                    .toArray(),
                db
                    .collection(REPORTS_COLLECTION)
                    .find({ status: "open" })
                    .toArray(),
            ]);

            const reportsByKey = new Map<string, { count: number; reasons: string[] }>();
            for (const r of openReports) {
                const key = `${r.reportedUserId.toString()}::${r.academicYear}::${r.semester}`;
                const existing = reportsByKey.get(key) ?? { count: 0, reasons: [] };
                existing.count++;
                if (r.reason && !existing.reasons.includes(r.reason)) {
                    existing.reasons.push(r.reason);
                }
                reportsByKey.set(key, existing);
            }

            // Fetch user metadata in one query
            const uniqueUserIds = Array.from(
                new Set(allSemesters.map((s) => s.userId.toString()))
            ).map((id) => new ObjectId(id));

            const users = await db
                .collection("users")
                .find(
                    { _id: { $in: uniqueUserIds } },
                    {
                        projection: {
                            _id: 1,
                            firstName: 1,
                            lastName: 1,
                            email: 1,
                            studentNumber: 1,
                            rankingStatus: 1,
                            rankingModerationNote: 1,
                            rankingModeratedAt: 1,
                        },
                    }
                )
                .toArray();

            const userMap = new Map(users.map((u) => [u._id.toString(), u]));
            const sharedStudentNumbers = await getSharedStudentNumbers(users.map((u) => u.studentNumber));
            const moderationMap = new Map<string, UserRankingStatus>();
            for (const u of users) {
                if (u.rankingStatus) {
                    moderationMap.set(u._id.toString(), u.rankingStatus as UserRankingStatus);
                }
            }

            // Group semesters by (academicYear, semester, filiere) to run cohort reliability evaluation
            const cohorts = new Map<string, UserSemesterDB[]>();
            for (const sem of allSemesters) {
                const key = `${sem.academicYear}::${sem.semester}::${sem.filiere}`;
                const list = cohorts.get(key) ?? [];
                list.push(sem);
                cohorts.set(key, list);
            }

            const items: {
                semesterId: string;
                userId: string;
                firstName: string;
                lastName: string;
                email: string;
                studentNumber: string;
                cursus: string;
                filiere: string;
                groupe: string;
                branch: string;
                semester: number;
                academicYear: string;
                average: number;
                reliabilityStatus: string;
                rankingStatus: UserRankingStatus;
                moderationNote: string;
                completionRate: number;
                filledActiveGrades: number;
                totalActiveGrades: number;
                minRequiredGrades: number;
                filledTotalGrades: number;
                totalTemplateGrades: number;
                anomalyScore: number;
                reasons: string[];
                reportCount: number;
                reportReasons: string[];
                duplicateStudentNumber: boolean;
            }[] = [];

            const availableYears = new Set<string>();
            const availableFilieres = new Set<string>();

            for (const [, cohortSemesters] of cohorts) {
                const result = evaluateCohortReliability(cohortSemesters, moderationMap);
                for (const ev of result.evaluations.values()) {
                    const sem = ev.semester;
                    availableYears.add(sem.academicYear);
                    availableFilieres.add(sem.filiere);

                    const u = userMap.get(ev.userId);
                    const reportKey = `${ev.userId}::${sem.academicYear}::${sem.semester}`;
                    const reportInfo = reportsByKey.get(reportKey) ?? { count: 0, reasons: [] };
                    const duplicateStudentNumber = Boolean(
                        u?.studentNumber && sharedStudentNumbers.has(u.studentNumber)
                    );

                    items.push({
                        semesterId: sem._id.toString(),
                        userId: ev.userId,
                        firstName: u?.firstName || "",
                        lastName: u?.lastName || "",
                        email: u?.email || sem.userEmail || "",
                        studentNumber: u?.studentNumber || "",
                        cursus: sem.cursus,
                        filiere: sem.filiere,
                        groupe: sem.groupe,
                        branch: sem.branch || "",
                        semester: sem.semester,
                        academicYear: sem.academicYear,
                        average: sem.average ?? 0,
                        reliabilityStatus: ev.status,
                        rankingStatus: (u?.rankingStatus as UserRankingStatus | undefined) ?? "normal",
                        moderationNote: u?.rankingModerationNote || "",
                        completionRate: ev.completionRate,
                        filledActiveGrades: ev.filledActiveGrades,
                        totalActiveGrades: ev.totalActiveGrades,
                        minRequiredGrades: ev.minRequiredGrades,
                        filledTotalGrades: ev.filledTotalGrades,
                        totalTemplateGrades: ev.totalTemplateGrades,
                        anomalyScore: ev.anomalyScore,
                        reasons: duplicateStudentNumber
                            ? [DUPLICATE_STUDENT_NUMBER_REASON, ...ev.reasons]
                            : ev.reasons,
                        reportCount: reportInfo.count,
                        reportReasons: reportInfo.reasons,
                        duplicateStudentNumber,
                    });
                }
            }

            // Sort: reported/flagged/excluded first, then highest anomaly score, then lowest completion
            items.sort((a, b) => {
                const priority = (x: typeof a) => {
                    if (x.reportCount > 0 || x.duplicateStudentNumber || x.reliabilityStatus === "flagged") return 0;
                    if (x.reliabilityStatus === "excluded") return 1;
                    if (x.reliabilityStatus === "incomplete") return 2;
                    if (x.reliabilityStatus === "verified") return 3;
                    return 4;
                };
                const pDiff = priority(a) - priority(b);
                if (pDiff !== 0) return pDiff;
                if (b.reportCount !== a.reportCount) return b.reportCount - a.reportCount;
                if (b.anomalyScore !== a.anomalyScore) return b.anomalyScore - a.anomalyScore;
                return b.average - a.average;
            });

            const stats = {
                totalEvaluated: items.length,
                flaggedCount: items.filter((i) => i.reliabilityStatus === "flagged").length,
                reportedCount: items.filter((i) => i.reportCount > 0).length,
                excludedCount: items.filter((i) => i.rankingStatus === "excluded").length,
                verifiedCount: items.filter((i) => i.rankingStatus === "verified").length,
                incompleteCount: items.filter((i) => i.reliabilityStatus === "incomplete").length,
            };

            return NextResponse.json({
                success: true,
                items,
                stats,
                filters: {
                    academicYears: Array.from(availableYears).sort((a, b) => b.localeCompare(a)),
                    filieres: Array.from(availableFilieres).sort(),
                },
            });
        } catch (error) {
            console.error("Error fetching ranking moderation data:", error);
            if (error instanceof Error) noticeError(error, { route: "admin/ranking-moderation/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function PUT(request: NextRequest) {
    return instrumentApiRoute("admin/ranking-moderation/PUT", async () => {
        try {
            const isAuthorized = await requestAdminCheck();
            if (!isAuthorized) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const body = await request.json();
            const { userId, rankingStatus, moderationNote } = body as {
                userId?: string;
                rankingStatus?: UserRankingStatus;
                moderationNote?: string;
            };

            if (
                !userId ||
                !ObjectId.isValid(userId) ||
                !rankingStatus ||
                !["normal", "verified", "excluded"].includes(rankingStatus)
            ) {
                return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
            }

            const client = await clientPromise;
            const db = client.db();
            const userObjectId = new ObjectId(userId);

            await db.collection("users").updateOne(
                { _id: userObjectId },
                {
                    $set: {
                        rankingStatus,
                        rankingModerationNote: (moderationNote || "").trim().slice(0, 300),
                        rankingModeratedAt: new Date(),
                    },
                }
            );

            // Mark open reports as resolved once admin takes a decision
            if (rankingStatus === "verified" || rankingStatus === "excluded") {
                await db.collection(REPORTS_COLLECTION).updateMany(
                    { reportedUserId: userObjectId, status: "open" },
                    { $set: { status: "resolved", resolvedAt: new Date(), resolution: rankingStatus } }
                );
            }

            // Recalculate global stats for all semesters belonging to this user
            const userSemesters = await db
                .collection<UserSemesterDB>(USER_SEMESTERS_COLLECTION)
                .find({ userId: userObjectId })
                .toArray();

            const recalculatedTargets = new Set<string>();
            for (const sem of userSemesters) {
                const targets = [
                    { name: sem.filiere, isCursus: false, semester: sem.semester, academicYear: sem.academicYear },
                    { name: sem.cursus, isCursus: true, semester: sem.semester, academicYear: sem.academicYear },
                ];
                for (const target of targets) {
                    const key = `${target.isCursus}:${target.name}:${target.semester}:${target.academicYear}`;
                    if (recalculatedTargets.has(key)) continue;
                    recalculatedTargets.add(key);

                    const doc = await ConstructGlobalStatisticsDocument(target);
                    if (doc) {
                        await UpdateLastGlobalStatistics(target, doc);
                    }
                }
            }

            return NextResponse.json({
                success: true,
                recalculatedCount: recalculatedTargets.size,
            });
        } catch (error) {
            console.error("Error updating user ranking status:", error);
            if (error instanceof Error) noticeError(error, { route: "admin/ranking-moderation/PUT" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function POST(request: NextRequest) {
    return instrumentApiRoute("admin/ranking-moderation/POST", async () => {
        try {
            const isAuthorized = await requestAdminCheck();
            if (!isAuthorized) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const body = await request.json().catch(() => ({}));
            const { action } = body as { action?: string };

            if (action !== "recalculate") {
                return NextResponse.json({ error: "Action inconnue" }, { status: 400 });
            }

            const client = await clientPromise;
            const db = client.db();

            const distinctCombos = await db
                .collection<UserSemesterDB>(USER_SEMESTERS_COLLECTION)
                .aggregate<{
                    _id: {
                        cursus: string;
                        filiere: string;
                        semester: number;
                        academicYear: string;
                    };
                }>([
                    { $match: { average: { $ne: null } } },
                    {
                        $group: {
                            _id: {
                                cursus: "$cursus",
                                filiere: "$filiere",
                                semester: "$semester",
                                academicYear: "$academicYear",
                            },
                        },
                    },
                ])
                .toArray();

            const processed = new Set<string>();
            let updatedCount = 0;

            for (const combo of distinctCombos) {
                const { cursus, filiere, semester, academicYear } = combo._id;
                const targets = [
                    { name: filiere, isCursus: false, semester, academicYear },
                    { name: cursus, isCursus: true, semester, academicYear },
                ];

                for (const target of targets) {
                    const key = `${target.isCursus}:${target.name}:${target.semester}:${target.academicYear}`;
                    if (processed.has(key)) continue;
                    processed.add(key);

                    const doc = await ConstructGlobalStatisticsDocument(target);
                    if (doc) {
                        await UpdateLastGlobalStatistics(target, doc);
                        updatedCount++;
                    }
                }
            }

            return NextResponse.json({
                success: true,
                updatedCount,
            });
        } catch (error) {
            console.error("Error recalculating all global stats:", error);
            if (error instanceof Error) noticeError(error, { route: "admin/ranking-moderation/POST" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
