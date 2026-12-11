import clientPromise from "@lib/mongodb";

/**
 * Student numbers are not verified, so several accounts may claim the same one.
 * Duplicates are allowed (so a squatter cannot lock out the real student) but
 * surfaced in moderation and excluded from student-number-based lookups.
 */

export const DUPLICATE_STUDENT_NUMBER_REASON =
    "N° étudiant déclaré par plusieurs comptes (usurpation possible)";

/** True if more than one account declares this student number. */
export async function isStudentNumberShared(studentNumber?: string | null): Promise<boolean> {
    const clean = studentNumber?.trim();
    if (!clean) return false;

    const client = await clientPromise;
    const db = client.db();
    const count = await db.collection("users").countDocuments({ studentNumber: clean }, { limit: 2 });
    return count > 1;
}

/** Returns the subset of the given student numbers that are declared by more than one account. */
export async function getSharedStudentNumbers(studentNumbers: (string | null | undefined)[]): Promise<Set<string>> {
    const unique = Array.from(
        new Set(studentNumbers.map((n) => n?.trim()).filter((n): n is string => Boolean(n)))
    );
    if (unique.length === 0) return new Set();

    const client = await clientPromise;
    const db = client.db();
    const rows = await db
        .collection("users")
        .aggregate<{ _id: string }>([
            { $match: { studentNumber: { $in: unique } } },
            { $group: { _id: "$studentNumber", count: { $sum: 1 } } },
            { $match: { count: { $gt: 1 } } },
        ])
        .toArray();

    return new Set(rows.map((r) => r._id));
}
