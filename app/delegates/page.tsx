import { redirect } from "next/navigation";
import { Metadata } from "next";
import { getDelegateHubPromoScopes, getGovernanceContext } from "@lib/governance/permissions";
import DelegatesHubPage from "@components/pages/DelegatesHubPage";

export const metadata: Metadata = {
    title: "Espace Délégué - MyEFREI Grades",
    description: "Gérez les maquettes, les délégués de votre promotion, la modération et les classements officiels",
};

export default async function DelegatesPage() {
    const ctx = await getGovernanceContext();

    if (!ctx) {
        redirect("/");
    }

    if (!ctx.hasAnyGovernanceRole) {
        redirect("/grades");
    }

    return (
        <DelegatesHubPage
            userId={ctx.userId}
            userName={ctx.userName}
            isAdmin={ctx.isAdmin}
            isPromoLeadAny={ctx.isPromoLeadAny}
            roles={ctx.roles}
            promoScopes={getDelegateHubPromoScopes(ctx)}
            groupScopes={ctx.groupScopes}
        />
    );
}
