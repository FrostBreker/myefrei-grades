import { Metadata } from "next";
import StatisticsPage from "@/app/components/pages/StatisticsPage";
import { requireAuthenticatedUser } from "@lib/user/requireAuth";
import { createLoader, parseAsString } from "nuqs/server";

// Cache for search params to avoid re-parsing on every request
const searchParamsCache = {
    semesterId: parseAsString.withDefault("")
};

const loadSearchParams = createLoader(searchParamsCache);

export const metadata: Metadata = {
    title: "Statistiques - MyEFREI Grades",
    description: "Compare tes résultats avec les autres étudiants",
};

export default async function Page({ searchParams }: { searchParams: Record<string, string> }) {
    const [paramsPromise, { user }] = await Promise.all([
        Promise.resolve(loadSearchParams(await searchParams)),
        requireAuthenticatedUser(),
    ]);

    return (
        <StatisticsPage
            semesterId={paramsPromise.semesterId}
            user={user}
        />
    );
}
