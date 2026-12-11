import { NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { AcademicYearTemplateDB, Cursus } from "@lib/grades/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";
import { requireAuth } from "@lib/api/request_check";

export async function GET(request: Request) {
    return instrumentApiRoute('grades/year-template-by-path/GET', async () => {
        try {
            const { errorResponse } = await requireAuth();
            if (errorResponse) return errorResponse;

            const { searchParams } = new URL(request.url);
            const cursus = searchParams.get("cursus");
            const filiere = searchParams.get("filiere");
            const groupe = searchParams.get("groupe");
            const academicYear = searchParams.get("academicYear");
            if (
                !cursus || !filiere || !groupe || !academicYear ||
                cursus.length > 16 || filiere.length > 64 || groupe.length > 64 || academicYear.length > 16
            ) {
                return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
            }
            const client = await clientPromise;
            const db = client.db();
            const collection = db.collection<AcademicYearTemplateDB>("academicYearTemplates");

            // Query by exact structural fields first, with fallback to generated code
            let template = await collection.findOne({
                cursus: cursus as Cursus,
                filiere,
                groupe,
                academicYear,
            });
            if (!template) {
                const code = `${cursus}_${filiere}_${groupe}_${academicYear}`.toUpperCase();
                template = await collection.findOne({ code });
            }

            if (!template) {
                return NextResponse.json({ error: "Template not found" }, { status: 404 });
            }
            return NextResponse.json({ success: true, template });
        } catch (error) {
            if (error instanceof Error) noticeError(error, { route: 'grades/year-template-by-path/GET' });
            return NextResponse.json({ error: "Server error" }, { status: 500 });
        }
    });
}
