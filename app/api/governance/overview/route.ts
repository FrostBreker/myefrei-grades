import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import {
    getDelegateHubPromoScopes,
    getGovernanceContext,
    isPromoLeadFor,
    matchesPromoScope,
} from "@lib/governance/permissions";
import { DelegateRoleDB, PromoScope } from "@lib/governance/types";
import { AcademicYearTemplateDB, Cursus, UserSemesterDB } from "@lib/grades/types";
import { resolveGradeEntryValue } from "@lib/grades/utils";
import { ACTIVE_GRADE_MIN_RATIO, evaluateCohortReliability, getUserModerationMap } from "@lib/stats/reliability";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/overview/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const reqYear = searchParams.get("academicYear") || "";
            const reqCursus = (searchParams.get("cursus") || "") as Cursus | "";
            const reqFiliere = searchParams.get("filiere") || "";
            const semesterNum = Number(searchParams.get("semester")) === 2 ? 2 : 1;

            // Resolve available promo scopes for this user (for deputies without promoScopes, derive from groupScopes)
            const availablePromosMap = new Map<string, PromoScope>();
            for (const p of getDelegateHubPromoScopes(ctx)) {
                availablePromosMap.set(`${p.academicYear}::${p.cursus}::${p.filiere}`, p);
            }
            for (const g of ctx.groupScopes) {
                availablePromosMap.set(`${g.academicYear}::${g.cursus}::${g.filiere}`, {
                    academicYear: g.academicYear,
                    cursus: g.cursus,
                    filiere: g.filiere,
                });
            }
            const availablePromos = Array.from(availablePromosMap.values());

            let targetPromo: PromoScope | null = null;
            if (reqYear && reqCursus && reqFiliere) {
                const candidate: PromoScope = {
                    academicYear: reqYear,
                    cursus: reqCursus,
                    filiere: reqFiliere,
                };
                if (
                    ctx.isAdmin ||
                    availablePromos.some((p) => matchesPromoScope(p, candidate))
                ) {
                    targetPromo = candidate;
                } else {
                    return NextResponse.json({ error: "Accès refusé sur cette promo" }, { status: 403 });
                }
            } else {
                targetPromo = availablePromos[0] ?? null;
            }

            if (!targetPromo) {
                return NextResponse.json({
                    success: true,
                    promo: null,
                    semester: semesterNum,
                    kpis: null,
                    groups: [],
                    activeGradesTracker: [],
                });
            }

            const client = await clientPromise;
            const db = client.db();

            const [templates, semesters, activeRoles, openFeedbackCount, openReportsCount, pendingAppsCount] =
                await Promise.all([
                    db
                        .collection<AcademicYearTemplateDB>("academicYearTemplates")
                        .find({
                            academicYear: targetPromo.academicYear,
                            cursus: targetPromo.cursus,
                            filiere: targetPromo.filiere,
                        })
                        .sort({ groupe: 1 })
                        .toArray(),
                    db
                        .collection<UserSemesterDB>("userSemesters")
                        .find({
                            academicYear: targetPromo.academicYear,
                            cursus: targetPromo.cursus,
                            filiere: targetPromo.filiere,
                            semester: semesterNum,
                        })
                        .toArray(),
                    db
                        .collection<DelegateRoleDB>("delegateRoles")
                        .find({
                            active: true,
                            "scope.academicYear": targetPromo.academicYear,
                            "scope.cursus": targetPromo.cursus,
                            "scope.filiere": targetPromo.filiere,
                        })
                        .toArray(),
                    db.collection("templateFeedbackTickets").countDocuments({
                        status: "open",
                        "scope.academicYear": targetPromo.academicYear,
                        "scope.cursus": targetPromo.cursus,
                        "scope.filiere": targetPromo.filiere,
                    }),
                    isPromoLeadFor(ctx, targetPromo)
                        ? db.collection("rankingReports").countDocuments({
                              status: "open",
                              academicYear: targetPromo.academicYear,
                              filiere: targetPromo.filiere,
                          })
                        : Promise.resolve(0),
                    isPromoLeadFor(ctx, targetPromo)
                        ? db.collection("governanceRequests").countDocuments({
                              type: "delegate_application",
                              status: "pending",
                              "scope.academicYear": targetPromo.academicYear,
                              "scope.cursus": targetPromo.cursus,
                              "scope.filiere": targetPromo.filiere,
                          })
                        : Promise.resolve(0),
                ]);

            const semestersWithAvg = semesters.filter((s) => s.average !== null && s.average !== undefined);
            const moderationMap = await getUserModerationMap(semestersWithAvg.map((s) => s.userId));
            const reliability = evaluateCohortReliability(semestersWithAvg, moderationMap);

            // Group-level breakdown
            const studentsByGroup = new Map<string, number>();
            const eligibleByGroup = new Map<string, number>();
            for (const s of semesters) {
                studentsByGroup.set(s.groupe, (studentsByGroup.get(s.groupe) || 0) + 1);
            }
            for (const ev of reliability.evaluations.values()) {
                if (ev.isEligibleForRanking) {
                    const g = ev.semester.groupe;
                    eligibleByGroup.set(g, (eligibleByGroup.get(g) || 0) + 1);
                }
            }

            const groups = templates.map((t) => {
                const gRoles = activeRoles.filter((r) => r.scope.groupe === t.groupe);
                const hasPrimary = gRoles.some((r) => r.role === "group_delegate");
                const hasDeputy = gRoles.some((r) => r.role === "group_deputy");
                const activeStudents = studentsByGroup.get(t.groupe) || 0;
                const eligibleStudents = eligibleByGroup.get(t.groupe) || 0;
                return {
                    templateId: t._id.toString(),
                    groupe: t.groupe,
                    version: t.version,
                    activeStudents,
                    eligibleStudents,
                    eligiblePercent:
                        activeStudents > 0 ? Math.round((eligibleStudents / activeStudents) * 100) : 0,
                    hasPrimary,
                    hasDeputy,
                };
            });

            const vacantPrimaryCount = groups.filter((g) => !g.hasPrimary).length;
            const vacantDeputyCount = groups.filter((g) => !g.hasDeputy).length;

            // Active Grades Tracker: prefer the delegate's own assigned group in this promo if any, else all promo semesters
            const myGroupInPromo = ctx.groupScopes.find((g) => matchesPromoScope(g, targetPromo!))?.groupe;
            const trackerSemesters = myGroupInPromo
                ? semesters.filter((s) => s.groupe === myGroupInPromo)
                : semesters;
            const trackerScopeLabel = myGroupInPromo
                ? `${targetPromo.filiere} · ${myGroupInPromo}`
                : `Toute la promo ${targetPromo.filiere}`;

            const evalMap = new Map<
                string,
                {
                    ueCode: string;
                    ueName: string;
                    moduleCode: string;
                    moduleName: string;
                    gradeName: string;
                    gradeType: string;
                    filledCount: number;
                    totalCount: number;
                }
            >();

            for (const sem of trackerSemesters) {
                for (const ue of sem.ues || []) {
                    if (ue.ects <= 0 && ue.coefficient <= 0) continue;
                    for (const mod of ue.modules || []) {
                        for (const g of mod.grades || []) {
                            const key = `${ue.code}::${mod.code}::${g.id || g.name}`;
                            const entry = evalMap.get(key) ?? {
                                ueCode: ue.code,
                                ueName: ue.name,
                                moduleCode: mod.code,
                                moduleName: mod.name,
                                gradeName: g.name,
                                gradeType: g.type,
                                filledCount: 0,
                                totalCount: 0,
                            };
                            entry.totalCount += 1;
                            if (resolveGradeEntryValue(g) !== null) {
                                entry.filledCount += 1;
                            }
                            evalMap.set(key, entry);
                        }
                    }
                }
            }

            const activeGradesTracker = Array.from(evalMap.entries())
                .map(([key, e]) => {
                    const fillRatio = e.totalCount > 0 ? e.filledCount / e.totalCount : 0;
                    return {
                        key,
                        ...e,
                        fillPercent: Math.round(fillRatio * 100),
                        isActive: fillRatio >= ACTIVE_GRADE_MIN_RATIO && e.filledCount >= 2,
                    };
                })
                .sort((a, b) => b.fillPercent - a.fillPercent || a.moduleCode.localeCompare(b.moduleCode));

            const totalStudents = semesters.length;
            const eligibleCount = reliability.eligibleSemesters.length;
            const eligiblePercent = totalStudents > 0 ? Math.round((eligibleCount / totalStudents) * 100) : 0;

            return NextResponse.json({
                success: true,
                promo: targetPromo,
                availablePromos,
                semester: semesterNum,
                trackerScopeLabel,
                kpis: {
                    totalStudents,
                    eligibleCount,
                    eligiblePercent,
                    activeGradesCount: reliability.summary.activeGradesCount,
                    minRequiredGrades: reliability.summary.minRequiredGrades,
                    flaggedCount: reliability.summary.excludedSuspiciousCount,
                    vacantPrimaryCount,
                    vacantDeputyCount,
                    openFeedbackCount,
                    openReportsCount,
                    pendingAppsCount,
                },
                groups,
                activeGradesTracker,
            });
        } catch (error) {
            console.error("Error in governance/overview GET:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/overview/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
