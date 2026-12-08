import {NextRequest, NextResponse} from "next/server";
import {requestAdminCheck} from "@lib/api/request_check";
import {
    deleteMobilityDestination,
    deleteMobilityMajor,
    getMobilityDestinations,
    getMobilityMajors,
    resetDefaultDestinations,
    resetDefaultMajors,
    upsertMobilityDestination,
    upsertMobilityMajor,
} from "@lib/mobility/mobilityService";

export async function GET() {
    try {
        const session = await requestAdminCheck();
        if (!session) {
            return NextResponse.json({error: "Accès réservé aux administrateurs"}, {status: 403});
        }

        const [destinations, majors] = await Promise.all([
            getMobilityDestinations(),
            getMobilityMajors(),
        ]);
        return NextResponse.json({destinations, majors});
    } catch (error) {
        console.error("Error in GET /api/admin/mobility:", error);
        return NextResponse.json({error: "Erreur serveur"}, {status: 500});
    }
}

export async function PUT(req: NextRequest) {
    try {
        const session = await requestAdminCheck();
        if (!session) {
            return NextResponse.json({error: "Accès réservé aux administrateurs"}, {status: 403});
        }

        const body = await req.json();

        // Major operations
        if (body.resource === "major") {
            if (body.action === "reset") {
                const majors = await resetDefaultMajors();
                return NextResponse.json({majors});
            }

            if (!body.slug || !body.name) {
                return NextResponse.json({error: "Champs requis manquants (slug, name)"}, {status: 400});
            }

            const track = body.track === "CLASSIQUE" ? "CLASSIQUE" : "APPRENTISSAGE";
            const saved = await upsertMobilityMajor({
                slug: String(body.slug).trim().toLowerCase(),
                name: String(body.name).trim(),
                shortName: String(body.shortName || body.name).trim(),
                track,
                startLevel: body.startLevel === "I2" ? "I2" : track === "CLASSIQUE" ? "I2" : "I1",
                isEnglish: Boolean(body.isEnglish),
                description: String(body.description || "").trim(),
                isOpen: body.isOpen !== undefined ? Boolean(body.isOpen) : true,
            });

            const majors = await getMobilityMajors();
            return NextResponse.json({major: saved, majors});
        }

        // Destination operations
        if (body.action === "reset") {
            const destinations = await resetDefaultDestinations();
            return NextResponse.json({destinations});
        }

        if (!body.slug || !body.country || !body.city) {
            return NextResponse.json({error: "Champs requis manquants (slug, country, city)"}, {status: 400});
        }

        const saved = await upsertMobilityDestination({
            slug: String(body.slug).trim().toLowerCase(),
            country: String(body.country).trim(),
            city: String(body.city).trim(),
            universityName: String(body.universityName || "").trim(),
            region: body.region || "Europe",
            flag: String(body.flag || "🌍").trim(),
            isEU: Boolean(body.isEU),
            isOpen: body.isOpen !== undefined ? Boolean(body.isOpen) : true,
            quotaMin: Math.max(0, Number(body.quotaMin) || 0),
            quotaMax: Math.max(0, Number(body.quotaMax) || 0),
            additionalCostEur: Math.max(0, Number(body.additionalCostEur) || 0),
            minPassportExpiry: String(body.minPassportExpiry || "").trim(),
            financialProofEur: Math.max(0, Number(body.financialProofEur) || 0),
            financialProofNote: String(body.financialProofNote || "Non spécifiée").trim(),
            medicalExamRequired: Boolean(body.medicalExamRequired),
            englishRequirement: String(body.englishRequirement || "").trim(),
            selectivity: body.selectivity || "moyenne",
            refAverage2029: Number(body.refAverage2029) || 0,
            refRankMin: Math.max(1, Number(body.refRankMin) || 1),
            refRankMax: Math.max(1, Number(body.refRankMax) || 360),
            refNotes: String(body.refNotes || "").trim(),
        });

        const destinations = await getMobilityDestinations();
        return NextResponse.json({destination: saved, destinations});
    } catch (error) {
        console.error("Error in PUT /api/admin/mobility:", error);
        return NextResponse.json({error: "Erreur lors de la mise à jour"}, {status: 500});
    }
}

export async function DELETE(req: NextRequest) {
    try {
        const session = await requestAdminCheck();
        if (!session) {
            return NextResponse.json({error: "Accès réservé aux administrateurs"}, {status: 403});
        }

        const {searchParams} = new URL(req.url);
        const slug = searchParams.get("slug");
        const resource = searchParams.get("resource");
        if (!slug) {
            return NextResponse.json({error: "Paramètre slug manquant"}, {status: 400});
        }

        if (resource === "major") {
            await deleteMobilityMajor(slug);
            const majors = await getMobilityMajors();
            return NextResponse.json({majors});
        }

        await deleteMobilityDestination(slug);
        const destinations = await getMobilityDestinations();
        return NextResponse.json({destinations});
    } catch (error) {
        console.error("Error in DELETE /api/admin/mobility:", error);
        return NextResponse.json({error: "Erreur lors de la suppression"}, {status: 500});
    }
}
