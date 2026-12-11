import { NextRequest, NextResponse } from 'next/server';
import { containsMongoOperator } from '@lib/api/mongoOperators';
import { consumeRateLimit, matchRateLimitRules } from '@lib/api/rateLimit';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function getAllowedOrigins(request: NextRequest): Set<string> {
    const allowed = new Set<string>();
    for (const value of [process.env.NEXTAUTH_URL, process.env.NEXT_PUBLIC_APP_URL]) {
        if (!value) continue;
        try {
            allowed.add(new URL(value).origin);
        } catch {
            // ignore malformed env values
        }
    }
    // Fallback when no app URL is configured (local dev)
    if (allowed.size === 0) {
        allowed.add(request.nextUrl.origin);
    }
    return allowed;
}

function forbidden(message: string) {
    return NextResponse.json({ error: message }, { status: 403 });
}

const SESSION_COOKIES = ['__Secure-next-auth.session-token', 'next-auth.session-token'];

async function sha256(value: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Rate-limit identity: the session (hashed) when logged in, else the client IP.
 * Sessions are preferred because many students share the school's NAT IP.
 */
async function getClientKey(request: NextRequest): Promise<string> {
    for (const name of SESSION_COOKIES) {
        const value = request.cookies.get(name)?.value || request.cookies.get(`${name}.0`)?.value;
        if (value) return `s:${(await sha256(value)).slice(0, 32)}`;
    }
    const ip =
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        request.headers.get('x-real-ip') ||
        'unknown';
    return `ip:${ip}`;
}

async function applyRateLimit(request: NextRequest): Promise<NextResponse | null> {
    const rules = matchRateLimitRules(request.method, request.nextUrl.pathname);
    if (rules.length === 0) return null;

    const clientKey = await getClientKey(request);
    for (const rule of rules) {
        const { allowed, retryAfterSeconds } = consumeRateLimit(
            `${rule.id}:${clientKey}`,
            rule.limit,
            rule.windowMs
        );
        if (!allowed) {
            return NextResponse.json(
                { error: 'Trop de requêtes, réessayez dans quelques instants.' },
                { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } }
            );
        }
    }
    return null;
}

export async function proxy(request: NextRequest) {
    if (!request.nextUrl.pathname.startsWith('/api/')) {
        return NextResponse.next();
    }

    const rateLimited = await applyRateLimit(request);
    if (rateLimited) return rateLimited;

    if (!MUTATING_METHODS.has(request.method)) {
        return NextResponse.next();
    }

    // ---- CSRF ----
    // Browsers always send Sec-Fetch-Site: refuse cross-site state-changing requests,
    // even when the Origin header is missing.
    if (request.headers.get('sec-fetch-site') === 'cross-site') {
        return forbidden('Origin not authorized');
    }

    const origin = request.headers.get('origin');
    if (origin) {
        let originValue: string;
        try {
            originValue = new URL(origin).origin;
        } catch {
            return forbidden('Origin not authorized');
        }
        const rawHost =
            request.headers.get('x-forwarded-host') || request.headers.get('host');
        const host = rawHost?.split(',')[0]?.trim();
        const sameHost = Boolean(host) && new URL(originValue).host === host;
        if (!sameHost && !getAllowedOrigins(request).has(originValue)) {
            return forbidden('Origin not authorized');
        }
    }

    // ---- MongoDB operator injection guard (defense in depth) ----
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
        try {
            const text = await request.text();
            if (text) {
                const parsed: unknown = JSON.parse(text);
                if (containsMongoOperator(parsed)) {
                    return NextResponse.json(
                        { error: 'Paramètres invalides' },
                        { status: 400 }
                    );
                }
            }
        } catch {
            // Malformed JSON: let the route handler answer with its own 400
        }
    }

    return NextResponse.next();
}

export const config = {
    matcher: '/api/:path*',
};
