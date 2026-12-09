import { NextRequest, NextResponse } from 'next/server';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function proxy(request: NextRequest) {
    if (
        MUTATING_METHODS.has(request.method) &&
        request.nextUrl.pathname.startsWith('/api/')
    ) {
        const origin = request.headers.get('origin');
        if (origin) {
            const rawHost =
                request.headers.get('x-forwarded-host') ||
                request.headers.get('host');
            const host = rawHost?.split(',')[0]?.trim();

            if (!host) {
                return NextResponse.json(
                    { error: 'Host is required' },
                    { status: 400 }
                );
            }

            try {
                const originHost = new URL(origin).host;
                if (originHost !== host) {
                    return NextResponse.json(
                        { error: 'Origin not authorized' },
                        { status: 403 }
                    );
                }
            } catch {
                return NextResponse.json(
                    { error: 'Origin not authorized' },
                    { status: 403 }
                );
            }
        }
    }

    return NextResponse.next();
}

export const config = {
    matcher: '/api/:path*',
};
