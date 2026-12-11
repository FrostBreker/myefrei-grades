import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { getGovernanceContext } from "@lib/governance/permissions";
import { AcademicProfileDB } from "@lib/grades/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

const MAX_RESULTS = 15;

function maskStudentNumber(studentNumber?: string): string {
    if (!studentNumber) return "";
    return `${studentNumber.slice(0, 4)}****`;
}

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/users/search/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.isPromoLeadAny) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const q = (searchParams.get("q") || "").trim().slice(0, 64);

            // Delegates need a longer query to limit enumeration
            const minLength = ctx.isAdmin ? 2 : 3;
            if (q.length < minLength) {
                return NextResponse.json({ success: true, users: [] });
            }

            const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");

            const client = await clientPromise;
            const db = client.db();

            if (ctx.isAdmin) {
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
                    .limit(MAX_RESULTS)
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
            }

            // Non-admin Promo Leads: only students enrolled in one of their promos,
            // searchable by name only, without personal email and with a masked student number.
            if (ctx.promoScopes.length === 0) {
                return NextResponse.json({ success: true, users: [] });
            }

            const profiles = await db
                .collection<AcademicProfileDB>("academicProfiles")
                .find(
                    {
                        paths: {
                            $elemMatch: {
                                $or: ctx.promoScopes.map((p) => ({
                                    academicYear: p.academicYear,
                                    cursus: p.cursus,
                                    filiere: p.filiere,
                                })),
                            },
                        },
                    },
                    { projection: { userId: 1 } }
                )
                .toArray();

            const promoUserIds = profiles
                .map((p) => p.userId)
                .filter((id): id is ObjectId => Boolean(id));

            if (promoUserIds.length === 0) {
                return NextResponse.json({ success: true, users: [] });
            }

            const users = await db
                .collection("users")
                .find(
                    {
                        _id: { $in: promoUserIds },
                        $or: [{ firstName: regex }, { lastName: regex }, { name: regex }],
                    },
                    {
                        projection: {
                            _id: 1,
                            firstName: 1,
                            lastName: 1,
                            name: 1,
                            email: 1,
                            studentNumber: 1,
                        },
                    }
                )
                .limit(MAX_RESULTS)
                .toArray();

            return NextResponse.json({
                success: true,
                users: users.map((u) => ({
                    _id: u._id.toString(),
                    name:
                        u.firstName && u.lastName
                            ? `${u.firstName} ${u.lastName}`
                            : u.name || "Étudiant",
                    email: "",
                    emailEfrei: "",
                    studentNumber: maskStudentNumber(u.studentNumber),
                })),
            });
        } catch (error) {
            console.error("Error searching users for governance:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/users/search/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
