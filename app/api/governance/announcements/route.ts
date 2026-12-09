import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import {
    canAccessGroupTemplate,
    getDelegateHubPromoScopes,
    getGovernanceContext,
    isPromoLeadFor,
} from "@lib/governance/permissions";
import { logGovernanceAction } from "@lib/governance/auditService";
import {
    AnnouncementTargetType,
    DelegateAnnouncement,
    DelegateAnnouncementDB,
} from "@lib/governance/types";
import { Cursus } from "@lib/grades/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

const ANNOUNCEMENTS_COLLECTION = "delegateAnnouncements";

function serializeAnnouncement(doc: DelegateAnnouncementDB): DelegateAnnouncement {
    return {
        _id: doc._id.toString(),
        targetType: doc.targetType,
        scope: doc.scope,
        title: doc.title,
        message: doc.message,
        authorId: doc.authorId.toString(),
        authorName: doc.authorName,
        authorEmail: doc.authorEmail,
        expiresAt: doc.expiresAt.toISOString(),
        createdAt: doc.createdAt.toISOString(),
    };
}

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/announcements/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const includeExpired = searchParams.get("includeExpired") === "true";

            const client = await clientPromise;
            const db = client.db();

            const query: Record<string, unknown> = {};
            if (!includeExpired) {
                query.expiresAt = { $gt: new Date() };
            }

            if (ctx.isAdmin) {
                const hubScopes = getDelegateHubPromoScopes(ctx);
                if (hubScopes.length > 0 && searchParams.get("scope") !== "all") {
                    query.$or = hubScopes.map((p) => ({
                        "scope.academicYear": p.academicYear,
                        "scope.cursus": p.cursus,
                        "scope.filiere": p.filiere,
                    }));
                }
            } else {
                const orConditions: Record<string, unknown>[] = [];
                for (const g of ctx.groupScopes) {
                    orConditions.push({
                        targetType: "group",
                        "scope.academicYear": g.academicYear,
                        "scope.cursus": g.cursus,
                        "scope.filiere": g.filiere,
                        "scope.groupe": g.groupe,
                    });
                }
                for (const p of ctx.promoScopes) {
                    orConditions.push({
                        "scope.academicYear": p.academicYear,
                        "scope.cursus": p.cursus,
                        "scope.filiere": p.filiere,
                    });
                }
                if (orConditions.length === 0) {
                    return NextResponse.json({ success: true, announcements: [] });
                }
                query.$or = orConditions;
            }

            const docs = await db
                .collection<DelegateAnnouncementDB>(ANNOUNCEMENTS_COLLECTION)
                .find(query)
                .sort({ createdAt: -1 })
                .limit(50)
                .toArray();

            return NextResponse.json({
                success: true,
                announcements: docs.map(serializeAnnouncement),
            });
        } catch (error) {
            console.error("Error in governance/announcements GET:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/announcements/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function POST(request: NextRequest) {
    return instrumentApiRoute("governance/announcements/POST", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const body = await request.json();
            const targetType: AnnouncementTargetType = body.targetType === "promo" ? "promo" : "group";
            const academicYear = String(body.academicYear || "").trim();
            const cursus = String(body.cursus || "").trim() as Cursus;
            const filiere = String(body.filiere || "").trim();
            const groupe = String(body.groupe || "").trim() || undefined;
            const title = String(body.title || "").trim().slice(0, 100);
            const message = String(body.message || "").trim().slice(0, 400);
            const durationDays = Math.min(30, Math.max(1, Math.round(Number(body.durationDays) || 7)));

            if (
                !academicYear ||
                (cursus !== "PGE" && cursus !== "PEX") ||
                !filiere ||
                (targetType === "group" && !groupe) ||
                title.length < 3 ||
                message.length < 5
            ) {
                return NextResponse.json(
                    { error: "Veuillez renseigner un titre, un message et une cible valide." },
                    { status: 400 }
                );
            }

            if (targetType === "group") {
                if (!canAccessGroupTemplate(ctx, { academicYear, cursus, filiere, groupe: groupe! })) {
                    return NextResponse.json(
                        { error: "Vous ne pouvez publier une annonce que sur votre propre groupe" },
                        { status: 403 }
                    );
                }
            } else {
                if (!isPromoLeadFor(ctx, { academicYear, cursus, filiere })) {
                    return NextResponse.json(
                        { error: "Seul un Chef de promo peut publier une annonce sur toute la promotion" },
                        { status: 403 }
                    );
                }
            }

            const client = await clientPromise;
            const db = client.db();
            const now = new Date();
            const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

            const doc: Omit<DelegateAnnouncementDB, "_id"> = {
                targetType,
                scope: {
                    academicYear,
                    cursus,
                    filiere,
                    groupe: targetType === "group" ? groupe : undefined,
                },
                title,
                message,
                authorId: new ObjectId(ctx.userId),
                authorName: ctx.userName,
                authorEmail: ctx.userEmail,
                expiresAt,
                createdAt: now,
            };

            const res = await db
                .collection<Omit<DelegateAnnouncementDB, "_id">>(ANNOUNCEMENTS_COLLECTION)
                .insertOne(doc);

            await logGovernanceAction({
                actorId: ctx.userId,
                actorEmail: ctx.userEmail,
                action: "announcement_created",
                scope: doc.scope,
                targetId: res.insertedId.toString(),
                summary: `Annonce Flash "${title}" publiée (${targetType === "promo" ? `Promo ${filiere}` : `${filiere} ${groupe}`}, ${durationDays}j)`,
            });

            return NextResponse.json({
                success: true,
                announcement: serializeAnnouncement({ ...doc, _id: res.insertedId }),
            });
        } catch (error) {
            console.error("Error in governance/announcements POST:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/announcements/POST" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function DELETE(request: NextRequest) {
    return instrumentApiRoute("governance/announcements/DELETE", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const id = searchParams.get("id") || "";
            if (!id || !ObjectId.isValid(id)) {
                return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
            }

            const client = await clientPromise;
            const db = client.db();

            const doc = await db
                .collection<DelegateAnnouncementDB>(ANNOUNCEMENTS_COLLECTION)
                .findOne({ _id: new ObjectId(id) });

            if (!doc) {
                return NextResponse.json({ error: "Annonce introuvable" }, { status: 404 });
            }

            const canDelete =
                ctx.isAdmin ||
                doc.authorId.toString() === ctx.userId ||
                isPromoLeadFor(ctx, {
                    academicYear: doc.scope.academicYear,
                    cursus: doc.scope.cursus,
                    filiere: doc.scope.filiere,
                });

            if (!canDelete) {
                return NextResponse.json({ error: "Permissions insuffisantes" }, { status: 403 });
            }

            await db.collection<DelegateAnnouncementDB>(ANNOUNCEMENTS_COLLECTION).deleteOne({ _id: doc._id });

            await logGovernanceAction({
                actorId: ctx.userId,
                actorEmail: ctx.userEmail,
                action: "announcement_deleted",
                scope: doc.scope,
                targetId: id,
                summary: `Annonce Flash "${doc.title}" supprimée`,
            });

            return NextResponse.json({ success: true });
        } catch (error) {
            console.error("Error in governance/announcements DELETE:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/announcements/DELETE" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
