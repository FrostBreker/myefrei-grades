import { Metadata } from "next";
import SettingsPage from "@/app/components/pages/SettingsPage";
import { requireAuthenticatedUser } from "@lib/user/requireAuth";
import { UserDB } from "@lib/user/types";

export const metadata: Metadata = {
    title: "Paramètres - MyEFREI Grades",
    description: "Gère tes préférences et ton compte",
};

export default async function Settings() {
    const { user } = await requireAuthenticatedUser();
    const serializedUser: UserDB = JSON.parse(JSON.stringify(user));

    return <SettingsPage user={serializedUser} />;
}
