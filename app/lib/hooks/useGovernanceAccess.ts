"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { DelegateRole, GroupScope, PromoScope } from "@lib/governance/types";

export interface GovernanceAccessState {
    loading: boolean;
    isAdmin: boolean;
    hasAnyGovernanceRole: boolean;
    isPromoLeadAny: boolean;
    roles: DelegateRole[];
    promoScopes: PromoScope[];
    groupScopes: GroupScope[];
    openReportsCount: number;
    openFeedbackCount: number;
    pendingRequestsCount: number;
}

const DEFAULT_STATE: GovernanceAccessState = {
    loading: false,
    isAdmin: false,
    hasAnyGovernanceRole: false,
    isPromoLeadAny: false,
    roles: [],
    promoScopes: [],
    groupScopes: [],
    openReportsCount: 0,
    openFeedbackCount: 0,
    pendingRequestsCount: 0,
};

const accessCache = new Map<string, GovernanceAccessState>();
const listeners = new Set<() => void>();

export function clearGovernanceAccessCache() {
    accessCache.clear();
}

/**
 * Clears cached governance access & notifies all mounted hooks (e.g. Navbar)
 * to re-fetch badge counts immediately after a report or ticket is resolved.
 */
export function invalidateGovernanceAccessCache() {
    accessCache.clear();
    listeners.forEach((fn) => fn());
}

export function useGovernanceAccess() {
    const { data: session, status } = useSession();
    const email = session?.user?.email ?? null;
    const [revision, setRevision] = useState(0);
    const cached = email ? accessCache.get(email) : undefined;

    const [state, setState] = useState<GovernanceAccessState>(
        cached ?? { ...DEFAULT_STATE, loading: status === "loading" || status === "authenticated" }
    );

    useEffect(() => {
        const onInvalidate = () => setRevision((r) => r + 1);
        listeners.add(onInvalidate);
        return () => {
            listeners.delete(onInvalidate);
        };
    }, []);

    useEffect(() => {
        if (status === "loading") return;
        if (status !== "authenticated" || !email) {
            return;
        }
        if (accessCache.has(email)) {
            setState(accessCache.get(email)!);
            return;
        }

        let cancelled = false;
        const load = async () => {
            try {
                const res = await fetch("/api/governance/me", { cache: "no-store" });
                const data = await res.json();
                const next: GovernanceAccessState = {
                    loading: false,
                    isAdmin: Boolean(data.isAdmin),
                    hasAnyGovernanceRole: Boolean(data.hasAnyGovernanceRole),
                    isPromoLeadAny: Boolean(data.isPromoLeadAny),
                    roles: Array.isArray(data.roles) ? data.roles : [],
                    promoScopes: Array.isArray(data.promoScopes) ? data.promoScopes : [],
                    groupScopes: Array.isArray(data.groupScopes) ? data.groupScopes : [],
                    openReportsCount: Number(data.openReportsCount) || 0,
                    openFeedbackCount: Number(data.openFeedbackCount) || 0,
                    pendingRequestsCount: Number(data.pendingRequestsCount) || 0,
                };
                accessCache.set(email, next);
                if (!cancelled) setState(next);
            } catch (err) {
                console.error("Error fetching governance access:", err);
                if (!cancelled) setState({ ...DEFAULT_STATE, loading: false });
            }
        };

        void load();
        return () => {
            cancelled = true;
        };
    }, [status, email, revision]);

    if (status === "unauthenticated") {
        return DEFAULT_STATE;
    }
    if (email && cached) {
        return cached;
    }
    return state;
}
