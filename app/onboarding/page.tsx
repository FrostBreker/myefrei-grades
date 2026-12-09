import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@api/auth/[...nextauth]/route";
import OnboardingPage from "@/app/components/pages/OnboardingPage";

export default async function Onboarding() {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
        redirect("/");
    }

    return <OnboardingPage />;
}
