import { Db } from "mongodb";

declare global {
    var _mongoIndexesEnsured: Promise<void> | undefined;
}

/**
 * Ensures critical MongoDB indexes exist once per server process.
 * Idempotent: MongoDB treats creating an existing index as a no-op.
 * Runs in the background so it never blocks cold-start requests.
 */
export function ensureMongoIndexes(db: Db): Promise<void> {
    if (global._mongoIndexesEnsured) {
        return global._mongoIndexesEnsured;
    }

    const promise = (async () => {
        try {
            await Promise.all([
                // users
                db.collection("users").createIndex({ email: 1 }, { background: true }),
                db.collection("users").createIndex({ studentNumber: 1 }, { background: true, sparse: true }),
                db.collection("users").createIndex({ rankingStatus: 1 }, { background: true, sparse: true }),

                // userSemesters
                db.collection("userSemesters").createIndex(
                    { userId: 1, academicYear: -1, semester: 1 },
                    { background: true }
                ),
                db.collection("userSemesters").createIndex(
                    { filiere: 1, semester: 1, academicYear: 1, updatedAt: -1 },
                    { background: true }
                ),
                db.collection("userSemesters").createIndex(
                    { cursus: 1, semester: 1, academicYear: 1, updatedAt: -1 },
                    { background: true }
                ),
                db.collection("userSemesters").createIndex(
                    { templateId: 1 },
                    { background: true }
                ),

                // gradesStats
                db.collection("gradesStats").createIndex(
                    { name: 1, semester: 1, academicYear: 1, date: -1 },
                    { background: true }
                ),

                // academicProfiles
                db.collection("academicProfiles").createIndex(
                    { userId: 1 },
                    { background: true }
                ),

                // academicYearTemplates
                db.collection("academicYearTemplates").createIndex(
                    { cursus: 1, filiere: 1, groupe: 1, academicYear: 1 },
                    { background: true }
                ),

                // officialRankings
                db.collection("officialRankings").createIndex(
                    { cursus: 1, filiere: 1, academicYear: 1 },
                    { background: true }
                ),
                db.collection("officialRankings").createIndex(
                    { "entries.studentNumber": 1 },
                    { background: true }
                ),

                // rankingReports
                db.collection("rankingReports").createIndex(
                    { reportedUserId: 1, academicYear: 1, semester: 1 },
                    { background: true }
                ),
                db.collection("rankingReports").createIndex(
                    { reporterUserId: 1, reportedUserId: 1, academicYear: 1, semester: 1 },
                    { background: true }
                ),

                // delegateRoles
                db.collection("delegateRoles").createIndex(
                    { userId: 1, active: 1 },
                    { background: true }
                ),
                db.collection("delegateRoles").createIndex(
                    { "scope.academicYear": 1, "scope.cursus": 1, "scope.filiere": 1, active: 1 },
                    { background: true }
                ),

                // governanceRequests
                db.collection("governanceRequests").createIndex(
                    { status: 1, type: 1, createdAt: -1 },
                    { background: true }
                ),
                db.collection("governanceRequests").createIndex(
                    { requesterId: 1, createdAt: -1 },
                    { background: true }
                ),

                // governanceAuditLogs
                db.collection("governanceAuditLogs").createIndex(
                    { createdAt: -1 },
                    { background: true }
                ),
                db.collection("governanceAuditLogs").createIndex(
                    { "scope.academicYear": 1, "scope.cursus": 1, "scope.filiere": 1, createdAt: -1 },
                    { background: true }
                ),

                // delegateAnnouncements
                db.collection("delegateAnnouncements").createIndex(
                    { "scope.academicYear": 1, "scope.cursus": 1, "scope.filiere": 1, expiresAt: 1 },
                    { background: true }
                ),

                // templateFeedback
                db.collection("templateFeedback").createIndex(
                    { "scope.academicYear": 1, "scope.cursus": 1, "scope.filiere": 1, "scope.groupe": 1, status: 1 },
                    { background: true }
                ),

                // mobilityProfiles
                db.collection("mobilityProfiles").createIndex(
                    { userId: 1 },
                    { background: true }
                ),
                db.collection("mobilityProfiles").createIndex(
                    { academicYear: 1 },
                    { background: true, sparse: true }
                ),

                // emailLogs & campaigns
                db.collection("emailLogs").createIndex(
                    { sentAt: -1 },
                    { background: true }
                ),
                db.collection("emailLogs").createIndex(
                    { userId: 1, type: 1, academicYear: 1 },
                    { background: true }
                ),
                db.collection("emailCampaigns").createIndex(
                    { status: 1, createdAt: 1 },
                    { background: true }
                ),
                db.collection("emailCampaignRecipients").createIndex(
                    { campaignId: 1, status: 1 },
                    { background: true }
                ),
                db.collection("emailCampaignRecipients").createIndex(
                    { userId: 1, campaignId: 1 },
                    { background: true }
                ),
                db.collection("magicLoginTokens").createIndex(
                    { tokenHash: 1 },
                    { background: true, unique: true }
                ),
                db.collection("magicLoginTokens").createIndex(
                    { expiresAt: 1 },
                    { background: true, expireAfterSeconds: 0 }
                ),
            ]);
        } catch (error) {
            // Never crash app startup if index creation encounters a transient error
            console.error("[MongoDB] Index creation warning:", error);
            global._mongoIndexesEnsured = undefined;
        }
    })();

    global._mongoIndexesEnsured = promise;
    return promise;
}
