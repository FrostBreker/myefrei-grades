import {getServerSession} from "next-auth";
import {authOptions} from "@api/auth/[...nextauth]/route";
import {redirect} from "next/navigation";
import {Metadata} from "next";
import {isAdmin} from "@lib/user/checkAdmin";
import AdminMobilityPage from "@components/pages/AdminMobilityPage";

export const metadata: Metadata = {
    title: "Mobilité (Destinations & Quotas) - Admin - MyEFREI Grades",
    description: "Gérer les destinations de mobilité ING1, leurs quotas, contraintes et seuils de référence",
};

export default async function AdminMobilityRoutePage() {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
        redirect("/");
    }

    const userIsAdmin = await isAdmin();
    if (!userIsAdmin) {
        redirect("/grades");
    }

    return <AdminMobilityPage/>;
}
