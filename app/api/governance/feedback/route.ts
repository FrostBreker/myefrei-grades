import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import {
    canAccessGroupTemplate,
    getDelegateHubPromoScopes,
    getGovernanceContext,
} from "@lib/governance/permissions";
import { logGovernanceAction } from "@lib/governance/auditService";
import {
    TemplateFeedbackCategory,
    TemplateFeedbackStatus,
    TemplateFeedbackTicket,
    TemplateFeedbackTicketDB,
} from "@lib/governance/types";
import { Cursus } from "@lib/grades/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

const FEEDBACK_COLLECTION = "templateFeedbackTickets";

const VALID_CATEGORIES = new Set<TemplateFeedbackCategory>([
    "missing_eval",
    "wrong_coef",
    "wrong_module",
    "other",
]);

function serializeTicket(doc: TemplateFeedbackTicketDB): TemplateFeedbackTicket {
    return {
        _id: doc._id.toString(),
        scope: doc.scope,
        semester: doc.semester,
        category: doc.category,
        targetLabel: doc.targetLabel,
        message: doc.message,
        status: doc.status,
        reporterId: doc.reporterId.toString(),
        reporterName: doc.reporterName,
        reporterEmail: doc.reporterEmail,
        resolvedBy: doc.resolvedBy?.toString(),
        resolvedByEmail: doc.resolvedByEmail,
        resolutionNote: doc.resolutionNote,
        resolvedAt: doc.resolvedAt?.toISOString(),
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
    };
}

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/feedback/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const status = (searchParams.get("status") || "open") as TemplateFeedbackStatus | "all";
            const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit")) || 50));

            const client = await clientPromise;
            const db = client.db();

            const query: Record<string, unknown> = {};
            if (status !== "all") {
                query.status = status;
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
            } else if (ctx.groupScopes.length > 0) {
                query.$or = ctx.groupScopes.map((g) => ({
                    "scope.academicYear": g.academicYear,
                    "scope.cursus": g.cursus,
                    "scope.filiere": g.filiere,
                    "scope.groupe": g.groupe,
                }));
            } else {
                return NextResponse.json({ success: true, tickets: [] });
            }

            const docs = await db
                .collection<TemplateFeedbackTicketDB>(FEEDBACK_COLLECTION)
                .find(query)
                .sort({ createdAt: -1 })
                .limit(limit)
                .toArray();

            return NextResponse.json({
                success: true,
                tickets: docs.map(serializeTicket),
            });
        } catch (error) {
            console.error("Error in governance/feedback GET:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/feedback/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function POST(request: NextRequest) {
    return instrumentApiRoute("governance/feedback/POST", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx) {
                return NextResponse.json({ error: "Authentification requise" }, { status: 401 });
            }

            const body = await request.json();
            const academicYear = String(body.academicYear || "").trim();
            const cursus = String(body.cursus || "").trim() as Cursus;
            const filiere = String(body.filiere || "").trim();
            const groupe = String(body.groupe || "").trim();
            const semester = body.semester === 1 || body.semester === 2 ? body.semester : undefined;
            const category = String(body.category || "other") as TemplateFeedbackCategory;
            const targetLabel = String(body.targetLabel || "").trim().slice(0, 120) || undefined;
            const message = String(body.message || "").trim().slice(0, 600);

            if (
                !academicYear ||
                (cursus !== "PGE" && cursus !== "PEX") ||
                !filiere ||
                !groupe ||
                !VALID_CATEGORIES.has(category) ||
                message.length < 5
            ) {
                return NextResponse.json(
                    { error: "Veuillez décrire brièvement l'erreur de maquette (au moins 5 caractères)." },
                    { status: 400 }
                );
            }

            const client = await clientPromise;
            const db = client.db();
            const now = new Date();

            const doc: Omit<TemplateFeedbackTicketDB, "_id"> = {
                scope: { academicYear, cursus, filiere, groupe },
                semester,
                category,
                targetLabel,
                message,
                status: "open",
                reporterId: new ObjectId(ctx.userId),
                reporterName: ctx.userName,
                reporterEmail: ctx.userEmail,
                createdAt: now,
                updatedAt: now,
            };

            const res = await db
                .collection<Omit<TemplateFeedbackTicketDB, "_id">>(FEEDBACK_COLLECTION)
                .insertOne(doc);

            return NextResponse.json({
                success: true,
                ticket: serializeTicket({ ...doc, _id: res.insertedId }),
            });
        } catch (error) {
            console.error("Error in governance/feedback POST:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/feedback/POST" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function PATCH(request: NextRequest) {
    return instrumentApiRoute("governance/feedback/PATCH", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const body = await request.json();
            const { ticketId, status, resolutionNote } = body as {
                ticketId?: string;
                status?: TemplateFeedbackStatus;
                resolutionNote?: string;
            };

            if (
                !ticketId ||
                !ObjectId.isValid(ticketId) ||
                !status ||
                !["resolved", "dismissed", "open"].includes(status)
            ) {
                return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
            }

            const client = await clientPromise;
            const db = client.db();

            const ticket = await db
                .collection<TemplateFeedbackTicketDB>(FEEDBACK_COLLECTION)
                .findOne({ _id: new ObjectId(ticketId) });

            if (!ticket) {
                return NextResponse.json({ error: "Ticket introuvable" }, { status: 404 });
            }

            if (!canAccessGroupTemplate(ctx, ticket.scope)) {
                return NextResponse.json(
                    { error: "Seul un délégué assigné à ce groupe peut traiter ce ticket" },
                    { status: 403 }
                );
            }

            const now = new Date();
            await db.collection<TemplateFeedbackTicketDB>(FEEDBACK_COLLECTION).updateOne(
                { _id: ticket._id },
                {
                    $set: {
                        status,
                        resolvedBy: status === "open" ? undefined : new ObjectId(ctx.userId),
                        resolvedByEmail: status === "open" ? undefined : ctx.userEmail,
                        resolutionNote: (resolutionNote || "").trim().slice(0, 300) || undefined,
                        resolvedAt: status === "open" ? undefined : now,
                        updatedAt: now,
                    },
                }
            );

            await logGovernanceAction({
                actorId: ctx.userId,
                actorEmail: ctx.userEmail,
                action: "feedback_resolved",
                scope: ticket.scope,
                targetId: ticketId,
                summary: `Ticket maquette (${ticket.category}) marqué "${status}" sur ${ticket.scope.filiere} ${ticket.scope.groupe}`,
                metadata: { status, resolutionNote },
            });

            const updated = await db
                .collection<TemplateFeedbackTicketDB>(FEEDBACK_COLLECTION)
                .findOne({ _id: ticket._id });

            return NextResponse.json({
                success: true,
                ticket: serializeTicket(updated!),
            });
        } catch (error) {
            console.error("Error in governance/feedback PATCH:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/feedback/PATCH" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
