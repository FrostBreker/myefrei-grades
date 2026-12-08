import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import {
    canSubmitOfficialRanking,
    getGovernanceContext,
} from "@lib/governance/permissions";
import {
    createGovernanceRequest,
    getPendingRequestsCounts,
    listGovernanceRequests,
    reviewGovernanceRequest,
} from "@lib/governance/requestService";
import {
    GovernanceRequestStatus,
    GovernanceRequestType,
} from "@lib/governance/types";
import {
    computeCohortStats,
    parseOfficialRankingEntriesText,
} from "@lib/grades/officialRankingService";
import { Cursus } from "@lib/grades/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/requests/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx) {
                return NextResponse.json({ error: "Authentification requise" }, { status: 401 });
            }

            const { searchParams } = new URL(request.url);
            const mine = searchParams.get("mine") === "true";
            const status = (searchParams.get("status") || "all") as GovernanceRequestStatus | "all";
            const type = (searchParams.get("type") || "all") as GovernanceRequestType | "all";

            if (mine) {
                const requests = await listGovernanceRequests({
                    requesterId: ctx.userId,
                    status,
                    type,
                });
                return NextResponse.json({ success: true, requests });
            }

            if (!ctx.isAdmin) {
                return NextResponse.json({ error: "Accès réservé aux administrateurs" }, { status: 403 });
            }

            const [requests, pendingCounts] = await Promise.all([
                listGovernanceRequests({ status, type }),
                getPendingRequestsCounts(),
            ]);

            return NextResponse.json({ success: true, requests, pendingCounts });
        } catch (error) {
            console.error("Error in governance/requests GET:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/requests/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function POST(request: NextRequest) {
    return instrumentApiRoute("governance/requests/POST", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx) {
                return NextResponse.json({ error: "Authentification requise" }, { status: 401 });
            }

            const body = await request.json();
            const type = body.type as GovernanceRequestType;

            if (type === "path_request") {
                const cursus = body.cursus as Cursus;
                const filiere = String(body.filiere || "").trim().toUpperCase();
                const groupe = String(body.groupe || "").trim().toUpperCase();
                const academicYear = String(body.academicYear || "").trim();
                const branchesRaw = Array.isArray(body.branches)
                    ? body.branches.map((b: unknown) => String(b).trim().toUpperCase()).filter(Boolean)
                    : [];
                const syllabusNotes = String(body.syllabusNotes || "").trim();
                const reason = String(body.reason || "").trim();
                const volunteerAsDelegate = Boolean(body.volunteerAsDelegate);

                if (
                    (cursus !== "PGE" && cursus !== "PEX") ||
                    !filiere ||
                    !groupe ||
                    !/^\d{4}-\d{4}$/.test(academicYear)
                ) {
                    return NextResponse.json(
                        {
                            error:
                                "Veuillez renseigner un cursus (PGE/PEX), une filière, un groupe et une année académique valide (ex: 2026-2027).",
                        },
                        { status: 400 }
                    );
                }

                // Check if template already exists
                const client = await clientPromise;
                const db = client.db();
                const existingCode = `${cursus}_${filiere}_${groupe}_${academicYear}`.toUpperCase();
                const existingTemplate = await db
                    .collection("academicYearTemplates")
                    .findOne({ code: existingCode });

                if (existingTemplate) {
                    return NextResponse.json(
                        { error: `Le parcours ${filiere} ${groupe} (${academicYear}) existe déjà !` },
                        { status: 409 }
                    );
                }

                const created = await createGovernanceRequest({
                    actor: ctx,
                    type: "path_request",
                    scope: { academicYear, cursus, filiere, groupe },
                    reason: reason || syllabusNotes || undefined,
                    pathRequestPayload: {
                        branches: branchesRaw.length > 0 ? branchesRaw : ["A"],
                        syllabusNotes: syllabusNotes || undefined,
                        volunteerAsDelegate,
                    },
                });

                return NextResponse.json({ success: true, request: created });
            }

            if (type === "official_ranking_submission") {
                const cursus = body.cursus as Cursus;
                const filiere = String(body.filiere || "").trim();
                const academicYear = String(body.academicYear || "").trim();
                const label = String(body.label || "").trim();
                const source = String(body.source || "").trim();
                const rawText = String(body.rawText || "");
                const reason = String(body.reason || "").trim();

                if ((cursus !== "PGE" && cursus !== "PEX") || !filiere || !academicYear || !rawText.trim()) {
                    return NextResponse.json(
                        { error: "Champs requis manquants (cursus, filière, année, données)" },
                        { status: 400 }
                    );
                }

                const promoScope = { academicYear, cursus, filiere };
                if (!canSubmitOfficialRanking(ctx, promoScope)) {
                    return NextResponse.json(
                        { error: "Seul un Chef de promo de cette promotion peut soumettre ce classement officiel" },
                        { status: 403 }
                    );
                }

                const entries = parseOfficialRankingEntriesText(rawText);
                if (entries.length === 0) {
                    return NextResponse.json(
                        { error: "Aucune ligne valide détectée dans les données collées" },
                        { status: 400 }
                    );
                }

                const stats = computeCohortStats(entries);
                const created = await createGovernanceRequest({
                    actor: ctx,
                    type: "official_ranking_submission",
                    scope: promoScope,
                    reason: reason || undefined,
                    officialRankingPayload: {
                        label: label || `Décisions du jury ${filiere} ${academicYear}`,
                        source: source || undefined,
                        entries,
                        stats,
                    },
                });

                return NextResponse.json({
                    success: true,
                    request: created,
                    stats,
                    entriesCount: entries.length,
                });
            }

            return NextResponse.json({ error: "Type de requête non supporté ici" }, { status: 400 });
        } catch (error) {
            const msg = error instanceof Error ? error.message : "Erreur serveur";
            if (error instanceof Error) noticeError(error, { route: "governance/requests/POST" });
            return NextResponse.json({ error: msg }, { status: 400 });
        }
    });
}

export async function PATCH(request: NextRequest) {
    return instrumentApiRoute("governance/requests/PATCH", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.isAdmin) {
                return NextResponse.json({ error: "Accès réservé aux administrateurs" }, { status: 403 });
            }

            const body = await request.json();
            const { requestId, decision, reviewNote, syncUsersOnTemplateChange } = body as {
                requestId?: string;
                decision?: "approved" | "rejected";
                reviewNote?: string;
                syncUsersOnTemplateChange?: boolean;
            };

            if (!requestId || (decision !== "approved" && decision !== "rejected")) {
                return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
            }

            const result = await reviewGovernanceRequest({
                admin: ctx,
                requestId,
                decision,
                reviewNote,
                syncUsersOnTemplateChange,
            });

            return NextResponse.json({
                success: true,
                request: result.request,
                detail: result.detail,
            });
        } catch (error) {
            const msg = error instanceof Error ? error.message : "Erreur serveur";
            if (error instanceof Error) noticeError(error, { route: "governance/requests/PATCH" });
            return NextResponse.json({ error: msg }, { status: 400 });
        }
    });
}
