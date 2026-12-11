import { NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { requireAuth } from "@lib/api/request_check";
import { deleteUserData } from "@lib/user/deleteUserData";
import { instrumentApiRoute, noticeError, recordCustomEvent } from "@lib/newrelic";

export async function DELETE() {
    return instrumentApiRoute('user/delete/DELETE', async () => {
        try {
            const { session, errorResponse } = await requireAuth();
            if (errorResponse) return errorResponse;

            const client = await clientPromise;
            const db = client.db();

            // Get user to find their ID
            const user = await db.collection('users').findOne({ email: session.user?.email });
            if (!user) {
                return NextResponse.json({ error: "Utilisateur non trouvé" }, { status: 404 });
            }

            const userObjectId = user._id;
            const userIdStr = userObjectId.toString();

            // Complete RGPD deletion across all user-related collections
            await deleteUserData(db, { _id: userObjectId, email: user.email });

            // Record custom event for account deletion tracking
            recordCustomEvent('AccountDeletion', { userId: userIdStr });

            return NextResponse.json({ success: true, message: "Compte supprimé avec succès" });
        } catch (error) {
            console.error("Error deleting account:", error);
            if (error instanceof Error) noticeError(error, { route: 'user/delete/DELETE' });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
