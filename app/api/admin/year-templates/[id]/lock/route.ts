import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { getGovernanceContext } from "@lib/governance/permissions";
import { logGovernanceAction } from "@lib/governance/auditService";
import { AcademicYearTemplateDB } from "@lib/grades/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

interface RouteParams {
    params: Promise<{ id: string }>;
}

/**
 * PATCH - Admin toggle to lock or unlock a specific semester (1 or 2) on a year template.
 * When locked, delegates can no longer edit directly and must submit a validation request.
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
    return instrumentApiRoute("admin/year-templates/[id]/lock/PATCH", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.isAdmin) {
                return NextResponse.json({ error: "Accès réservé aux administrateurs" }, { status: 403 });
            }

            const { id } = await params;
            if (!ObjectId.isValid(id)) {
                return NextResponse.json({ error: "Identifiant de template invalide" }, { status: 400 });
            }

            const body = await request.json();
            const { semester, locked } = body as { semester?: number; locked?: boolean };
            if ((semester !== 1 && semester !== 2) || typeof locked !== "boolean") {
                return NextResponse.json(
                    { error: "semester (1 ou 2) et locked (boolean) requis" },
                    { status: 400 }
                );
            }

            const client = await clientPromise;
            const db = client.db();

            const template = await db
                .collection<AcademicYearTemplateDB>("academicYearTemplates")
                .findOne({ _id: new ObjectId(id) });

            if (!template) {
                return NextResponse.json({ error: "Template introuvable" }, { status: 404 });
            }

            const now = new Date();
            const updatedSemesters = template.semesters.map((s) =>
                s.semester === semester
                    ? {
                          ...s,
                          locked,
                          lockedAt: locked ? now : undefined,
                          lockedBy: locked ? ctx.userEmail : undefined,
                      }
                    : s
            );

            await db.collection<AcademicYearTemplateDB>("academicYearTemplates").updateOne(
                { _id: template._id },
                {
                    $set: {
                        semesters: updatedSemesters,
                        updatedAt: now,
                    },
                }
            );

            await logGovernanceAction({
                actorId: ctx.userId,
                actorEmail: ctx.userEmail,
                action: "template_semester_lock_toggled",
                scope: {
                    academicYear: template.academicYear,
                    cursus: template.cursus,
                    filiere: template.filiere,
                    groupe: template.groupe,
                },
                targetId: id,
                summary: `Semestre S${semester} de ${template.name} ${locked ? "verrouillé" : "déverrouillé"} pour les délégués`,
            });

            return NextResponse.json({
                success: true,
                semester,
                locked,
                message: `Semestre ${semester} ${locked ? "verrouillé" : "déverrouillé"}`,
            });
        } catch (error) {
            console.error("Error toggling template semester lock:", error);
            if (error instanceof Error) noticeError(error, { route: "admin/year-templates/[id]/lock/PATCH" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
