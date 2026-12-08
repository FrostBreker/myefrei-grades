import { redirect } from "next/navigation";
import { Metadata } from "next";
import GradesPage from "@components/pages/GradesPage";
import { getAcademicProfile } from "@lib/grades/profileService";
import { getUserSemesters } from "@lib/grades/semesterService";
import { getStudentOfficialRankingsBundle } from "@lib/grades/officialRankingService";
import clientPromise from "@lib/mongodb";
import { requireAuthenticatedUser } from "@lib/user/requireAuth";

export const metadata: Metadata = {
    title: "Mes Notes - MyEFREI Grades",
    description: "Consulte et gère tes notes EFREI facilement",
};

export default async function Grades() {
    const { session, user } = await requireAuthenticatedUser();

    // Get profile server-side
    const profile = await getAcademicProfile(user._id.toString());

    // If no profile or no paths, redirect to setup
    if (!profile || profile.paths.length === 0) {
        redirect("/setup");
    }

    const client = await clientPromise;
    const db = client.db();

    const pathFilters = profile.paths.map((p) => ({
        cursus: p.cursus,
        filiere: p.filiere,
        groupe: p.groupe,
        academicYear: p.academicYear,
    }));

    const [semesters, rankingsBundle, templates] = await Promise.all([
        getUserSemesters(user._id.toString()),
        getStudentOfficialRankingsBundle(profile.paths, user.studentNumber),
        pathFilters.length > 0
            ? db
                  .collection("academicYearTemplates")
                  .find(
                      { $or: pathFilters },
                      { projection: { cursus: 1, filiere: 1, groupe: 1, academicYear: 1, branches: 1 } }
                  )
                  .toArray()
            : Promise.resolve([]),
    ]);

    const branchesByPath: Record<string, string[]> = {};
    for (const p of profile.paths) {
        const key = `${p.cursus}::${p.filiere}::${p.groupe}::${p.academicYear}`;
        branchesByPath[key] = [];
    }
    for (const tpl of templates) {
        const key = `${tpl.cursus}::${tpl.filiere}::${tpl.groupe}::${tpl.academicYear}`;
        if (Array.isArray(tpl.branches)) {
            branchesByPath[key] = tpl.branches;
        }
    }

    return (
        <GradesPage
            initialProfile={profile}
            initialSemesters={semesters}
            initialRankingsByPath={rankingsBundle.rankingsByPath}
            initialUnlinkedRankings={rankingsBundle.unlinkedRankings}
            initialBranchesByPath={branchesByPath}
            hasStudentNumber={Boolean(user.studentNumber?.trim())}
            userEmail={session.user?.email || user.email}
        />
    );
}
