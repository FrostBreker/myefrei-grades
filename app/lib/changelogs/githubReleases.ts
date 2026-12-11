export const GITHUB_OWNER = "FrostBreker";
export const GITHUB_REPO = "myefrei-grades";
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;

export interface GitHubRelease {
    id: number;
    tag_name: string;
    name: string;
    body: string;
    published_at: string;
    html_url: string;
    prerelease: boolean;
    draft?: boolean;
}

export async function fetchGitHubReleases(): Promise<{
    releases: GitHubRelease[];
    error: string | null;
}> {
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
                next: { revalidate: 3600 },
            }
        );

        if (!response.ok) {
            if (response.status === 404) {
                return { releases: [], error: "Repository non trouvé" };
            }
            if (response.status === 403) {
                return {
                    releases: [],
                    error: "Limite d'API GitHub atteinte. Réessaye plus tard.",
                };
            }
            return {
                releases: [],
                error: "Erreur lors de la récupération des releases",
            };
        }

        const data: GitHubRelease[] = await response.json();
        const published = Array.isArray(data)
            ? data.filter((r) => !r.draft)
            : [];
        return { releases: published, error: null };
    } catch (err) {
        return {
            releases: [],
            error: err instanceof Error ? err.message : "Une erreur est survenue",
        };
    }
}

export async function fetchLatestGitHubRelease(): Promise<GitHubRelease | null> {
    const { releases } = await fetchGitHubReleases();
    if (releases.length === 0) return null;
    const stable = releases.find((r) => !r.prerelease);
    return stable ?? releases[0];
}
