"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";

export type ToastVariant = "success" | "error" | "info";

interface ToastItem {
    id: number;
    message: string;
    variant: ToastVariant;
}

type Listener = (item: ToastItem) => void;

const listeners = new Set<Listener>();
let nextId = 1;

function emitToast(message: string, variant: ToastVariant) {
    const item: ToastItem = { id: nextId++, message, variant };
    listeners.forEach((listener) => listener(item));
}

export const toast = {
    success: (message: string) => emitToast(message, "success"),
    error: (message: string) => emitToast(message, "error"),
    info: (message: string) => emitToast(message, "info"),
};

export function Toaster() {
    const [toasts, setToasts] = useState<ToastItem[]>([]);

    useEffect(() => {
        const handleNewToast: Listener = (item) => {
            setToasts((prev) => [...prev.slice(-3), item]);
            window.setTimeout(() => {
                setToasts((prev) => prev.filter((t) => t.id !== item.id));
            }, 3800);
        };

        listeners.add(handleNewToast);
        return () => {
            listeners.delete(handleNewToast);
        };
    }, []);

    if (toasts.length === 0) return null;

    return (
        <div
            aria-live="polite"
            className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
        >
            {toasts.map((item) => {
                const styles =
                    item.variant === "success"
                        ? "border-emerald-500/40 bg-background text-foreground shadow-lg"
                        : item.variant === "error"
                        ? "border-red-500/40 bg-background text-foreground shadow-lg"
                        : "border-border bg-background text-foreground shadow-lg";

                return (
                    <div
                        key={item.id}
                        role="status"
                        className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm animate-in fade-in slide-in-from-bottom-2 duration-200 ${styles}`}
                    >
                        {item.variant === "success" && (
                            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                        )}
                        {item.variant === "error" && (
                            <XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                        )}
                        {item.variant === "info" && (
                            <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        )}
                        <span className="flex-1 text-xs sm:text-sm leading-snug whitespace-pre-line">
                            {item.message}
                        </span>
                        <button
                            type="button"
                            onClick={() => setToasts((prev) => prev.filter((t) => t.id !== item.id))}
                            className="text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                            aria-label="Fermer la notification"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                );
            })}
        </div>
    );
}
