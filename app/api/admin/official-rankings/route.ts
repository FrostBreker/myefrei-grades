import { NextResponse } from "next/server";
import {
    deleteOfficialRankingCohort,
    listOfficialRankingCohortsSummary,
    parseOfficialRankingEntriesText,
    upsertOfficialRankingCohort
} from "@lib/grades/officialRankingService";
import { Cursus, Filiere, OfficialRankingEntry } from "@lib/grades/types";
import { requireAdmin } from "@lib/api/request_check";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

/**
 * GET - List all imported official jury ranking cohorts (admin only)
 */
export async function GET() {
    return instrumentApiRoute("admin/official-rankings/GET", async () => {
        try {
            const { errorResponse } = await requireAdmin();
            if (errorResponse) return errorResponse;

            const cohorts = await listOfficialRankingCohortsSummary();

            return NextResponse.json({
                success: true,
                cohorts
            });
        } catch (error) {
            console.error("Error listing official rankings:", error);
            if (error instanceof Error) noticeError(error, { route: "admin/official-rankings/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

/**
 * POST - Import or update an official jury ranking cohort (admin only)
 */
export async function POST(request: Request) {
    return instrumentApiRoute("admin/official-rankings/POST", async () => {
        try {
            const { errorResponse } = await requireAdmin();
            if (errorResponse) return errorResponse;

            const { cursus, filiere, academicYear, label, source, rawData, entries } = await request.json();

            if (!cursus || !filiere || !academicYear) {
                return NextResponse.json(
                    { error: "Cursus, filière et année académique sont requis" },
                    { status: 400 }
                );
            }

            let parsedEntries: OfficialRankingEntry[] = [];
            if (Array.isArray(entries) && entries.length > 0) {
                parsedEntries = entries;
            } else if (typeof rawData === "string" && rawData.trim().length > 0) {
                parsedEntries = parseOfficialRankingEntriesText(rawData);
            } else {
                return NextResponse.json(
                    { error: "Veuillez fournir les données du classement (CSV, copier-coller Excel ou JSON)" },
                    { status: 400 }
                );
            }

            if (parsedEntries.length === 0) {
                return NextResponse.json(
                    { error: "Aucune ligne étudiant valide n'a pu être lue" },
                    { status: 400 }
                );
            }

            const cohort = await upsertOfficialRankingCohort({
                cursus: cursus as Cursus,
                filiere: filiere as Filiere,
                academicYear: String(academicYear).trim(),
                label,
                source,
                entries: parsedEntries
            });

            return NextResponse.json({
                success: true,
                cohort,
                importedCount: parsedEntries.length
            });
        } catch (error) {
            console.error("Error importing official rankings:", error);
            if (error instanceof Error) {
                noticeError(error, { route: "admin/official-rankings/POST" });
                return NextResponse.json({ error: error.message || "Erreur serveur" }, { status: 400 });
            }
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

/**
 * DELETE - Remove an official jury ranking cohort (admin only)
 */
export async function DELETE(request: Request) {
    return instrumentApiRoute("admin/official-rankings/DELETE", async () => {
        try {
            const { errorResponse } = await requireAdmin();
            if (errorResponse) return errorResponse;

            const { searchParams } = new URL(request.url);
            const id = searchParams.get("id");

            if (!id) {
                return NextResponse.json({ error: "ID requis" }, { status: 400 });
            }

            const deleted = await deleteOfficialRankingCohort(id);
            if (!deleted) {
                return NextResponse.json({ error: "Classement non trouvé" }, { status: 404 });
            }

            return NextResponse.json({
                success: true,
                message: "Classement supprimé"
            });
        } catch (error) {
            console.error("Error deleting official ranking:", error);
            if (error instanceof Error) noticeError(error, { route: "admin/official-rankings/DELETE" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
