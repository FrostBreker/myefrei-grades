import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { requireAdmin } from "@lib/api/request_check";
import { getCurrentAcademicYear } from "@lib/grades/utils";
import {
    findEligibleRecipients,
    getAvailableFilieresForYear,
    getDailyQuotaStatus,
} from "@lib/email/campaignService";
import { EmailCampaignDB, EmailCampaignRecipientDB, EmailLogDB } from "@lib/email/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

export async function GET(request: NextRequest) {
    return instrumentApiRoute("admin/emails/overview/GET", async () => {
        try {
            const { errorResponse } = await requireAdmin();
            if (errorResponse) return errorResponse;

            const { searchParams } = new URL(request.url);
            const academicYear = searchParams.get("academicYear") || getCurrentAcademicYear();
            const rawSemester = Number.parseInt(searchParams.get("semester") || "1", 10);
            const semester = rawSemester === 2 ? 2 : 1;

            const client = await clientPromise;
            const db = client.db();

            const [
                quota,
                unsubscribedCount,
                yearTransitionCandidates,
                missingPathCandidates,
                semesterReminderCandidates,
                availableFilieres,
                campaigns,
                recentLogs,
            ] = await Promise.all([
                getDailyQuotaStatus(95),
                db.collection("users").countDocuments({ emailMarketingUnsubscribed: true }),
                findEligibleRecipients({
                    type: "year_transition",
                    academicYear,
                    excludeAlreadySent: true,
                }),
                findEligibleRecipients({
                    type: "missing_path",
                    academicYear,
                    excludeAlreadySent: true,
                }),
                findEligibleRecipients({
                    type: "semester_reminder",
                    academicYear,
                    semester,
                    excludeAlreadySent: true,
                }),
                getAvailableFilieresForYear(academicYear),
                db
                    .collection<EmailCampaignDB>("emailCampaigns")
                    .find({})
                    .sort({ createdAt: -1 })
                    .limit(20)
                    .toArray(),
                db
                    .collection<EmailLogDB>("emailLogs")
                    .find({})
                    .sort({ sentAt: -1 })
                    .limit(30)
                    .toArray(),
            ]);

            // Attach pending count per campaign
            const campaignIds = campaigns.map((c) => c._id);
            const pendingAgg =
                campaignIds.length > 0
                    ? await db
                          .collection<EmailCampaignRecipientDB>("emailCampaignRecipients")
                          .aggregate<{ _id: string; count: number }>([
                              { $match: { campaignId: { $in: campaignIds }, status: "pending" } },
                              { $group: { _id: { $toString: "$campaignId" }, count: { $sum: 1 } } },
                          ])
                          .toArray()
                    : [];

            const pendingMap = new Map(pendingAgg.map((p) => [p._id, p.count]));

            return NextResponse.json({
                success: true,
                academicYear,
                semester,
                quota,
                unsubscribedCount,
                availableFilieres,
                segments: {
                    year_transition: {
                        count: yearTransitionCandidates.length,
                        sample: yearTransitionCandidates.slice(0, 8).map((c) => ({
                            userId: c.userId.toString(),
                            email: c.email,
                            firstName: c.firstName,
                            lastName: c.lastName || "",
                            previousPath: c.previousPath,
                        })),
                    },
                    missing_path: {
                        count: missingPathCandidates.length,
                        sample: missingPathCandidates.slice(0, 8).map((c) => ({
                            userId: c.userId.toString(),
                            email: c.email,
                            firstName: c.firstName,
                            lastName: c.lastName || "",
                            studentNumber: c.studentNumber || "",
                        })),
                    },
                    semester_reminder: {
                        count: semesterReminderCandidates.length,
                        semester,
                        sample: semesterReminderCandidates.slice(0, 8).map((c) => ({
                            userId: c.userId.toString(),
                            email: c.email,
                            firstName: c.firstName,
                            lastName: c.lastName || "",
                            activePath: c.activePath,
                        })),
                    },
                },
                campaigns: campaigns.map((c) => ({
                    ...c,
                    _id: c._id.toString(),
                    pendingCount: pendingMap.get(c._id.toString()) ?? 0,
                })),
                recentLogs: recentLogs.map((l) => ({
                    ...l,
                    _id: l._id.toString(),
                    userId: l.userId?.toString(),
                    campaignId: l.campaignId?.toString(),
                })),
            });
        } catch (error) {
            console.error("Error fetching admin email overview:", error);
            if (error instanceof Error) {
                noticeError(error, { route: "admin/emails/overview/GET" });
            }
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
