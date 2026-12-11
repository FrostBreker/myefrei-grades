"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Loader2, LogIn } from "lucide-react";

const ERROR_MESSAGES: Record<string, { title: string; description: string }> = {
    expired: {
        title: "Lien expiré ou déjà utilisé",
        description:
            "Chaque lien de connexion ne fonctionne qu'une seule fois et pendant quelques jours. Connecte-toi avec Google pour continuer.",
    },
    invalid: {
        title: "Connexion par lien indisponible",
        description:
            "Ce compte doit se connecter avec Google (comptes administrateurs et délégués).",
    },
    error: {
        title: "Erreur de connexion",
        description: "Une erreur est survenue. Connecte-toi avec Google pour continuer.",
    },
};

function MagicLinkContent() {
    const searchParams = useSearchParams();
    const token = searchParams.get("token") || "";
    const errorKey = searchParams.get("error");
    const [submitting, setSubmitting] = useState(false);

    const error = errorKey ? ERROR_MESSAGES[errorKey] ?? ERROR_MESSAGES.error : !token ? ERROR_MESSAGES.expired : null;

    return (
        <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
            <Card className="w-full max-w-md">
                <CardHeader className="text-center space-y-2">
                    {error ? (
                        <>
                            <AlertTriangle className="h-10 w-10 mx-auto text-destructive" />
                            <CardTitle>{error.title}</CardTitle>
                            <CardDescription>{error.description}</CardDescription>
                        </>
                    ) : (
                        <>
                            <LogIn className="h-10 w-10 mx-auto text-primary" />
                            <CardTitle>Connexion à MyEFREI Grades</CardTitle>
                            <CardDescription>
                                Clique sur le bouton pour te connecter. Ce lien ne fonctionne qu&apos;une seule fois :
                                ne le transfère à personne.
                            </CardDescription>
                        </>
                    )}
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                    {error ? (
                        <Button
                            type="button"
                            className="w-full cursor-pointer"
                            onClick={() => signIn("google", { callbackUrl: "/grades" })}
                        >
                            Se connecter avec Google
                        </Button>
                    ) : (
                        <form method="POST" action="/api/auth/magic-link" onSubmit={() => setSubmitting(true)}>
                            <input type="hidden" name="token" value={token} />
                            <Button type="submit" className="w-full cursor-pointer" disabled={submitting}>
                                {submitting ? (
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                ) : (
                                    <LogIn className="h-4 w-4 mr-2" />
                                )}
                                Me connecter
                            </Button>
                        </form>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

export default function MagicLinkPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-[70vh] flex items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            }
        >
            <MagicLinkContent />
        </Suspense>
    );
}
