import { getServerSession } from "next-auth";
import { authOptions } from "@api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import { Metadata } from "next";
import { isAdmin } from "@lib/user/checkAdmin";
import AdminOfficialRankingsPage from "../../components/pages/AdminOfficialRankingsPage";

export const metadata: Metadata = {
    title: "Classements Officiels - Admin - MyEFREI Grades",
    description: "Gérer les classements officiels du jury par année académique",
};

export default async function AdminOfficialRankings() {
    const session = await getServerSession(authOptions);

    if (!session || !session.user?.email) {
        redirect("/");
    }

    const userIsAdmin = await isAdmin();
    if (!userIsAdmin) {
        redirect("/grades");
    }

    return <AdminOfficialRankingsPage />;
}
