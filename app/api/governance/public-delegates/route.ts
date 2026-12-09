import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { getGovernanceContext } from "@lib/governance/permissions";
import { DelegateAnnouncementDB, DelegateRoleDB } from "@lib/governance/types";
import { Cursus } from "@lib/grades/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

const ROLES_COLLECTION = "delegateRoles";
const ANNOUNCEMENTS_COLLECTION = "delegateAnnouncements";

function toPublicDisplayName(firstName?: string, lastName?: string, fallback?: string): string {
    if (firstName && lastName) {
        return `${firstName.trim()} ${lastName.trim().charAt(0).toUpperCase()}.`;
    }
    if (fallback) {
        const parts = fallback.trim().split(/\s+/);
        if (parts.length >= 2) {
            return `${parts[0]} ${parts[1].charAt(0).toUpperCase()}.`;
        }
        return parts[0];
    }
    return "Délégué";
}

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/public-delegates/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx) {
                return NextResponse.json({ error: "Authentification requise" }, { status: 401 });
            }

            const { searchParams } = new URL(request.url);
            const academicYear = (searchParams.get("academicYear") || "").trim();
            const cursus = (searchParams.get("cursus") || "").trim() as Cursus;
            const filiere = (searchParams.get("filiere") || "").trim();
            const groupe = (searchParams.get("groupe") || "").trim();

            if (!academicYear || !cursus || !filiere || !groupe) {
                return NextResponse.json(
                    { error: "academicYear, cursus, filiere et groupe sont requis" },
                    { status: 400 }
                );
            }

            const client = await clientPromise;
            const db = client.db();
            const now = new Date();

            const [roleDocs, templateDoc, announcementDocs, pendingApp] = await Promise.all([
                db
                    .collection<DelegateRoleDB>(ROLES_COLLECTION)
                    .find({
                        active: true,
                        "scope.academicYear": academicYear,
                        "scope.cursus": cursus,
                        "scope.filiere": filiere,
                        "scope.groupe": groupe,
                    })
                    .sort({ role: 1, createdAt: 1 })
                    .toArray(),
                db.collection("academicYearTemplates").findOne(
                    { academicYear, cursus, filiere, groupe },
                    { projection: { version: 1, name: 1 } }
                ),
                db
                    .collection<DelegateAnnouncementDB>(ANNOUNCEMENTS_COLLECTION)
                    .find({
                        expiresAt: { $gt: now },
                        "scope.academicYear": academicYear,
                        "scope.cursus": cursus,
                        "scope.filiere": filiere,
                        $or: [
                            { targetType: "promo" },
                            { targetType: "group", "scope.groupe": groupe },
                        ],
                    })
                    .sort({ createdAt: -1 })
                    .limit(5)
                    .toArray(),
                db.collection("governanceRequests").findOne({
                    type: "delegate_application",
                    status: "pending",
                    requesterEmail: ctx.userEmail,
                    "scope.academicYear": academicYear,
                    "scope.cursus": cursus,
                    "scope.filiere": filiere,
                    "scope.groupe": groupe,
                }),
            ]);

            const userIds = roleDocs.map((r) => r.userId);
            const users =
                userIds.length > 0
                    ? await db
                          .collection("users")
                          .find(
                              { _id: { $in: userIds } },
                              { projection: { _id: 1, firstName: 1, lastName: 1, name: 1 } }
                          )
                          .toArray()
                    : [];
            const userMap = new Map(users.map((u) => [u._id.toString(), u]));

            const delegates = roleDocs.map((r) => {
                const u = userMap.get(r.userId.toString());
                return {
                    id: r._id.toString(),
                    displayName: toPublicDisplayName(u?.firstName, u?.lastName, u?.name || r.userName),
                    role: r.role,
                };
            });

            const primaryVacant = !delegates.some((d) => d.role === "group_delegate");
            const deputyVacant = !delegates.some((d) => d.role === "group_deputy");

            const announcements = announcementDocs.map((a) => ({
                _id: a._id.toString(),
                targetType: a.targetType,
                title: a.title,
                message: a.message,
                authorName: toPublicDisplayName(undefined, undefined, a.authorName),
                expiresAt: a.expiresAt.toISOString(),
                createdAt: a.createdAt.toISOString(),
            }));

            return NextResponse.json({
                success: true,
                delegates,
                primaryVacant,
                deputyVacant,
                templateVersion: templateDoc?.version ?? null,
                announcements,
                hasPendingApplication: Boolean(pendingApp),
            });
        } catch (error) {
            console.error("Error in governance/public-delegates GET:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/public-delegates/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
