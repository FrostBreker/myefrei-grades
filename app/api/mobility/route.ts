import {NextRequest, NextResponse} from "next/server";
import clientPromise from "@lib/mongodb";
import {requestAuthCheck} from "@lib/api/request_check";
import {UserDB} from "@lib/user/types";
import {getMobilityOverviewForUser, saveMobilityProfile} from "@lib/mobility/mobilityService";

async function getAuthenticatedUserId(): Promise<string | NextResponse> {
    const session = await requestAuthCheck();
    if (!session || !session.user?.email) {
        return NextResponse.json({error: "Non authentifié"}, {status: 401});
    }

    const client = await clientPromise;
    const db = client.db();
    const user = await db.collection<UserDB>("users").findOne({email: session.user.email});
    if (!user) {
        return NextResponse.json({error: "Utilisateur non trouvé"}, {status: 404});
    }

    return user._id.toString();
}

export async function GET() {
    try {
        const userIdOrRes = await getAuthenticatedUserId();
        if (userIdOrRes instanceof NextResponse) return userIdOrRes;

        const overview = await getMobilityOverviewForUser(userIdOrRes);
        return NextResponse.json(overview);
    } catch (error) {
        console.error("Error in GET /api/mobility:", error);
        return NextResponse.json({error: "Erreur lors du chargement de la mobilité"}, {status: 500});
    }
}

export async function PUT(req: NextRequest) {
    try {
        const userIdOrRes = await getAuthenticatedUserId();
        if (userIdOrRes instanceof NextResponse) return userIdOrRes;

        const body = await req.json();
        await saveMobilityProfile(userIdOrRes, body);
        const overview = await getMobilityOverviewForUser(userIdOrRes);
        return NextResponse.json(overview);
    } catch (error) {
        console.error("Error in PUT /api/mobility:", error);
        return NextResponse.json({error: "Erreur lors de la sauvegarde des vœux"}, {status: 500});
    }
}
