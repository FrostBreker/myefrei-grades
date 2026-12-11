"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ExternalLink, History, Sparkles, Tag } from "lucide-react";
import type { GitHubRelease } from "@lib/changelogs/githubReleases";

const STORAGE_KEY = "myefrei_last_seen_changelog";
const EXCLUDED_PATH_PREFIXES = ["/onboarding", "/setup", "/verify-email", "/changelogs"];

export default function WhatsNewDialog() {
    const { status } = useSession();
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    const [release, setRelease] = useState<GitHubRelease | null>(null);
    const hasCheckedRef = useRef(false);
    const hasMarkedSeenRef = useRef(false);

    const isExcludedPath = EXCLUDED_PATH_PREFIXES.some((prefix) =>
        pathname?.startsWith(prefix)
    );

    useEffect(() => {
        if (status !== "authenticated" || isExcludedPath || hasCheckedRef.current) {
            return;
        }

        hasCheckedRef.current = true;
        let cancelled = false;

        const checkChangelog = async () => {
            try {
                const res = await fetch("/api/user/changelog");
                if (!res.ok) return;
                const data = (await res.json()) as {
                    shouldShow?: boolean;
                    release?: GitHubRelease | null;
                };

                if (cancelled || !data.shouldShow || !data.release?.tag_name) {
                    return;
                }

                try {
                    const localSeen = window.localStorage.getItem(STORAGE_KEY);
                    if (localSeen === data.release.tag_name) {
                        return;
                    }
                } catch {
                    // Ignore localStorage access errors
                }

                setRelease(data.release);
                setOpen(true);
            } catch {
                // Non-critical UI notification — fail silently
            }
        };

        void checkChangelog();

        return () => {
            cancelled = true;
        };
    }, [status, isExcludedPath]);

    const markAsSeen = useCallback((version: string) => {
        if (hasMarkedSeenRef.current) return;
        hasMarkedSeenRef.current = true;

        try {
            window.localStorage.setItem(STORAGE_KEY, version);
        } catch {
            // Ignore localStorage errors
        }

        void fetch("/api/user/changelog", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ version }),
        }).catch(() => {
            // Ignore network errors
        });
    }, []);

    const handleOpenChange = (nextOpen: boolean) => {
        if (!nextOpen && release?.tag_name) {
            markAsSeen(release.tag_name);
        }
        setOpen(nextOpen);
    };

    const handleDismiss = () => {
        if (release?.tag_name) {
            markAsSeen(release.tag_name);
        }
        setOpen(false);
    };

    if (!release) return null;

    const formattedDate = release.published_at
        ? new Date(release.published_at).toLocaleDateString("fr-FR", {
              day: "numeric",
              month: "long",
              year: "numeric",
          })
        : null;

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col gap-0 p-0 overflow-hidden">
                <DialogHeader className="px-6 pt-6 pb-4 border-b bg-muted/30">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                        <Badge className="gap-1 text-xs">
                            <Sparkles className="h-3 w-3" />
                            Nouveautés
                        </Badge>
                        <Badge variant="secondary" className="gap-1 text-xs font-mono">
                            <Tag className="h-3 w-3" />
                            {release.tag_name}
                        </Badge>
                        {formattedDate && (
                            <span className="text-xs text-muted-foreground">
                                Publié le {formattedDate}
                            </span>
                        )}
                    </div>
                    <DialogTitle className="text-lg sm:text-xl leading-snug pr-6">
                        {release.name || `Mise à jour ${release.tag_name}`}
                    </DialogTitle>
                    <DialogDescription className="text-xs sm:text-sm">
                        Découvre les dernières fonctionnalités et améliorations de MyEFREI Grades.
                    </DialogDescription>
                </DialogHeader>

                <div className="px-6 py-4 overflow-y-auto flex-1 text-foreground">
                    {release.body ? (
                        <ReactMarkdown
                            components={{
                                h1: ({ children }) => (
                                    <h1 className="text-lg font-bold mt-3 mb-2 first:mt-0">{children}</h1>
                                ),
                                h2: ({ children }) => (
                                    <h2 className="text-base font-semibold mt-4 mb-2 first:mt-0">{children}</h2>
                                ),
                                h3: ({ children }) => (
                                    <h3 className="text-sm font-semibold mt-3 mb-1">{children}</h3>
                                ),
                                p: ({ children }) => (
                                    <p className="text-sm my-1.5 leading-relaxed">{children}</p>
                                ),
                                ul: ({ children }) => (
                                    <ul className="list-disc ml-5 my-2 space-y-1">{children}</ul>
                                ),
                                ol: ({ children }) => (
                                    <ol className="list-decimal ml-5 my-2 space-y-1">{children}</ol>
                                ),
                                li: ({ children }) => (
                                    <li className="text-sm leading-relaxed">{children}</li>
                                ),
                                a: ({ href, children }) => (
                                    <a
                                        href={href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-primary hover:underline"
                                    >
                                        {children}
                                    </a>
                                ),
                                code: ({ children }) => (
                                    <code className="bg-muted px-1.5 py-0.5 rounded text-xs font-mono">
                                        {children}
                                    </code>
                                ),
                                pre: ({ children }) => (
                                    <pre className="bg-muted p-3 rounded-md overflow-x-auto text-xs my-2">
                                        {children}
                                    </pre>
                                ),
                                blockquote: ({ children }) => (
                                    <blockquote className="border-l-2 border-primary pl-3 italic text-muted-foreground my-2">
                                        {children}
                                    </blockquote>
                                ),
                                strong: ({ children }) => (
                                    <strong className="font-semibold">{children}</strong>
                                ),
                                em: ({ children }) => <em className="italic">{children}</em>,
                                hr: () => <hr className="my-3 border-border" />,
                            }}
                        >
                            {release.body}
                        </ReactMarkdown>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            Une nouvelle version de MyEFREI Grades est disponible ! Consulte les détails sur GitHub.
                        </p>
                    )}
                </div>

                <DialogFooter className="px-6 py-4 border-t bg-muted/20 flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="flex-1 sm:flex-none cursor-pointer gap-1.5"
                        >
                            <a
                                href={release.html_url}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Voir sur GitHub
                            </a>
                        </Button>
                        <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            onClick={handleDismiss}
                            className="flex-1 sm:flex-none cursor-pointer gap-1.5"
                        >
                            <Link href="/changelogs">
                                <History className="h-3.5 w-3.5" />
                                Historique
                            </Link>
                        </Button>
                    </div>
                    <Button
                        type="button"
                        onClick={handleDismiss}
                        className="w-full sm:w-auto cursor-pointer"
                    >
                        C&apos;est parti !
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
