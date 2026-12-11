import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { canModeratePromo, getGovernanceContext } from "@lib/governance/permissions";
import { logGovernanceAction } from "@lib/governance/auditService";
import { Cursus, UserSemesterDB } from "@lib/grades/types";
import { UserRankingStatus } from "@lib/user/types";
import { evaluateCohortReliability } from "@lib/stats/reliability";
import { DUPLICATE_STUDENT_NUMBER_REASON, getSharedStudentNumbers } from "@lib/user/duplicateStudentNumbers";
import {
    ConstructGlobalStatisticsDocument,
    UpdateLastGlobalStatistics,
} from "@lib/stats/global_statistics";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

const USER_SEMESTERS_COLLECTION = "userSemesters";
const REPORTS_COLLECTION = "rankingReports";

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/moderation/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.isPromoLeadAny) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const academicYear = searchParams.get("academicYear") || "";
            const cursus = (searchParams.get("cursus") || "") as Cursus | "";
            const filiere = searchParams.get("filiere") || "";

            // Enforce scope for non-admin Promo Leads
            if (!ctx.isAdmin) {
                if (!academicYear || !cursus || !filiere) {
                    // Default to first promo scope
                    const first = ctx.promoScopes[0];
                    if (!first) {
                        return NextResponse.json({ success: true, items: [], summary: { total: 0, flagged: 0, reported: 0, excluded: 0, verified: 0 } });
                    }
                    return NextResponse.json(
                        { error: "academicYear, cursus et filiere requis" },
                        { status: 400 }
                    );
                }
                if (!canModeratePromo(ctx, { academicYear, cursus, filiere })) {
                    return NextResponse.json(
                        { error: "Vous n'êtes pas Chef de promo sur cette promotion" },
                        { status: 403 }
                    );
                }
            }

            const client = await clientPromise;
            const db = client.db();

            const semQuery: Record<string, unknown> = { average: { $ne: null } };
            if (academicYear) semQuery.academicYear = academicYear;
            if (cursus) semQuery.cursus = cursus;
            if (filiere) semQuery.filiere = filiere;

            const reportQuery: Record<string, unknown> = { status: "open" };
            if (academicYear) reportQuery.academicYear = academicYear;
            if (filiere) reportQuery.filiere = filiere;

            const [allSemesters, openReports] = await Promise.all([
                db
                    .collection<UserSemesterDB>(USER_SEMESTERS_COLLECTION)
                    .find(semQuery)
                    .sort({ academicYear: -1, semester: -1 })
                    .toArray(),
                db.collection(REPORTS_COLLECTION).find(reportQuery).toArray(),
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

            const uniqueUserIds = Array.from(
                new Set(allSemesters.map((s) => s.userId.toString()))
            ).map((id) => new ObjectId(id));

            const users =
                uniqueUserIds.length > 0
                    ? await db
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
                                      nameInStats: 1,
                                      rankingStatus: 1,
                                      rankingModerationNote: 1,
                                      rankingModeratedAt: 1,
                                  },
                              }
                          )
                          .toArray()
                    : [];

            const userMap = new Map(users.map((u) => [u._id.toString(), u]));
            const sharedStudentNumbers = await getSharedStudentNumbers(users.map((u) => u.studentNumber));
            const moderationMap = new Map<string, UserRankingStatus>();
            for (const u of users) {
                if (u.rankingStatus) {
                    moderationMap.set(u._id.toString(), u.rankingStatus as UserRankingStatus);
                }
            }

            const cohorts = new Map<string, UserSemesterDB[]>();
            for (const sem of allSemesters) {
                const key = `${sem.academicYear}::${sem.semester}::${sem.filiere}`;
                const list = cohorts.get(key) ?? [];
                list.push(sem);
                cohorts.set(key, list);
            }

            const allEvaluatedItems: {
                semesterId: string;
                userId: string;
                firstName: string;
                lastName: string;
                email: string;
                studentNumber: string;
                nameInStats: boolean;
                cursus: string;
                filiere: string;
                groupe: string;
                semester: number;
                academicYear: string;
                average: number;
                reliabilityStatus: string;
                rankingStatus: UserRankingStatus;
                moderationNote: string;
                completionRate: number;
                anomalyScore: number;
                filledActiveGrades: number;
                totalActiveGrades: number;
                minRequiredGrades: number;
                flags: string[];
                openReportsCount: number;
                reportReasons: string[];
                duplicateStudentNumber: boolean;
            }[] = [];

            for (const cohortSemesters of cohorts.values()) {
                const reliabilityResult = evaluateCohortReliability(cohortSemesters, moderationMap);
                for (const ev of reliabilityResult.evaluations.values()) {
                    const sem = ev.semester;
                    const userIdStr = ev.userId;
                    const user = userMap.get(userIdStr);

                    const reportKey = `${userIdStr}::${sem.academicYear}::${sem.semester}`;
                    const rep = reportsByKey.get(reportKey);
                    const duplicateStudentNumber = Boolean(
                        user?.studentNumber && sharedStudentNumbers.has(user.studentNumber)
                    );

                    allEvaluatedItems.push({
                        semesterId: sem._id.toString(),
                        userId: userIdStr,
                        firstName: user?.firstName || "",
                        lastName: user?.lastName || "",
                        email: user?.email || sem.userEmail,
                        studentNumber: user?.studentNumber || "",
                        nameInStats: Boolean(user?.nameInStats),
                        cursus: sem.cursus,
                        filiere: sem.filiere,
                        groupe: sem.groupe,
                        semester: sem.semester,
                        academicYear: sem.academicYear,
                        average: sem.average ?? 0,
                        reliabilityStatus: ev.status,
                        rankingStatus: (user?.rankingStatus as UserRankingStatus) || "normal",
                        moderationNote: user?.rankingModerationNote || "",
                        completionRate: Math.round(ev.completionRate),
                        anomalyScore: ev.anomalyScore,
                        filledActiveGrades: ev.filledActiveGrades,
                        totalActiveGrades: ev.totalActiveGrades,
                        minRequiredGrades: ev.minRequiredGrades,
                        flags: duplicateStudentNumber
                            ? [DUPLICATE_STUDENT_NUMBER_REASON, ...ev.reasons]
                            : ev.reasons,
                        openReportsCount: rep?.count ?? 0,
                        reportReasons: rep?.reasons ?? [],
                        duplicateStudentNumber,
                    });
                }
            }

            const summary = {
                total: allEvaluatedItems.length,
                eligible: allEvaluatedItems.filter(
                    (i) => i.reliabilityStatus === "eligible" || i.reliabilityStatus === "verified"
                ).length,
                incomplete: allEvaluatedItems.filter((i) => i.reliabilityStatus === "incomplete").length,
                flagged: allEvaluatedItems.filter((i) => i.reliabilityStatus === "flagged").length,
                reported: allEvaluatedItems.filter((i) => i.openReportsCount > 0).length,
                duplicateStudentNumber: allEvaluatedItems.filter((i) => i.duplicateStudentNumber).length,
                excluded: allEvaluatedItems.filter((i) => i.rankingStatus === "excluded").length,
                verified: allEvaluatedItems.filter((i) => i.rankingStatus === "verified").length,
            };

            // Privacy-First Mode:
            // Non-admin delegates MUST NOT see PII/averages of healthy eligible/incomplete students.
            // Only expose profiles that are reported, flagged, excluded, or verified.
            const visibleItems = ctx.isAdmin
                ? allEvaluatedItems
                : allEvaluatedItems.filter(
                      (item) =>
                          item.openReportsCount > 0 ||
                          item.duplicateStudentNumber ||
                          item.reliabilityStatus === "flagged" ||
                          item.rankingStatus === "excluded" ||
                          item.rankingStatus === "verified"
                  );

            // Sort reported & flagged first
            visibleItems.sort((a, b) => {
                const scoreA =
                    (a.openReportsCount > 0 || a.duplicateStudentNumber ? 100 : 0) +
                    (a.reliabilityStatus === "flagged" ? 60 : 0) +
                    (a.rankingStatus === "excluded" ? 20 : 0);
                const scoreB =
                    (b.openReportsCount > 0 || b.duplicateStudentNumber ? 100 : 0) +
                    (b.reliabilityStatus === "flagged" ? 60 : 0) +
                    (b.rankingStatus === "excluded" ? 20 : 0);
                if (scoreB !== scoreA) return scoreB - scoreA;
                if (b.anomalyScore !== a.anomalyScore) return b.anomalyScore - a.anomalyScore;
                return b.average - a.average;
            });

            return NextResponse.json({
                success: true,
                items: visibleItems,
                summary,
                privacyRestricted: !ctx.isAdmin,
            });
        } catch (error) {
            console.error("Error in governance/moderation GET:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/moderation/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function PATCH(request: NextRequest) {
    return instrumentApiRoute("governance/moderation/PATCH", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.isPromoLeadAny) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const body = await request.json();
            const { userId, rankingStatus, moderationNote, scope } = body as {
                userId?: string;
                rankingStatus?: UserRankingStatus;
                moderationNote?: string;
                scope?: { academicYear: string; cursus: Cursus; filiere: string };
            };

            if (
                !userId ||
                !ObjectId.isValid(userId) ||
                !rankingStatus ||
                !["normal", "verified", "excluded"].includes(rankingStatus) ||
                !scope?.academicYear ||
                !scope?.cursus ||
                !scope?.filiere
            ) {
                return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
            }

            if (!canModeratePromo(ctx, scope)) {
                return NextResponse.json(
                    { error: "Permissions insuffisantes sur cette promotion" },
                    { status: 403 }
                );
            }

            const client = await clientPromise;
            const db = client.db();
            const userObjectId = new ObjectId(userId);

            // Verify target student actually belongs to this promo
            const studentInPromo = await db
                .collection<UserSemesterDB>(USER_SEMESTERS_COLLECTION)
                .findOne({
                    userId: userObjectId,
                    academicYear: scope.academicYear,
                    cursus: scope.cursus,
                    filiere: scope.filiere,
                });

            if (!studentInPromo && !ctx.isAdmin) {
                return NextResponse.json(
                    { error: "Cet étudiant n'appartient pas à votre promotion" },
                    { status: 403 }
                );
            }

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

            if (rankingStatus === "verified" || rankingStatus === "excluded") {
                await db.collection(REPORTS_COLLECTION).updateMany(
                    {
                        reportedUserId: userObjectId,
                        academicYear: scope.academicYear,
                        filiere: scope.filiere,
                        status: "open",
                    },
                    {
                        $set: {
                            status: "resolved",
                            resolvedAt: new Date(),
                            resolution: rankingStatus,
                            resolvedBy: ctx.userEmail,
                        },
                    }
                );
            }

            // Recalculate global stats for semesters of this student in this promo
            const promoSemesters = await db
                .collection<UserSemesterDB>(USER_SEMESTERS_COLLECTION)
                .find({
                    userId: userObjectId,
                    academicYear: scope.academicYear,
                    filiere: scope.filiere,
                })
                .toArray();

            const recalculated = new Set<string>();
            for (const sem of promoSemesters) {
                const targets = [
                    { name: sem.filiere, isCursus: false, semester: sem.semester, academicYear: sem.academicYear },
                    { name: sem.cursus, isCursus: true, semester: sem.semester, academicYear: sem.academicYear },
                ];
                for (const target of targets) {
                    const key = `${target.isCursus}:${target.name}:${target.semester}:${target.academicYear}`;
                    if (recalculated.has(key)) continue;
                    recalculated.add(key);
                    const doc = await ConstructGlobalStatisticsDocument(target);
                    if (doc) await UpdateLastGlobalStatistics(target, doc);
                }
            }

            await logGovernanceAction({
                actorId: ctx.userId,
                actorEmail: ctx.userEmail,
                action: "ranking_moderated",
                scope,
                targetId: userId,
                summary: `Statut classement mis à "${rankingStatus}" pour l'étudiant ${studentInPromo?.userEmail || userId}`,
                metadata: { rankingStatus, moderationNote },
            });

            return NextResponse.json({ success: true, recalculatedCount: recalculated.size });
        } catch (error) {
            console.error("Error in governance/moderation PATCH:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/moderation/PATCH" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
