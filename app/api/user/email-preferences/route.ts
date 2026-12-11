import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { requireAuth } from "@lib/api/request_check";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

/**
 * PUT /api/user/email-preferences
 * Toggle marketing / reminder email subscription from /settings.
 */
export async function PUT(request: NextRequest) {
    return instrumentApiRoute("user/email-preferences/PUT", async () => {
        try {
            const { session, errorResponse } = await requireAuth();
            if (errorResponse) return errorResponse;

            const body = await request.json().catch(() => null);
            if (typeof body?.subscribed !== "boolean") {
                return NextResponse.json(
                    { error: "Paramètre 'subscribed' invalide" },
                    { status: 400 }
                );
            }

            const unsubscribed = !body.subscribed;
            const client = await clientPromise;
            const db = client.db();

            await db.collection("users").updateOne(
                { email: session.user.email },
                {
                    $set: {
                        emailMarketingUnsubscribed: unsubscribed,
                        emailUnsubscribedAt: unsubscribed ? new Date() : null,
                    },
                }
            );

            return NextResponse.json({
                success: true,
                subscribed: body.subscribed,
            });
        } catch (error) {
            console.error("Error updating email preferences:", error);
            if (error instanceof Error) {
                noticeError(error, { route: "user/email-preferences/PUT" });
            }
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
