import { getServerSession } from "next-auth";
import { authOptions } from "@api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import { Metadata } from "next";
import { isAdmin } from "@lib/user/checkAdmin";
import AdminGovernancePage from "../../components/pages/AdminGovernancePage";

export const metadata: Metadata = {
    title: "Gouvernance & Requêtes - Admin - MyEFREI Grades",
    description: "Gérer les Chefs de promo, délégués, requêtes de modification et demandes de nouveaux parcours",
};

export default async function AdminGovernance() {
    const session = await getServerSession(authOptions);

    if (!session || !session.user?.email) {
        redirect("/");
    }

    const userIsAdmin = await isAdmin();
    if (!userIsAdmin) {
        redirect("/grades");
    }

    return <AdminGovernancePage />;
}
