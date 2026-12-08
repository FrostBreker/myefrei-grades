import { getServerSession } from "next-auth";
import { authOptions } from "@api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import { Metadata } from "next";
import { isAdmin } from "@lib/user/checkAdmin";
import AdminRankingModerationPage from "../../components/pages/AdminRankingModerationPage";

export const metadata: Metadata = {
    title: "Modération des Classements - Admin - MyEFREI Grades",
    description: "Gérer la fiabilité des classements, anomalies et signalements",
};

export default async function AdminRankingModeration() {
    const session = await getServerSession(authOptions);

    if (!session || !session.user?.email) {
        redirect("/");
    }

    const userIsAdmin = await isAdmin();
    if (!userIsAdmin) {
        redirect("/grades");
    }

    return <AdminRankingModerationPage />;
}
