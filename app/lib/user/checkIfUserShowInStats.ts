import {ObjectId} from "mongodb";
import clientPromise from "@lib/mongodb";
import {UserDB} from "@lib/user/types";

const USER_COL = "users";
const ANONYMOUS_DISPLAY_NAME = "John Doe";

function formatRankingDisplayName(
    user: Pick<UserDB, "nameInStats" | "firstName" | "lastName" | "name"> | null | undefined
): string {
    if (!user || !user.nameInStats) {
        return ANONYMOUS_DISPLAY_NAME;
    }

    const firstName = user.firstName || "";
    const lastName = user.lastName || "";
    const name = user.name || "";

    if (firstName && lastName) {
        return `${firstName} ${lastName}`;
    }
    if (name) {
        return name;
    }
    if (firstName) {
        return firstName;
    }
    if (lastName) {
        return lastName;
    }

    return ANONYMOUS_DISPLAY_NAME;
}

/**
 * Batch-resolve display names for a list of userIds in a single indexed MongoDB query.
 */
export async function getUserDisplayNamesForRanking(userIds: ObjectId[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (!userIds || userIds.length === 0) {
        return result;
    }

    const uniqueMap = new Map<string, ObjectId>();
    for (const id of userIds) {
        if (!id) continue;
        const key = id.toString();
        if (!uniqueMap.has(key)) {
            uniqueMap.set(key, id instanceof ObjectId ? id : new ObjectId(key));
        }
    }

    if (uniqueMap.size === 0) {
        return result;
    }

    const client = await clientPromise;
    const db = client.db();

    const users = await db
        .collection<UserDB>(USER_COL)
        .find(
            { _id: { $in: Array.from(uniqueMap.values()) } },
            { projection: { firstName: 1, lastName: 1, name: 1, nameInStats: 1 } }
        )
        .toArray();

    for (const user of users) {
        result.set(user._id.toString(), formatRankingDisplayName(user));
    }

    for (const key of uniqueMap.keys()) {
        if (!result.has(key)) {
            result.set(key, ANONYMOUS_DISPLAY_NAME);
        }
    }

    return result;
}

export async function getUserDisplayNameForRanking(userId: ObjectId): Promise<string> {
    if (!userId) {
        return ANONYMOUS_DISPLAY_NAME;
    }

    const map = await getUserDisplayNamesForRanking([userId]);
    return map.get(userId.toString()) ?? ANONYMOUS_DISPLAY_NAME;
}
