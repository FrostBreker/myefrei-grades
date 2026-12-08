import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";

// In-memory cache per user email so Navbar/page remounts don't re-hit /api/user/check-admin
const adminStatusCache = new Map<string, boolean>();

export function useIsAdmin() {
    const { data: session, status } = useSession();
    const email = session?.user?.email ?? null;
    const cachedValue = email ? adminStatusCache.get(email) : undefined;

    const [isAdmin, setIsAdmin] = useState<boolean>(cachedValue ?? false);
    const [loading, setLoading] = useState<boolean>(
        status === "loading" || (status === "authenticated" && cachedValue === undefined)
    );

    useEffect(() => {
        if (status === "loading") return;

        if (status !== "authenticated" || !email) {
            return;
        }

        const cached = adminStatusCache.get(email);
        if (cached !== undefined) {
            return;
        }

        let cancelled = false;

        const checkAdmin = async () => {
            try {
                const response = await fetch("/api/user/check-admin");
                const data = await response.json();
                const value = Boolean(data.isAdmin);
                adminStatusCache.set(email, value);
                if (!cancelled) {
                    setIsAdmin(value);
                }
            } catch (error) {
                console.error("Error checking admin status:", error);
                if (!cancelled) {
                    setIsAdmin(false);
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        void checkAdmin();

        return () => {
            cancelled = true;
        };
    }, [status, email]);

    if (status === "unauthenticated") {
        return { isAdmin: false, loading: false };
    }

    if (email && cachedValue !== undefined) {
        return { isAdmin: cachedValue, loading: false };
    }

    return { isAdmin, loading };
}
