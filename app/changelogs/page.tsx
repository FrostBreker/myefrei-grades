import {ChangelogsPage} from "@/app/components/pages/ChangelogsPage";
import {fetchGitHubReleases} from "@lib/changelogs/githubReleases";
import {Metadata} from "next";

export const metadata: Metadata = {
    title: "Changelogs | MyEfrei Grades",
    description: "Historique des mises à jour et nouveautés de MyEfrei Grades",
};

export default async function Changelogs() {
    const {releases, error} = await fetchGitHubReleases();
    return <ChangelogsPage initialReleases={releases} initialError={error}/>;
}


