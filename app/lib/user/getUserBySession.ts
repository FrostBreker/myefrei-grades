import {WithId, Document, ObjectId} from "mongodb";
import {Session} from "next-auth";
import {NextRequest} from "next/server";
import clientPromise from "../mongodb";
import {User, UserDB} from "@lib/user/types";

// The request is no longer used (client IPs are not stored anymore); kept for call-site compatibility.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function getUserBySession(session: Session | null, request?: NextRequest): Promise<User | null> {
    if (!session || !session.user?.email) return null;
    // Get the mongoDB Client
    const client = await clientPromise;
    const db = client.db();

    // Check if user exists in DB
    const userDocument: WithId<Document> | null = await db.collection('users').findOne({email: session.user.email});

    let userDB: UserDB | null = userDocument as UserDB | null;

    if (!userDocument) {
        // User does not exist so we create it
        userDB = {
            _id: new ObjectId(),
            email: session.user.email,
            emailVerified: false,
            emailEfrei: '',
            image: session.user.image || '',
            createdAt: new Date(),
            lastLogin: new Date(),
            nameInStats: false,
            name: session.user.name || '',
        };
        // Save to DB
        await db.collection('users').insertOne(userDB);
    } else if (userDB) {
        // Throttle DB writes on read-only page renders (only update every 15min or when metadata changed)
        const now = new Date();
        const lastLoginMs = userDB.lastLogin ? new Date(userDB.lastLogin).getTime() : 0;
        const shouldRefreshLogin = now.getTime() - lastLoginMs > 15 * 60 * 1000;
        const nextImage = session.user.image || '';
        const imageChanged = nextImage !== (userDB.image || '');
        // IP addresses are no longer stored (RGPD): purge any legacy value
        const hasLegacyIP = userDB.clientIP !== undefined;
        const missingCreatedAt = !userDB.createdAt;

        if (shouldRefreshLogin || imageChanged || hasLegacyIP || missingCreatedAt) {
            const newData: Partial<UserDB> = {
                image: nextImage,
                lastLogin: now,
            };

            if (missingCreatedAt) {
                newData.createdAt = now;
            }

            await db.collection('users').updateOne(
                {email: session.user.email},
                {$set: newData, $unset: {clientIP: ""}}
            );
            userDB = {
                ...userDB,
                ...newData,
            } as UserDB;
        }
    }

    if (!userDB) return null;

    return {
        _id: userDB._id.toString() as unknown as string,
        email: userDB.email,
        emailVerified: userDB.emailVerified,
        emailEfrei: userDB.emailEfrei || '',
        image: userDB.image,
        clientIP: userDB.clientIP,
        createdAt: userDB.createdAt,
        lastLogin: userDB.lastLogin,
        firstName: userDB.firstName,
        lastName: userDB.lastName,
        studentNumber: userDB.studentNumber,
        nameInStats: userDB.nameInStats,
        name: userDB.name,
    };
}

export type {User};