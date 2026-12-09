import {Metadata} from "next";
import MobilityPage from "@components/pages/MobilityPage";
import {requireAuthenticatedUser} from "@lib/user/requireAuth";

export const metadata: Metadata = {
    title: "Mobilité & Vœux ING1 - MyEFREI Grades",
    description: "Choisis ton orientation ING1 (Classique ou Apprentissage), classe tes vœux de mobilité S5 et simule tes chances par destination.",
};

export default async function MobilityRoutePage() {
    await requireAuthenticatedUser();

    return <MobilityPage/>;
}
