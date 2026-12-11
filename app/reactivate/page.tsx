import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@api/auth/[...nextauth]/route";
import clientPromise from "@lib/mongodb";
import { getAcademicProfile } from "@lib/grades/profileService";
import { AcademicYearTemplateDB } from "@lib/grades/types";
import { getCurrentAcademicYear } from "@lib/grades/utils";
import ReactivatePage, { ReactivateTemplateOption } from "@components/pages/ReactivatePage";

export const metadata = {
    title: "Activer mon parcours | MyEFREI Grades",
};

export default async function ReactivateRoutePage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
        redirect("/");
    }

    const params = await searchParams;
    const mode = typeof params.mode === "string" ? params.mode : "upgrade";
    const fromFiliereParam = typeof params.from === "string" ? params.from : undefined;
    const toFiliereParam = typeof params.to === "string" ? params.to : undefined;

    const client = await clientPromise;
    const db = client.db();

    const user = await db.collection("users").findOne(
        { email: session.user.email },
        { projection: { _id: 1, firstName: 1, name: 1 } }
    );

    if (!user) {
        redirect("/");
    }

    const currentAcademicYear = getCurrentAcademicYear();
    const [profile, rawTemplates] = await Promise.all([
        getAcademicProfile(user._id.toString()),
        db
            .collection<AcademicYearTemplateDB>("academicYearTemplates")
            .find(
                { academicYear: currentAcademicYear },
                { projection: { _id: 1, cursus: 1, filiere: 1, groupe: 1, branches: 1, academicYear: 1 } }
            )
            .toArray(),
    ]);

    const paths = profile?.paths ?? [];
    const currentYearPath = paths.find((p) => p.academicYear === currentAcademicYear) ?? null;
    const pastPaths = paths
        .filter((p) => p.academicYear < currentAcademicYear)
        .sort((a, b) => b.academicYear.localeCompare(a.academicYear));
    const latestPastPath = pastPaths[0] ?? null;

    const templates: ReactivateTemplateOption[] = rawTemplates.map((t) => ({
        id: t._id.toString(),
        cursus: t.cursus,
        filiere: t.filiere,
        groupe: t.groupe,
        branches: Array.isArray(t.branches) ? t.branches : [],
        academicYear: t.academicYear,
    }));

    const firstName =
        (typeof user.firstName === "string" && user.firstName.trim()) ||
        (typeof user.name === "string" && user.name.trim().split(" ")[0]) ||
        "Étudiant";

    return (
        <ReactivatePage
            firstName={firstName}
            currentAcademicYear={currentAcademicYear}
            hasExistingProfile={Boolean(profile && profile.paths.length > 0)}
            alreadyHasCurrentYear={Boolean(currentYearPath)}
            currentYearPathLabel={
                currentYearPath
                    ? `${currentYearPath.cursus} ${currentYearPath.filiere} ${currentYearPath.groupe}`
                    : undefined
            }
            latestPastPath={
                latestPastPath
                    ? {
                          cursus: latestPastPath.cursus,
                          filiere: latestPastPath.filiere,
                          groupe: latestPastPath.groupe,
                          branch: latestPastPath.branch,
                          academicYear: latestPastPath.academicYear,
                      }
                    : null
            }
            initialMode={mode}
            fromFiliereParam={fromFiliereParam}
            toFiliereParam={toFiliereParam}
            templates={templates}
        />
    );
}
