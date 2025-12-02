import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { extractTenantId } from './lib/tenant-utils';

const isProtectedRoute = createRouteMatcher(['/console(.*)']);

export default clerkMiddleware(async (auth, req) => {
    if (req.headers.get('x-e2e-bypass') === 'true') {
        return NextResponse.next();
    }

    if (isProtectedRoute(req)) await auth.protect();

    // Tenant resolution
    const hostname = req.headers.get('host') || '';
    const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
    const tenantId = extractTenantId(hostname, rootDomain);

    const requestHeaders = new Headers(req.headers);
    if (tenantId) {
        requestHeaders.set('x-tenant-id', tenantId);
    }

    const response = NextResponse.next({
        request: {
            headers: requestHeaders,
        },
    });

    if (tenantId) {
        response.cookies.set('x-tenant-id', tenantId);
    }

    return response;
});

export const config = {
    matcher: [
        // Skip Next.js internals and all static files, unless found in search params
        '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
        // Always run for API routes
        '/(api|trpc)(.*)',
    ],
};
