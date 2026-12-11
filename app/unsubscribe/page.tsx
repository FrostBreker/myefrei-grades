"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Loader2, MailX, AlertTriangle, BellRing } from "lucide-react";

function UnsubscribeContent() {
    const searchParams = useSearchParams();
    const token = searchParams.get("token") || "";

    const [status, setStatus] = useState<"loading" | "unsubscribed" | "resubscribed" | "error">("loading");
    const [errorMessage, setErrorMessage] = useState<string>("");
    const [updating, setUpdating] = useState(false);

    useEffect(() => {
        if (!token) {
            queueMicrotask(() => {
                setStatus("error");
                setErrorMessage("Lien de désabonnement manquant ou invalide.");
            });
            return;
        }

        let cancelled = false;
        const doUnsubscribe = async () => {
            try {
                const res = await fetch("/api/user/unsubscribe", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ token, unsubscribed: true }),
                });
                const data = await res.json();
                if (cancelled) return;
                if (res.ok && data.success) {
                    setStatus("unsubscribed");
                } else {
                    setStatus("error");
                    setErrorMessage(data.error || "Impossible de traiter le désabonnement.");
                }
            } catch {
                if (!cancelled) {
                    setStatus("error");
                    setErrorMessage("Erreur réseau. Réessaie dans quelques instants.");
                }
            }
        };

        void doUnsubscribe();
        return () => {
            cancelled = true;
        };
    }, [token]);

    const handleToggleSubscription = async (unsubscribed: boolean) => {
        if (!token) return;
        setUpdating(true);
        try {
            const res = await fetch("/api/user/unsubscribe", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, unsubscribed }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setStatus(unsubscribed ? "unsubscribed" : "resubscribed");
            } else {
                setStatus("error");
                setErrorMessage(data.error || "Une erreur est survenue.");
            }
        } catch {
            setStatus("error");
            setErrorMessage("Erreur réseau.");
        } finally {
            setUpdating(false);
        }
    };

    return (
        <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
            <Card className="w-full max-w-md">
                <CardHeader className="text-center space-y-2">
                    {status === "loading" && (
                        <>
                            <Loader2 className="h-10 w-10 mx-auto text-primary animate-spin" />
                            <CardTitle>Traitement en cours…</CardTitle>
                            <CardDescription>
                                Nous mettons à jour tes préférences d&apos;emails.
                            </CardDescription>
                        </>
                    )}
                    {status === "unsubscribed" && (
                        <>
                            <MailX className="h-10 w-10 mx-auto text-emerald-600" />
                            <CardTitle>Tu es bien désabonné</CardTitle>
                            <CardDescription>
                                Tu ne recevras plus d&apos;emails de rappel ni d&apos;actualités de la part de MyEFREI Grades.
                            </CardDescription>
                        </>
                    )}
                    {status === "resubscribed" && (
                        <>
                            <CheckCircle2 className="h-10 w-10 mx-auto text-emerald-600" />
                            <CardTitle>Réabonnement confirmé</CardTitle>
                            <CardDescription>
                                Tu recevras de nouveau les rappels de rentrée et de semestre de MyEFREI Grades.
                            </CardDescription>
                        </>
                    )}
                    {status === "error" && (
                        <>
                            <AlertTriangle className="h-10 w-10 mx-auto text-destructive" />
                            <CardTitle>Lien invalide</CardTitle>
                            <CardDescription>{errorMessage}</CardDescription>
                        </>
                    )}
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                    {status === "unsubscribed" && (
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => void handleToggleSubscription(false)}
                            disabled={updating}
                            className="w-full cursor-pointer"
                        >
                            {updating ? (
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            ) : (
                                <BellRing className="h-4 w-4 mr-2" />
                            )}
                            Me réabonner (c&apos;était une erreur)
                        </Button>
                    )}
                    {status === "resubscribed" && (
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => void handleToggleSubscription(true)}
                            disabled={updating}
                            className="w-full cursor-pointer"
                        >
                            {updating ? (
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            ) : (
                                <MailX className="h-4 w-4 mr-2" />
                            )}
                            Me désabonner finalement
                        </Button>
                    )}
                    <Button asChild className="w-full cursor-pointer">
                        <Link href="/">Retour à MyEFREI Grades</Link>
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
}

export default function UnsubscribePage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-[70vh] flex items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            }
        >
            <UnsubscribeContent />
        </Suspense>
    );
}
