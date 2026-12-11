import { Db, ObjectId } from "mongodb";

const DELETED_LABEL = "Compte supprimé";

/**
 * RGPD erasure of every piece of data tied to a user.
 *
 * - Personal data the user owns is deleted (grades, profile, tokens, email campaign rows…).
 * - Records that other people rely on (audit trail, announcements, feedback tickets,
 *   reviewed requests) are kept but anonymised: name/email are replaced.
 * - The user document is deleted LAST, so a partial failure can be retried safely:
 *   every step is idempotent and the user can call the deletion again.
 *
 * Deleting the user document also revokes every active JWT session
 * (the NextAuth `jwt` callback rejects tokens whose user no longer exists).
 */
export async function deleteUserData(db: Db, user: { _id: ObjectId; email?: string | null }): Promise<void> {
    const userId = user._id;
    const email = user.email || null;

    await Promise.all([
        // ---- Owned personal data: delete ----
        db.collection("userSemesters").deleteMany({
            $or: [{ userId }, ...(email ? [{ userEmail: email }] : [])],
        }),
        db.collection("academicProfiles").deleteMany({ userId }),
        db.collection("accounts").deleteMany({ userId }),
        db.collection("sessions").deleteMany({ userId }),
        db.collection("mobilityProfiles").deleteMany({ userId }),
        db.collection("delegateRoles").deleteMany({ userId }),
        db.collection("magicLoginTokens").deleteMany({
            $or: [{ userId }, ...(email ? [{ email }] : [])],
        }),
        db.collection("emailCampaignRecipients").deleteMany({ userId }),
        db.collection("emailLogs").deleteMany({
            $or: [{ userId }, ...(email ? [{ to: email }] : [])],
        }),
        db.collection("rankingReports").deleteMany({
            $or: [{ reporterUserId: userId }, { reportedUserId: userId }],
        }),
        db.collection("governanceRequests").deleteMany({
            requesterId: userId,
            status: "pending",
        }),

        // ---- Aggregated statistics: remove the user's ranking rows ----
        db.collection("gradesStats").updateMany(
            { "studentRankings.userId": userId },
            { $pull: { studentRankings: { userId } } } as never
        ),
        db.collection("gradesStats").updateMany(
            { "ue.studentRankings.userId": userId },
            { $pull: { "ue.$[].studentRankings": { userId } } } as never
        ),
        db.collection("gradesStats").updateMany(
            { "modules.studentRankings.userId": userId },
            { $pull: { "modules.$[].studentRankings": { userId } } } as never
        ),

        // ---- Shared records: anonymise ----
        db.collection("governanceRequests").updateMany(
            { requesterId: userId },
            { $set: { requesterEmail: "", requesterName: DELETED_LABEL } }
        ),
        db.collection("governanceRequests").updateMany(
            { reviewedBy: userId },
            { $set: { reviewedByEmail: "" } }
        ),
        db.collection("governanceAuditLogs").updateMany(
            { actorId: userId },
            { $set: { actorEmail: "" } }
        ),
        db.collection("delegateAnnouncements").updateMany(
            { authorId: userId },
            { $set: { authorEmail: "", authorName: DELETED_LABEL } }
        ),
        db.collection("templateFeedbackTickets").updateMany(
            { reporterId: userId },
            { $set: { reporterEmail: "", reporterName: DELETED_LABEL } }
        ),
        db.collection("templateFeedbackTickets").updateMany(
            { resolvedBy: userId },
            { $set: { resolvedByEmail: "" } }
        ),
    ]);

    // Last: the account itself
    await db.collection("users").deleteOne({ _id: userId });
}
