import { Metadata } from "next";
import ProfilePage from "@/app/components/pages/ProfilePage";
import { getAcademicProfile } from "@lib/grades/profileService";
import { requireAuthenticatedUser } from "@lib/user/requireAuth";

export const metadata: Metadata = {
    title: "Mon Profil - MyEFREI Grades",
    description: "Consulte et gère ton profil étudiant",
};

export default async function Profile() {
    const { session, user } = await requireAuthenticatedUser();

    const academicProfile = await getAcademicProfile(user._id.toString());

    const userProfile = {
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        studentNumber: user.studentNumber || "",
        email: user.email,
        image: user.image || session.user?.image || "",
        createdAt: user.createdAt?.toISOString() || new Date().toISOString(),
    };

    return (
        <ProfilePage
            initialProfile={userProfile}
            initialAcademicProfile={academicProfile}
        />
    );
}
