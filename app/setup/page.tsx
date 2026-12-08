import { redirect } from "next/navigation";
import { Metadata } from "next";
import SetupPage from "@/app/components/pages/SetupPage";
import { getAcademicProfile } from "@lib/grades/profileService";
import { requireAuthenticatedUser } from "@lib/user/requireAuth";

export const metadata: Metadata = {
    title: "Configuration - MyEFREI Grades",
    description: "Configure ton profil académique",
};

export default async function Setup() {
    const { user } = await requireAuthenticatedUser();

    const profile = await getAcademicProfile(user._id.toString());

    if (profile && profile.paths.length > 0) {
        redirect("/grades");
    }

    return <SetupPage />;
}
