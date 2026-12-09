import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import { ObjectId } from "mongodb";
import { requireAdmin } from "@lib/api/request_check";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: NextRequest) {
    return instrumentApiRoute('admin/users/GET', async () => {
        try {
            const { errorResponse } = await requireAdmin();
            if (errorResponse) return errorResponse;

        const { searchParams } = new URL(request.url);
        const search = (searchParams.get("search") || "").trim();
        const rawPage = Number.parseInt(searchParams.get("page") || "1", 10);
        const rawLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
        const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
        const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 20;
        const skip = (page - 1) * limit;

        const client = await clientPromise;
        const db = client.db();

        // Construire la requête de recherche
        let query = {};
        if (search) {
            const searchRegex = { $regex: escapeRegex(search), $options: "i" };
            query = {
                $or: [
                    { firstName: searchRegex },
                    { lastName: searchRegex },
                    { email: searchRegex },
                    { studentNumber: searchRegex },
                ]
            };
        }

        // Récupérer les utilisateurs et le total en parallèle
        const [users, total] = await Promise.all([
            db.collection('users')
                .find(query)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .toArray(),
            db.collection('users').countDocuments(query),
        ]);

        // Récupérer les profils académiques pour chaque utilisateur (userId est un ObjectId)
        const userObjectIds = users.map(u => new ObjectId(u._id));
        const academicProfiles = await db.collection('academicProfiles')
            .find({ userId: { $in: userObjectIds } })
            .toArray();

        // Mapper les profils par userId (converti en string pour la comparaison)
        const profilesMap = new Map();
        academicProfiles.forEach(profile => {
            profilesMap.set(profile.userId.toString(), profile);
        });

        // Formater les données des utilisateurs
        const formattedUsers = users.map(user => {
            const academicProfile = profilesMap.get(user._id.toString());

            // Récupérer le parcours actif (ou le plus récent en fallback)
            let currentPath = null;
            if (academicProfile && academicProfile.paths && academicProfile.paths.length > 0) {
                const activePath = academicProfile.paths.find((p: { isActive?: boolean }) => p.isActive);
                if (activePath) {
                    currentPath = activePath;
                } else {
                    const sortedPaths = [...academicProfile.paths].sort((a: { academicYear: string }, b: { academicYear: string }) =>
                        b.academicYear.localeCompare(a.academicYear)
                    );
                    currentPath = sortedPaths[0];
                }
            }

            return {
                _id: user._id.toString(),
                firstName: user.firstName || "",
                lastName: user.lastName || "",
                email: user.email,
                studentNumber: user.studentNumber || "",
                image: user.image || "",
                createdAt: user.createdAt?.toISOString() || null,
                lastLogin: user.lastLogin?.toISOString() || null,
                cursus: currentPath?.cursus || "",
                filiere: currentPath?.filiere || "",
                groupe: currentPath?.groupe || "",
                academicYear: currentPath?.academicYear || "",
            };
        });

        return NextResponse.json({
            success: true,
            users: formattedUsers,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            }
        });
        } catch (error) {
            console.error("Error fetching users:", error);
            if (error instanceof Error) noticeError(error, { route: 'admin/users/GET' });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
