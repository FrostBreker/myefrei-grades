import { NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { requireAuth } from "@lib/api/request_check";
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
            await Promise.all([
                // 1. User semesters (by ObjectId + fallback by email)
                db.collection('userSemesters').deleteMany({
                    $or: [
                        { userId: userObjectId },
                        ...(user.email ? [{ userEmail: user.email }] : []),
                    ],
                }),
                // 2. Academic profile (userId is stored as ObjectId)
                db.collection('academicProfiles').deleteMany({ userId: userObjectId }),
                // 3. NextAuth OAuth accounts & sessions so user can re-sign up cleanly
                db.collection('accounts').deleteMany({ userId: userObjectId }),
                db.collection('sessions').deleteMany({ userId: userObjectId }),
                // 4. Mobility profile
                db.collection('mobilityProfiles').deleteMany({ userId: userObjectId }),
                // 5. Delegate roles
                db.collection('delegateRoles').deleteMany({ userId: userObjectId }),
                // 6. Ranking reports (as reporter or reported)
                db.collection('rankingReports').deleteMany({
                    $or: [
                        { reporterUserId: userObjectId },
                        { reportedUserId: userObjectId },
                    ],
                }),
                // 7. Pending governance requests
                db.collection('governanceRequests').deleteMany({
                    requesterId: userObjectId,
                    status: "pending",
                }),
            ]);

            // 8. Delete user account
            await db.collection('users').deleteOne({ _id: userObjectId });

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
