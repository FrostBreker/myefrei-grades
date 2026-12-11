import { after, NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { requireAdmin } from "@lib/api/request_check";
import {
    createEmailCampaign,
    processPendingCampaigns,
} from "@lib/email/campaignService";
import { EmailCampaignDB, EmailCampaignType } from "@lib/email/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

const ALLOWED_TYPES = new Set<EmailCampaignType>([
    "year_transition",
    "missing_path",
    "semester_reminder",
]);

export async function POST(request: NextRequest) {
    return instrumentApiRoute("admin/emails/campaigns/POST", async () => {
        try {
            const { session, errorResponse } = await requireAdmin();
            if (errorResponse) return errorResponse;

            const body = await request.json().catch(() => null);
            const action = body?.action as string | undefined;

            if (action === "create") {
                const type = body?.type as EmailCampaignType;
                if (!ALLOWED_TYPES.has(type)) {
                    return NextResponse.json(
                        { error: "Type de campagne invalide" },
                        { status: 400 }
                    );
                }

                const dailyLimitRaw = Number.parseInt(String(body?.dailyLimit ?? 95), 10);
                const dailyLimit = Number.isFinite(dailyLimitRaw)
                    ? Math.min(Math.max(dailyLimitRaw, 1), 100)
                    : 95;

                const semesterRaw = Number.parseInt(String(body?.semester ?? 1), 10);
                const semester = semesterRaw === 2 ? 2 : 1;

                const campaign = await createEmailCampaign({
                    type,
                    name: typeof body?.name === "string" ? body.name : undefined,
                    academicYear:
                        typeof body?.academicYear === "string" ? body.academicYear : undefined,
                    semester,
                    dailyLimit,
                    customMessage:
                        typeof body?.customMessage === "string" ? body.customMessage : undefined,
                    createdByEmail: session.user.email,
                });

                // Immediately start sending today's quota in the background
                after(async () => {
                    try {
                        await processPendingCampaigns();
                    } catch (err) {
                        console.error("[EmailCampaign] Background initial batch error:", err);
                    }
                });

                return NextResponse.json({
                    success: true,
                    campaign: {
                        ...campaign,
                        _id: campaign._id.toString(),
                    },
                });
            }

            if (action === "process_now") {
                const result = await processPendingCampaigns();
                return NextResponse.json({ success: true, result });
            }

            if (action === "pause" || action === "resume" || action === "cancel") {
                const campaignId = typeof body?.campaignId === "string" ? body.campaignId : "";
                if (!ObjectId.isValid(campaignId)) {
                    return NextResponse.json(
                        { error: "ID de campagne invalide" },
                        { status: 400 }
                    );
                }

                const nextStatus =
                    action === "pause"
                        ? "paused"
                        : action === "resume"
                        ? "running"
                        : "cancelled";

                const client = await clientPromise;
                const db = client.db();

                const res = await db
                    .collection<EmailCampaignDB>("emailCampaigns")
                    .findOneAndUpdate(
                        {
                            _id: new ObjectId(campaignId),
                            status: { $nin: ["completed", "cancelled"] },
                        },
                        {
                            $set: {
                                status: nextStatus,
                                updatedAt: new Date(),
                            },
                        },
                        { returnDocument: "after" }
                    );

                if (!res.value) {
                    return NextResponse.json(
                        { error: "Campagne introuvable ou déjà terminée" },
                        { status: 404 }
                    );
                }

                if (action === "resume") {
                    after(async () => {
                        try {
                            await processPendingCampaigns();
                        } catch (err) {
                            console.error("[EmailCampaign] Background resume batch error:", err);
                        }
                    });
                }

                return NextResponse.json({
                    success: true,
                    campaign: {
                        ...res.value,
                        _id: res.value._id.toString(),
                    },
                });
            }

            return NextResponse.json({ error: "Action invalide" }, { status: 400 });
        } catch (error) {
            console.error("Error managing email campaign:", error);
            if (error instanceof Error) {
                noticeError(error, { route: "admin/emails/campaigns/POST" });
            }
            return NextResponse.json(
                { error: error instanceof Error ? error.message : "Erreur serveur" },
                { status: 500 }
            );
        }
    });
}
