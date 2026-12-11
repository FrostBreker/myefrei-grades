import { NextResponse } from "next/server";
import { z } from "zod";
import clientPromise from "@lib/mongodb";

export { containsMongoOperator } from "./mongoOperators";

/**
 * Parse a JSON request body against a zod schema.
 * Returns a ready-to-send 400 response when the body is missing, malformed or invalid.
 */
export async function parseJsonBody<T>(
    request: Request,
    schema: z.ZodType<T>
): Promise<{ data: T; errorResponse: null } | { data: null; errorResponse: NextResponse }> {
    let raw: unknown;
    try {
        raw = await request.json();
    } catch {
        return {
            data: null,
            errorResponse: NextResponse.json({ error: "Corps de requête JSON invalide" }, { status: 400 }),
        };
    }

    const result = schema.safeParse(raw);
    if (!result.success) {
        const first = result.error.issues[0];
        const field = first?.path.join(".") || "requête";
        return {
            data: null,
            errorResponse: NextResponse.json(
                { error: `Paramètre invalide : ${field}` },
                { status: 400 }
            ),
        };
    }
    return { data: result.data, errorResponse: null };
}

// ---- Shared field schemas ----

/** Short identifier-like label (filière, groupe, branche…). */
export const labelSchema = z.string().trim().min(1).max(64);
export const cursusSchema = z.enum(["PGE", "PEX"]);
export const academicYearSchema = z.string().trim().regex(/^\d{4}-\d{4}$/, "Format attendu : 2025-2026");
export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, "Identifiant invalide");

/** Body used to create / set an academic path (student self-service and admin). */
export const academicPathInputSchema = z.object({
    cursus: cursusSchema,
    filiere: labelSchema,
    groupe: labelSchema,
    branch: z.string().trim().max(64).optional().nullable(),
    academicYear: academicYearSchema.optional().nullable(),
    setAsActive: z.boolean().optional(),
});
export type AcademicPathInput = z.infer<typeof academicPathInputSchema>;

/**
 * Ensures an academic year template exists for this exact path, so students
 * cannot enrol in arbitrary, non-existent promos / groups.
 */
export async function academicPathTemplateExists(path: {
    cursus: string;
    filiere: string;
    groupe: string;
    academicYear: string;
}): Promise<boolean> {
    const client = await clientPromise;
    const db = client.db();
    const template = await db.collection("academicYearTemplates").findOne(
        {
            cursus: path.cursus,
            filiere: path.filiere,
            groupe: path.groupe,
            academicYear: path.academicYear,
        },
        { projection: { _id: 1 } }
    );
    return Boolean(template);
}

export function unknownPathResponse(): NextResponse {
    return NextResponse.json(
        { error: "Ce parcours n'existe pas pour cette année académique" },
        { status: 400 }
    );
}
