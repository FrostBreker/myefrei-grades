import {getServerSession, Session} from "next-auth";
import {getUserBySession, User} from "@lib/user/getUserBySession";
import {NextRequest} from "next/server";
import {authOptions} from "@api/auth/[...nextauth]/route";
import clientPromise from "@lib/mongodb";
import {AcademicYearTemplateDB} from "@lib/grades/types";
import {getCurrentAcademicYear} from "@lib/grades/utils";
import HomePage, {SupportedPromoSummary} from "@components/pages/HomePage";
import StudentDashboard from "@components/pages/StudentDashboard";

async function getCurrentYearSupportedPromos(): Promise<{
    academicYear: string;
    promos: SupportedPromoSummary[];
}> {
    const academicYear = getCurrentAcademicYear();
    try {
        const client = await clientPromise;
        const db = client.db();

        const templates = await db
            .collection<AcademicYearTemplateDB>("academicYearTemplates")
            .find(
                { academicYear },
                { projection: { cursus: 1, filiere: 1, groupe: 1 } }
            )
            .sort({ cursus: 1, filiere: 1, groupe: 1 })
            .toArray();

        const map = new Map<string, SupportedPromoSummary>();
        for (const t of templates) {
            const key = `${t.cursus}::${t.filiere}`;
            const existing = map.get(key) ?? {
                cursus: t.cursus,
                filiere: t.filiere,
                groupes: [],
            };
            if (!existing.groupes.includes(t.groupe)) {
                existing.groupes.push(t.groupe);
            }
            map.set(key, existing);
        }

        return {
            academicYear,
            promos: Array.from(map.values()),
        };
    } catch {
        return { academicYear, promos: [] };
    }
}

export default async function Home(request: NextRequest) {
    // Fetch user data server-side if session exists
    let initialUserData: User | null = null;
    const session: Session | null = await getServerSession(authOptions);
    if (session) {
        initialUserData = await getUserBySession(session, request);
    }

    if (initialUserData) {
        return <StudentDashboard user={initialUserData} />;
    }

    const { academicYear, promos } = await getCurrentYearSupportedPromos();

    return (
        <HomePage
            initialUserData={null}
            currentAcademicYear={academicYear}
            supportedPromos={promos}
        />
    );
}
