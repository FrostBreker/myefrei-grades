import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { verifyUnsubscribeToken } from "@lib/email/tokens";

/**
 * GET /api/user/unsubscribe?token=...
 * Returns the current subscription status for a signed unsubscribe token.
 */
export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const token = searchParams.get("token") || "";
        const userId = verifyUnsubscribeToken(token);

        if (!userId) {
            return NextResponse.json(
                { error: "Lien de désabonnement invalide" },
                { status: 400 }
            );
        }

        const client = await clientPromise;
        const db = client.db();

        const user = await db.collection("users").findOne(
            { _id: new ObjectId(userId) },
            { projection: { email: 1, firstName: 1, emailMarketingUnsubscribed: 1 } }
        );

        if (!user) {
            return NextResponse.json(
                { error: "Utilisateur non trouvé" },
                { status: 404 }
            );
        }

        return NextResponse.json({
            success: true,
            unsubscribed: Boolean(user.emailMarketingUnsubscribed),
            firstName: user.firstName || "",
        });
    } catch (error) {
        console.error("[Unsubscribe] GET error:", error);
        return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
    }
}

/**
 * POST /api/user/unsubscribe
 * Supports both JSON body `{ token, unsubscribed }` and RFC 8058 Gmail One-Click POST
 * (`?token=...` with form body `List-Unsubscribe=One-Click`).
 */
export async function POST(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        let token = searchParams.get("token") || "";
        let unsubscribed = true;

        const contentType = request.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
            const body = await request.json().catch(() => null);
            if (typeof body?.token === "string" && body.token) {
                token = body.token;
            }
            if (typeof body?.unsubscribed === "boolean") {
                unsubscribed = body.unsubscribed;
            }
        }

        const userId = verifyUnsubscribeToken(token);
        if (!userId) {
            return NextResponse.json(
                { error: "Lien de désabonnement invalide" },
                { status: 400 }
            );
        }

        const client = await clientPromise;
        const db = client.db();

        await db.collection("users").updateOne(
            { _id: new ObjectId(userId) },
            {
                $set: {
                    emailMarketingUnsubscribed: unsubscribed,
                    emailUnsubscribedAt: unsubscribed ? new Date() : null,
                },
            }
        );

        return NextResponse.json({
            success: true,
            unsubscribed,
        });
    } catch (error) {
        console.error("[Unsubscribe] POST error:", error);
        return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
    }
}
