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
    pendingRequestsCount: 0,
};

const accessCache = new Map<string, GovernanceAccessState>();

export function clearGovernanceAccessCache() {
    accessCache.clear();
}

export function useGovernanceAccess() {
    const { data: session, status } = useSession();
    const email = session?.user?.email ?? null;
    const cached = email ? accessCache.get(email) : undefined;

    const [state, setState] = useState<GovernanceAccessState>(
        cached ?? { ...DEFAULT_STATE, loading: status === "loading" || status === "authenticated" }
    );

    useEffect(() => {
        if (status === "loading") return;
        if (status !== "authenticated" || !email) {
            return;
        }
        if (accessCache.has(email)) {
            return;
        }

        let cancelled = false;
        const load = async () => {
            try {
                const res = await fetch("/api/governance/me");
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
    }, [status, email]);

    if (status === "unauthenticated") {
        return DEFAULT_STATE;
    }
    if (email && cached) {
        return cached;
    }
    return state;
}
