import { ObjectId } from "mongodb";
import clientPromise from "@lib/mongodb";
import { AcademicProfileDB, AcademicYearTemplateDB, UserSemesterDB } from "@lib/grades/types";
import { getCurrentAcademicYear, isGradeEntryFilled } from "@lib/grades/utils";
import {
    EmailCampaignDB,
    EmailCampaignRecipientDB,
    EmailCampaignType,
    EmailLogDB,
    getSuggestedNextFiliere,
} from "./types";
import { buildUnsubscribeUrl, createMagicLoginToken } from "./tokens";
import {
    RenderedEmail,
    renderMissingPathEmail,
    renderSemesterReminderEmail,
    renderYearTransitionEmail,
} from "./templates";
import { EmailRateLimitError, sendMarketingEmail } from "./resend";

const CAMPAIGNS_COLLECTION = "emailCampaigns";
const RECIPIENTS_COLLECTION = "emailCampaignRecipients";
const LOGS_COLLECTION = "emailLogs";
const LOCKS_COLLECTION = "systemLocks";
const LOCK_ID = "email_campaign_processor";
const LOCK_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_DAILY_LIMIT = 95;
const SEND_THROTTLE_MS = 600; // Stay well under Resend's 2 req/sec limit

export interface AvailableFiliereSummary {
    cursus: string;
    filiere: string;
    groupes: string[];
}

export interface EligibleRecipientCandidate {
    userId: ObjectId;
    email: string;
    firstName: string;
    lastName?: string;
    studentNumber?: string;
    previousPath?: {
        cursus: string;
        filiere: string;
        groupe: string;
        branch?: string;
        academicYear: string;
    };
    activePath?: {
        cursus: string;
        filiere: string;
        groupe: string;
        branch?: string;
        academicYear: string;
    };
}

export interface DailyQuotaStatus {
    sentLast24h: number;
    dailyLimit: number;
    remainingToday: number;
    nextSlotAvailableAt: string | null;
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function isValidEmailAddress(email: unknown): email is string {
    return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Fetch available cursus/filieres/groupes for an academic year from templates.
 */
export async function getAvailableFilieresForYear(
    academicYear: string
): Promise<AvailableFiliereSummary[]> {
    const client = await clientPromise;
    const db = client.db();

    const templates = await db
        .collection<AcademicYearTemplateDB>("academicYearTemplates")
        .find(
            { academicYear },
            { projection: { cursus: 1, filiere: 1, groupe: 1 } }
        )
        .toArray();

    const map = new Map<string, { cursus: string; filiere: string; groupes: Set<string> }>();
    for (const tpl of templates) {
        const key = `${tpl.cursus}::${tpl.filiere}`;
        let entry = map.get(key);
        if (!entry) {
            entry = { cursus: tpl.cursus, filiere: tpl.filiere, groupes: new Set() };
            map.set(key, entry);
        }
        if (tpl.groupe) entry.groupes.add(tpl.groupe);
    }

    return Array.from(map.values())
        .map((e) => ({
            cursus: e.cursus,
            filiere: e.filiere,
            groupes: Array.from(e.groupes).sort(),
        }))
        .sort((a, b) => a.cursus.localeCompare(b.cursus) || a.filiere.localeCompare(b.filiere));
}

/**
 * Count emails sent in the last 24 hours (from MongoDB emailLogs).
 */
export async function getDailyQuotaStatus(
    dailyLimit: number = DEFAULT_DAILY_LIMIT
): Promise<DailyQuotaStatus> {
    const client = await clientPromise;
    const db = client.db();

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentLogs = await db
        .collection<EmailLogDB>(LOGS_COLLECTION)
        .find(
            { sentAt: { $gte: since }, status: "sent" },
            { projection: { sentAt: 1 }, sort: { sentAt: 1 } }
        )
        .toArray();

    const sentLast24h = recentLogs.length;
    const remainingToday = Math.max(0, dailyLimit - sentLast24h);
    const oldestInWindow = recentLogs[0]?.sentAt;
    const nextSlotAvailableAt =
        remainingToday === 0 && oldestInWindow
            ? new Date(new Date(oldestInWindow).getTime() + 24 * 60 * 60 * 1000).toISOString()
            : null;

    return {
        sentLast24h,
        dailyLimit,
        remainingToday,
        nextSlotAvailableAt,
    };
}

/**
 * Find eligible recipients for a given campaign type & academic year.
 * Excludes unsubscribed users and (optionally) users already emailed for this type + academicYear.
 */
export async function findEligibleRecipients(params: {
    type: EmailCampaignType;
    academicYear: string;
    semester?: number;
    excludeAlreadySent?: boolean;
}): Promise<EligibleRecipientCandidate[]> {
    const client = await clientPromise;
    const db = client.db();
    const { type, academicYear, semester = 1, excludeAlreadySent = true } = params;

    // 1. Load all non-unsubscribed users with valid emails
    const users = await db
        .collection("users")
        .find(
            {
                email: { $exists: true, $type: "string", $ne: "" },
                emailMarketingUnsubscribed: { $ne: true },
            },
            {
                projection: {
                    _id: 1,
                    email: 1,
                    name: 1,
                    firstName: 1,
                    lastName: 1,
                    studentNumber: 1,
                    role: 1,
                },
            }
        )
        .toArray();

    // 2. Load already-sent userIds for this campaign type + academicYear (non-test)
    const alreadySentUserIds = new Set<string>();
    if (excludeAlreadySent) {
        const sentLogs = await db
            .collection<EmailLogDB>(LOGS_COLLECTION)
            .find(
                {
                    type,
                    academicYear,
                    isTest: false,
                    status: "sent",
                    userId: { $exists: true },
                },
                { projection: { userId: 1 } }
            )
            .toArray();
        for (const log of sentLogs) {
            if (log.userId) alreadySentUserIds.add(log.userId.toString());
        }

        // Also exclude users currently queued as pending in any running/paused campaign of the same type & year
        const activeCampaigns = await db
            .collection<EmailCampaignDB>(CAMPAIGNS_COLLECTION)
            .find(
                { type, academicYear, status: { $in: ["running", "paused"] } },
                { projection: { _id: 1 } }
            )
            .toArray();
        if (activeCampaigns.length > 0) {
            const activeIds = activeCampaigns.map((c) => c._id);
            const pendingRecips = await db
                .collection<EmailCampaignRecipientDB>(RECIPIENTS_COLLECTION)
                .find(
                    { campaignId: { $in: activeIds }, status: "pending" },
                    { projection: { userId: 1 } }
                )
                .toArray();
            for (const r of pendingRecips) {
                alreadySentUserIds.add(r.userId.toString());
            }
        }
    }

    // 3. Load academic profiles
    const profiles = await db
        .collection<AcademicProfileDB>("academicProfiles")
        .find({}, { projection: { userId: 1, paths: 1 } })
        .toArray();

    const profileByUserId = new Map<string, AcademicProfileDB>();
    for (const p of profiles) {
        profileByUserId.set(p.userId.toString(), p);
    }

    // 4. For semester_reminder, load userSemesters for (academicYear, semester)
    const filledGradesCountByUserId = new Map<string, number>();
    if (type === "semester_reminder") {
        const semesters = await db
            .collection<UserSemesterDB>("userSemesters")
            .find(
                { academicYear, semester },
                { projection: { userId: 1, ues: 1 } }
            )
            .toArray();

        for (const sem of semesters) {
            let filled = 0;
            for (const ue of sem.ues || []) {
                if (ue.ects <= 0 && ue.coefficient <= 0) continue;
                for (const mod of ue.modules || []) {
                    for (const g of mod.grades || []) {
                        if (isGradeEntryFilled(g)) filled++;
                    }
                }
            }
            const uid = sem.userId.toString();
            filledGradesCountByUserId.set(uid, (filledGradesCountByUserId.get(uid) ?? 0) + filled);
        }
    }

    const candidates: EligibleRecipientCandidate[] = [];

    for (const u of users) {
        if (!isValidEmailAddress(u.email)) continue;
        const uid = u._id.toString();
        if (alreadySentUserIds.has(uid)) continue;

        const firstName =
            (typeof u.firstName === "string" && u.firstName.trim()) ||
            (typeof u.name === "string" && u.name.trim().split(" ")[0]) ||
            "Étudiant";

        const profile = profileByUserId.get(uid);
        const paths = Array.isArray(profile?.paths) ? profile.paths : [];

        if (type === "year_transition") {
            const hasCurrentYear = paths.some((p) => p.academicYear === academicYear);
            if (hasCurrentYear) continue;

            const pastPaths = paths
                .filter((p) => p.academicYear && p.academicYear < academicYear)
                .sort((a, b) => b.academicYear.localeCompare(a.academicYear));

            if (pastPaths.length === 0) continue;

            const latestPast = pastPaths[0];
            candidates.push({
                userId: u._id,
                email: u.email.trim(),
                firstName,
                lastName: typeof u.lastName === "string" ? u.lastName : undefined,
                studentNumber: typeof u.studentNumber === "string" ? u.studentNumber : undefined,
                previousPath: {
                    cursus: latestPast.cursus,
                    filiere: latestPast.filiere,
                    groupe: latestPast.groupe,
                    branch: latestPast.branch,
                    academicYear: latestPast.academicYear,
                },
            });
        } else if (type === "missing_path") {
            const hasStudentNumber =
                typeof u.studentNumber === "string" && u.studentNumber.trim().length > 0;
            if (!hasStudentNumber) continue;
            if (paths.length > 0) continue;

            candidates.push({
                userId: u._id,
                email: u.email.trim(),
                firstName,
                lastName: typeof u.lastName === "string" ? u.lastName : undefined,
                studentNumber: u.studentNumber.trim(),
            });
        } else if (type === "semester_reminder") {
            const currentYearPath =
                paths.find((p) => p.academicYear === academicYear && p.isActive) ||
                paths.find((p) => p.academicYear === academicYear);
            if (!currentYearPath) continue;

            const filledCount = filledGradesCountByUserId.get(uid) ?? 0;
            // Target students who haven't entered grades yet (0 filled grades on that semester)
            if (filledCount > 0) continue;

            candidates.push({
                userId: u._id,
                email: u.email.trim(),
                firstName,
                lastName: typeof u.lastName === "string" ? u.lastName : undefined,
                studentNumber: typeof u.studentNumber === "string" ? u.studentNumber : undefined,
                activePath: {
                    cursus: currentYearPath.cursus,
                    filiere: currentYearPath.filiere,
                    groupe: currentYearPath.groupe,
                    branch: currentYearPath.branch,
                    academicYear: currentYearPath.academicYear,
                },
            });
        }
    }

    return candidates;
}

/**
 * Render an email for a given user/candidate & campaign type (used for both live sending and admin test/preview).
 */
export async function buildCampaignEmailForRecipient(params: {
    type: EmailCampaignType;
    academicYear: string;
    semester?: number;
    customMessage?: string;
    recipient: {
        userId: ObjectId | string;
        email: string;
        firstName: string;
        previousPath?: {
            cursus: string;
            filiere: string;
            groupe: string;
            academicYear: string;
        };
        activePath?: {
            cursus: string;
            filiere: string;
            groupe: string;
        };
    };
    availableFilieres?: AvailableFiliereSummary[];
    campaignId?: ObjectId;
    createRealMagicLinks: boolean;
    subjectPrefix?: string;
}): Promise<{ rendered: RenderedEmail; unsubscribeUrl: string }> {
    const userIdStr = params.recipient.userId.toString();
    const unsubscribeUrl = buildUnsubscribeUrl(userIdStr);

    const makeLink = async (redirectTo: string): Promise<string> => {
        if (!params.createRealMagicLinks) {
            return `#preview:${redirectTo}`;
        }
        return createMagicLoginToken({
            userId: params.recipient.userId,
            email: params.recipient.email,
            redirectTo,
            campaignId: params.campaignId,
            ttlDays: 7,
        });
    };

    let rendered: RenderedEmail;

    if (params.type === "year_transition") {
        const prev = params.recipient.previousPath ?? {
            cursus: "PGE",
            filiere: "P1",
            groupe: "CLASSIQUE",
            academicYear: "2024-2025",
        };
        const nextFiliere = getSuggestedNextFiliere(prev.filiere);
        const upgradeQs = new URLSearchParams({
            mode: nextFiliere ? "upgrade" : "other",
            from: prev.filiere,
            cursus: prev.cursus,
            groupe: prev.groupe,
            ...(nextFiliere ? { to: nextFiliere } : {}),
        });
        const repeatQs = new URLSearchParams({
            mode: "repeat",
            from: prev.filiere,
            cursus: prev.cursus,
            groupe: prev.groupe,
        });

        const [upgradeUrl, repeatOrOtherUrl] = await Promise.all([
            makeLink(`/reactivate?${upgradeQs.toString()}`),
            makeLink(`/reactivate?${repeatQs.toString()}`),
        ]);

        rendered = renderYearTransitionEmail({
            firstName: params.recipient.firstName,
            recipientEmail: params.recipient.email,
            academicYear: params.academicYear,
            previousPath: prev,
            suggestedNextFiliere: nextFiliere,
            upgradeUrl,
            repeatOrOtherUrl,
            unsubscribeUrl,
            customMessage: params.customMessage,
        });
    } else if (params.type === "missing_path") {
        const availableFilieres =
            params.availableFilieres ?? (await getAvailableFilieresForYear(params.academicYear));
        const setupUrl = await makeLink("/reactivate?mode=missing_path");

        rendered = renderMissingPathEmail({
            firstName: params.recipient.firstName,
            recipientEmail: params.recipient.email,
            academicYear: params.academicYear,
            availableFilieres,
            setupUrl,
            unsubscribeUrl,
            customMessage: params.customMessage,
        });
    } else {
        const active = params.recipient.activePath ?? {
            cursus: "PGE",
            filiere: "P1",
            groupe: "CLASSIQUE",
        };
        const gradesUrl = await makeLink("/grades");

        rendered = renderSemesterReminderEmail({
            firstName: params.recipient.firstName,
            recipientEmail: params.recipient.email,
            academicYear: params.academicYear,
            semester: params.semester ?? 1,
            activePath: active,
            gradesUrl,
            unsubscribeUrl,
            customMessage: params.customMessage,
        });
    }

    if (params.subjectPrefix) {
        rendered = {
            ...rendered,
            subject: `${params.subjectPrefix} ${rendered.subject}`,
        };
    }

    return { rendered, unsubscribeUrl };
}

/**
 * Create a persistent automated email campaign and enqueue all eligible recipients.
 */
export async function createEmailCampaign(params: {
    type: EmailCampaignType;
    name?: string;
    academicYear?: string;
    semester?: number;
    dailyLimit?: number;
    customMessage?: string;
    createdByEmail: string;
}): Promise<EmailCampaignDB> {
    const academicYear = params.academicYear || getCurrentAcademicYear();
    const dailyLimit = Math.min(Math.max(params.dailyLimit ?? DEFAULT_DAILY_LIMIT, 1), 100);
    const candidates = await findEligibleRecipients({
        type: params.type,
        academicYear,
        semester: params.semester,
        excludeAlreadySent: true,
    });

    if (candidates.length === 0) {
        throw new Error("Aucun destinataire éligible pour cette campagne.");
    }

    const client = await clientPromise;
    const db = client.db();
    const now = new Date();

    const defaultNames: Record<EmailCampaignType, string> = {
        year_transition: `Réactivation rentrée ${academicYear}`,
        missing_path: `Ajout de parcours ${academicYear}`,
        semester_reminder: `Rappel saisie notes S${params.semester ?? 1} (${academicYear})`,
    };

    const campaignId = new ObjectId();
    const campaignDoc: EmailCampaignDB = {
        _id: campaignId,
        name: params.name?.trim() || defaultNames[params.type],
        type: params.type,
        status: "running",
        academicYear,
        ...(params.type === "semester_reminder" ? { semester: params.semester ?? 1 } : {}),
        ...(params.customMessage?.trim() ? { customMessage: params.customMessage.trim() } : {}),
        dailyLimit,
        totalRecipients: candidates.length,
        sentCount: 0,
        failedCount: 0,
        skippedCount: 0,
        createdByEmail: params.createdByEmail,
        createdAt: now,
        updatedAt: now,
    };

    await db.collection<EmailCampaignDB>(CAMPAIGNS_COLLECTION).insertOne(campaignDoc);

    const recipientDocs: Omit<EmailCampaignRecipientDB, "_id">[] = candidates.map((c) => ({
        campaignId,
        userId: c.userId,
        email: c.email,
        firstName: c.firstName,
        ...(c.studentNumber ? { studentNumber: c.studentNumber } : {}),
        ...(c.previousPath ? { previousPath: c.previousPath } : {}),
        ...(c.activePath ? { activePath: c.activePath } : {}),
        status: "pending",
        createdAt: now,
        updatedAt: now,
    }));

    await db
        .collection<EmailCampaignRecipientDB>(RECIPIENTS_COLLECTION)
        .insertMany(recipientDocs as EmailCampaignRecipientDB[]);

    return campaignDoc;
}

/**
 * Acquire a distributed MongoDB lock so concurrent schedulers/triggers never double-send.
 */
async function acquireProcessorLock(): Promise<string | null> {
    const client = await clientPromise;
    const db = client.db();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + LOCK_TTL_MS);
    const owner = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    try {
        const res = await db.collection(LOCKS_COLLECTION).findOneAndUpdate(
            {
                _id: LOCK_ID as unknown as ObjectId,
                $or: [{ expiresAt: { $lte: now } }, { expiresAt: { $exists: false } }],
            },
            {
                $set: {
                    owner,
                    lockedAt: now,
                    expiresAt,
                },
            },
            { upsert: true, returnDocument: "after" }
        );
        if (res.value?.owner === owner) {
            return owner;
        }
        return null;
    } catch {
        // Duplicate key error means another instance already holds an active lock
        return null;
    }
}

async function releaseProcessorLock(owner: string): Promise<void> {
    try {
        const client = await clientPromise;
        const db = client.db();
        await db.collection(LOCKS_COLLECTION).deleteOne({
            _id: LOCK_ID as unknown as ObjectId,
            owner,
        });
    } catch (err) {
        console.error("[EmailCampaign] Failed to release lock:", err);
    }
}

export interface ProcessCampaignsResult {
    locked: boolean;
    sent: number;
    skipped: number;
    failed: number;
    rateLimited: boolean;
    remainingQuotaAfter: number;
}

/**
 * Automatically process all `running` campaigns up to the daily Resend quota.
 * Safe to call from the built-in Node scheduler, HTTP cron, or admin UI.
 */
export async function processPendingCampaigns(): Promise<ProcessCampaignsResult> {
    const lockOwner = await acquireProcessorLock();
    if (!lockOwner) {
        return {
            locked: true,
            sent: 0,
            skipped: 0,
            failed: 0,
            rateLimited: false,
            remainingQuotaAfter: 0,
        };
    }

    let totalSent = 0;
    let totalSkipped = 0;
    let totalFailed = 0;
    let rateLimited = false;

    try {
        const client = await clientPromise;
        const db = client.db();

        const runningCampaigns = await db
            .collection<EmailCampaignDB>(CAMPAIGNS_COLLECTION)
            .find({ status: "running" })
            .sort({ createdAt: 1 })
            .toArray();

        if (runningCampaigns.length === 0) {
            const quota = await getDailyQuotaStatus(DEFAULT_DAILY_LIMIT);
            return {
                locked: false,
                sent: 0,
                skipped: 0,
                failed: 0,
                rateLimited: false,
                remainingQuotaAfter: quota.remainingToday,
            };
        }

        const filieresCache = new Map<string, AvailableFiliereSummary[]>();

        for (const campaign of runningCampaigns) {
            if (rateLimited) break;

            const quota = await getDailyQuotaStatus(campaign.dailyLimit || DEFAULT_DAILY_LIMIT);
            let remainingForRun = quota.remainingToday;

            if (remainingForRun <= 0) {
                break;
            }

            // Fetch pending recipients up to remaining quota (+ buffer for potential skips)
            const batchSize = Math.min(remainingForRun + 20, 200);
            const pendingRecipients = await db
                .collection<EmailCampaignRecipientDB>(RECIPIENTS_COLLECTION)
                .find({ campaignId: campaign._id, status: "pending" })
                .sort({ createdAt: 1 })
                .limit(batchSize)
                .toArray();

            if (pendingRecipients.length === 0) {
                await db.collection<EmailCampaignDB>(CAMPAIGNS_COLLECTION).updateOne(
                    { _id: campaign._id },
                    {
                        $set: {
                            status: "completed",
                            completedAt: new Date(),
                            updatedAt: new Date(),
                        },
                    }
                );
                continue;
            }

            let availableFilieres: AvailableFiliereSummary[] | undefined;
            if (campaign.type === "missing_path") {
                availableFilieres = filieresCache.get(campaign.academicYear);
                if (!availableFilieres) {
                    availableFilieres = await getAvailableFilieresForYear(campaign.academicYear);
                    filieresCache.set(campaign.academicYear, availableFilieres);
                }
            }

            for (const recip of pendingRecipients) {
                if (remainingForRun <= 0 || rateLimited) break;

                // Re-check campaign status in case admin paused/cancelled mid-batch
                const latestCampaign = await db
                    .collection<EmailCampaignDB>(CAMPAIGNS_COLLECTION)
                    .findOne({ _id: campaign._id }, { projection: { status: 1 } });
                if (!latestCampaign || latestCampaign.status !== "running") {
                    break;
                }

                // Re-check user is still subscribed & hasn't already reactivated on their own
                const user = await db.collection("users").findOne(
                    { _id: recip.userId },
                    { projection: { _id: 1, email: 1, emailMarketingUnsubscribed: 1 } }
                );

                let skipReason: string | null = null;
                if (!user) {
                    skipReason = "user_deleted";
                } else if (user.emailMarketingUnsubscribed) {
                    skipReason = "unsubscribed";
                } else if (campaign.type === "year_transition" || campaign.type === "missing_path") {
                    const profile = await db
                        .collection<AcademicProfileDB>("academicProfiles")
                        .findOne({ userId: recip.userId }, { projection: { paths: 1 } });
                    const paths = Array.isArray(profile?.paths) ? profile.paths : [];
                    if (
                        (campaign.type === "year_transition" &&
                            paths.some((p) => p.academicYear === campaign.academicYear)) ||
                        (campaign.type === "missing_path" && paths.length > 0)
                    ) {
                        skipReason = "already_reactivated";
                    }
                }

                if (skipReason) {
                    await db.collection<EmailCampaignRecipientDB>(RECIPIENTS_COLLECTION).updateOne(
                        { _id: recip._id },
                        { $set: { status: "skipped", skipReason, updatedAt: new Date() } }
                    );
                    await db.collection<EmailCampaignDB>(CAMPAIGNS_COLLECTION).updateOne(
                        { _id: campaign._id },
                        { $inc: { skippedCount: 1 }, $set: { updatedAt: new Date(), lastProcessedAt: new Date() } }
                    );
                    totalSkipped++;
                    continue;
                }

                try {
                    const { rendered, unsubscribeUrl } = await buildCampaignEmailForRecipient({
                        type: campaign.type,
                        academicYear: campaign.academicYear,
                        semester: campaign.semester,
                        customMessage: campaign.customMessage,
                        recipient: {
                            userId: recip.userId,
                            email: recip.email,
                            firstName: recip.firstName,
                            previousPath: recip.previousPath,
                            activePath: recip.activePath,
                        },
                        availableFilieres,
                        campaignId: campaign._id,
                        createRealMagicLinks: true,
                    });

                    const sendRes = await sendMarketingEmail({
                        to: recip.email,
                        subject: rendered.subject,
                        html: rendered.html,
                        text: rendered.text,
                        unsubscribeUrl,
                    });

                    const sentAt = new Date();
                    await Promise.all([
                        db.collection<EmailCampaignRecipientDB>(RECIPIENTS_COLLECTION).updateOne(
                            { _id: recip._id },
                            {
                                $set: {
                                    status: "sent",
                                    resendId: sendRes.id,
                                    sentAt,
                                    updatedAt: sentAt,
                                },
                            }
                        ),
                        db.collection<EmailLogDB>(LOGS_COLLECTION).insertOne({
                            _id: new ObjectId(),
                            userId: recip.userId,
                            campaignId: campaign._id,
                            to: recip.email,
                            type: campaign.type,
                            subject: rendered.subject,
                            academicYear: campaign.academicYear,
                            isTest: false,
                            status: "sent",
                            resendId: sendRes.id,
                            sentAt,
                        }),
                        db.collection<EmailCampaignDB>(CAMPAIGNS_COLLECTION).updateOne(
                            { _id: campaign._id },
                            {
                                $inc: { sentCount: 1 },
                                $set: { updatedAt: sentAt, lastProcessedAt: sentAt },
                            }
                        ),
                    ]);

                    totalSent++;
                    remainingForRun--;

                    // Respect Resend's 2 req/sec burst limit
                    if (remainingForRun > 0) {
                        await sleep(SEND_THROTTLE_MS);
                    }
                } catch (err) {
                    if (err instanceof EmailRateLimitError) {
                        rateLimited = true;
                        await db.collection<EmailCampaignDB>(CAMPAIGNS_COLLECTION).updateOne(
                            { _id: campaign._id },
                            {
                                $set: {
                                    lastError: err.message,
                                    lastProcessedAt: new Date(),
                                    updatedAt: new Date(),
                                },
                            }
                        );
                        break;
                    }

                    const message = err instanceof Error ? err.message : "Erreur d'envoi";
                    const failedAt = new Date();
                    await Promise.all([
                        db.collection<EmailCampaignRecipientDB>(RECIPIENTS_COLLECTION).updateOne(
                            { _id: recip._id },
                            {
                                $set: {
                                    status: "failed",
                                    errorMessage: message,
                                    updatedAt: failedAt,
                                },
                            }
                        ),
                        db.collection<EmailLogDB>(LOGS_COLLECTION).insertOne({
                            _id: new ObjectId(),
                            userId: recip.userId,
                            campaignId: campaign._id,
                            to: recip.email,
                            type: campaign.type,
                            subject: campaign.name,
                            academicYear: campaign.academicYear,
                            isTest: false,
                            status: "failed",
                            errorMessage: message,
                            sentAt: failedAt,
                        }),
                        db.collection<EmailCampaignDB>(CAMPAIGNS_COLLECTION).updateOne(
                            { _id: campaign._id },
                            {
                                $inc: { failedCount: 1 },
                                $set: { updatedAt: failedAt, lastProcessedAt: failedAt },
                            }
                        ),
                    ]);
                    totalFailed++;
                }
            }

            // Check if any pending recipients remain for this campaign
            const remainingPending = await db
                .collection<EmailCampaignRecipientDB>(RECIPIENTS_COLLECTION)
                .countDocuments({ campaignId: campaign._id, status: "pending" });

            if (remainingPending === 0) {
                await db.collection<EmailCampaignDB>(CAMPAIGNS_COLLECTION).updateOne(
                    { _id: campaign._id, status: "running" },
                    {
                        $set: {
                            status: "completed",
                            completedAt: new Date(),
                            updatedAt: new Date(),
                        },
                    }
                );
            }
        }

        const quotaAfter = await getDailyQuotaStatus(DEFAULT_DAILY_LIMIT);
        return {
            locked: false,
            sent: totalSent,
            skipped: totalSkipped,
            failed: totalFailed,
            rateLimited,
            remainingQuotaAfter: quotaAfter.remainingToday,
        };
    } finally {
        await releaseProcessorLock(lockOwner);
    }
}
