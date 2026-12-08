import {getServerSession} from "next-auth";
import {authOptions} from "@api/auth/[...nextauth]/route";
import {redirect} from "next/navigation";
import {Metadata} from "next";
import MobilityPage from "@components/pages/MobilityPage";

export const metadata: Metadata = {
    title: "Mobilité & Vœux ING1 - MyEFREI Grades",
    description: "Choisis ton orientation ING1 (Classique ou Apprentissage), classe tes vœux de mobilité S5 et simule tes chances par destination.",
};

export default async function MobilityRoutePage() {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
        redirect("/");
    }

    return <MobilityPage/>;
}
