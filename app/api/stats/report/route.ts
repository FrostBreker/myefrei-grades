import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { requestAuthCheck } from "@lib/api/request_check";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

const REPORTS_COLLECTION = "rankingReports";

export async function POST(request: NextRequest) {
    return instrumentApiRoute("stats/report/POST", async () => {
        try {
            const session = await requestAuthCheck();
            if (!session?.user?.email) {
                return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
            }

            const body = await request.json();
            const { reportedUserId, semester, academicYear, reason } = body as {
                reportedUserId?: string;
                semester?: number;
                academicYear?: string;
                reason?: string;
            };

            if (!reportedUserId || !ObjectId.isValid(reportedUserId) || !semester || !academicYear) {
                return NextResponse.json(
                    { error: "Paramètres invalides" },
                    { status: 400 }
                );
            }

            const client = await clientPromise;
            const db = client.db();

            const reporter = await db.collection("users").findOne(
                { email: session.user.email },
                { projection: { _id: 1 } }
            );
            if (!reporter) {
                return NextResponse.json({ error: "Utilisateur non trouvé" }, { status: 404 });
            }

            if (reporter._id.toString() === reportedUserId) {
                return NextResponse.json(
                    { error: "Tu ne peux pas te signaler toi-même" },
                    { status: 400 }
                );
            }

            const sanitizedReason = (reason || "Moyenne suspecte").trim().slice(0, 300);

            // Deduplicate: 1 report per reporter + reported + semester + academicYear
            await db.collection(REPORTS_COLLECTION).updateOne(
                {
                    reporterUserId: reporter._id,
                    reportedUserId: new ObjectId(reportedUserId),
                    semester: Number(semester),
                    academicYear,
                },
                {
                    $set: {
                        reason: sanitizedReason,
                        status: "open",
                        updatedAt: new Date(),
                    },
                    $setOnInsert: {
                        createdAt: new Date(),
                    },
                },
                { upsert: true }
            );

            return NextResponse.json({
                success: true,
                message: "Signalement enregistré. Merci de contribuer à la fiabilité des classements !",
            });
        } catch (error) {
            console.error("Error reporting ranking profile:", error);
            if (error instanceof Error) noticeError(error, { route: "stats/report/POST" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
