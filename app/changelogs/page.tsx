import {ChangelogsPage, GitHubRelease} from "@/app/components/pages/ChangelogsPage";
import {Metadata} from "next";

export const metadata: Metadata = {
    title: "Changelogs | MyEfrei Grades",
    description: "Historique des mises à jour et nouveautés de MyEfrei Grades",
};

const GITHUB_OWNER = "FrostBreker";
const GITHUB_REPO = "myefrei-grades";

async function fetchGitHubReleases(): Promise<{releases: GitHubRelease[]; error: string | null}> {
    try {
        const headers: Record<string, string> = {
            Accept: "application/vnd.github.v3+json",
            "User-Agent": "myefrei-grades",
        };
        if (process.env.GITHUB_TOKEN) {
            headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
        }

        const response = await fetch(
            `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases`,
            {
                headers,
                next: {revalidate: 3600},
            }
        );

        if (!response.ok) {
            if (response.status === 404) {
                return {releases: [], error: "Repository non trouvé"};
            }
            if (response.status === 403) {
                return {releases: [], error: "Limite d'API GitHub atteinte. Réessaye plus tard."};
            }
            return {releases: [], error: "Erreur lors de la récupération des releases"};
        }

        const data: GitHubRelease[] = await response.json();
        return {releases: Array.isArray(data) ? data : [], error: null};
    } catch (err) {
        return {
            releases: [],
            error: err instanceof Error ? err.message : "Une erreur est survenue",
        };
    }
}

export default async function Changelogs() {
    const {releases, error} = await fetchGitHubReleases();
    return <ChangelogsPage initialReleases={releases} initialError={error}/>;
}


