import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { getGovernanceContext } from "@lib/governance/permissions";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/users/search/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.isPromoLeadAny) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const q = (searchParams.get("q") || "").trim();

            if (q.length < 2) {
                return NextResponse.json({ success: true, users: [] });
            }

            const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");

            const client = await clientPromise;
            const db = client.db();

            const users = await db
                .collection("users")
                .find(
                    {
                        $or: [
                            { firstName: regex },
                            { lastName: regex },
                            { name: regex },
                            { email: regex },
                            { emailEfrei: regex },
                            { studentNumber: regex },
                        ],
                    },
                    {
                        projection: {
                            _id: 1,
                            firstName: 1,
                            lastName: 1,
                            name: 1,
                            email: 1,
                            emailEfrei: 1,
                            studentNumber: 1,
                        },
                    }
                )
                .limit(15)
                .toArray();

            return NextResponse.json({
                success: true,
                users: users.map((u) => ({
                    _id: u._id.toString(),
                    name:
                        u.firstName && u.lastName
                            ? `${u.firstName} ${u.lastName}`
                            : u.name || u.email.split("@")[0],
                    email: u.email,
                    emailEfrei: u.emailEfrei || "",
                    studentNumber: u.studentNumber || "",
                })),
            });
        } catch (error) {
            console.error("Error searching users for governance:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/users/search/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
