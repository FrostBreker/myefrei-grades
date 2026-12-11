import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { requireAdmin } from "@lib/api/request_check";
import { AcademicProfileDB } from "@lib/grades/types";
import { getCurrentAcademicYear } from "@lib/grades/utils";
import { buildCampaignEmailForRecipient } from "@lib/email/campaignService";
import { sendMarketingEmail } from "@lib/email/resend";
import { EmailCampaignType, EmailLogDB } from "@lib/email/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

const ALLOWED_TYPES = new Set<EmailCampaignType>([
    "year_transition",
    "missing_path",
    "semester_reminder",
]);

export async function POST(request: NextRequest) {
    return instrumentApiRoute("admin/emails/test/POST", async () => {
        try {
            const { session, errorResponse } = await requireAdmin();
            if (errorResponse) return errorResponse;

            const body = await request.json().catch(() => null);
            const type = body?.type as EmailCampaignType;
            const mode = body?.mode === "send" ? "send" : "preview";

            if (!ALLOWED_TYPES.has(type)) {
                return NextResponse.json(
                    { error: "Type d'email invalide" },
                    { status: 400 }
                );
            }

            const academicYear =
                typeof body?.academicYear === "string" && body.academicYear.trim()
                    ? body.academicYear.trim()
                    : getCurrentAcademicYear();
            const semester = Number(body?.semester) === 2 ? 2 : 1;
            const customMessage =
                typeof body?.customMessage === "string" ? body.customMessage : undefined;
            const targetUserId =
                typeof body?.targetUserId === "string" && ObjectId.isValid(body.targetUserId)
                    ? body.targetUserId
                    : null;
            const overrideEmail =
                typeof body?.overrideEmail === "string" && body.overrideEmail.trim()
                    ? body.overrideEmail.trim()
                    : null;

            if (overrideEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(overrideEmail)) {
                return NextResponse.json(
                    { error: "Adresse email de destination invalide" },
                    { status: 400 }
                );
            }

            const client = await clientPromise;
            const db = client.db();

            const targetUser = targetUserId
                ? await db.collection("users").findOne({ _id: new ObjectId(targetUserId) })
                : await db.collection("users").findOne({ email: session.user.email });

            if (!targetUser) {
                return NextResponse.json(
                    { error: "Utilisateur cible introuvable" },
                    { status: 404 }
                );
            }

            const profile = await db
                .collection<AcademicProfileDB>("academicProfiles")
                .findOne({ userId: targetUser._id });

            const paths = Array.isArray(profile?.paths) ? profile.paths : [];
            const pastPaths = paths
                .filter((p) => p.academicYear < academicYear)
                .sort((a, b) => b.academicYear.localeCompare(a.academicYear));
            const latestPast = pastPaths[0] ?? paths[0];
            const activePath =
                paths.find((p) => p.academicYear === academicYear && p.isActive) ||
                paths.find((p) => p.academicYear === academicYear) ||
                paths[0];

            const firstName =
                (typeof targetUser.firstName === "string" && targetUser.firstName.trim()) ||
                (typeof targetUser.name === "string" && targetUser.name.trim().split(" ")[0]) ||
                "Étudiant";

            const destinationEmail = overrideEmail || targetUser.email;

            const { rendered, unsubscribeUrl } = await buildCampaignEmailForRecipient({
                type,
                academicYear,
                semester,
                customMessage,
                recipient: {
                    userId: targetUser._id,
                    email: destinationEmail,
                    firstName,
                    previousPath: latestPast
                        ? {
                              cursus: latestPast.cursus,
                              filiere: latestPast.filiere,
                              groupe: latestPast.groupe,
                              academicYear: latestPast.academicYear,
                          }
                        : undefined,
                    activePath: activePath
                        ? {
                              cursus: activePath.cursus,
                              filiere: activePath.filiere,
                              groupe: activePath.groupe,
                          }
                        : undefined,
                },
                createRealMagicLinks: mode === "send",
                subjectPrefix: mode === "send" ? "[TEST]" : undefined,
            });

            if (mode === "preview") {
                return NextResponse.json({
                    success: true,
                    subject: rendered.subject,
                    html: rendered.html,
                    to: destinationEmail,
                    isTargetAdmin: targetUser.role === "admin",
                });
            }

            const sendRes = await sendMarketingEmail({
                to: destinationEmail,
                subject: rendered.subject,
                html: rendered.html,
                text: rendered.text,
                unsubscribeUrl,
            });

            await db.collection<EmailLogDB>("emailLogs").insertOne({
                _id: new ObjectId(),
                userId: targetUser._id,
                to: destinationEmail,
                type,
                subject: rendered.subject,
                academicYear,
                isTest: true,
                status: "sent",
                resendId: sendRes.id,
                sentAt: new Date(),
            });

            return NextResponse.json({
                success: true,
                to: destinationEmail,
                subject: rendered.subject,
                resendId: sendRes.id,
                warning:
                    targetUser.role === "admin"
                        ? "Note : par sécurité, les Magic Links refusent la connexion sur un compte admin. Sélectionne un compte étudiant pour tester le Magic Link."
                        : undefined,
            });
        } catch (error) {
            console.error("Error in admin email test:", error);
            if (error instanceof Error) {
                noticeError(error, { route: "admin/emails/test/POST" });
            }
            return NextResponse.json(
                { error: error instanceof Error ? error.message : "Erreur lors du test" },
                { status: 500 }
            );
        }
    });
}
