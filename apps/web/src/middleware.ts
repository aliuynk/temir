import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

import {
  buildWebAccessGateConfig,
  isAuthPath,
  isComingSoonPath,
  isDeveloperAllowed,
  isHealthPath,
  normalizeHost,
  resolveWebHostAccess,
} from './lib/access-gate';
import {
  isConsoleCanonicalPath,
  isConsoleInternalPath,
  toConsoleCanonicalPath,
  toConsoleInternalPath,
} from './lib/console-path';
import { extractTenantId } from './lib/tenant-utils';

const isProtectedRoute = createRouteMatcher(['/console(.*)']);
const accessGateConfig = buildWebAccessGateConfig();
const CONSOLE_REWRITE_HEADER = 'x-temir-console-rewrite';

export default clerkMiddleware(async (auth, req) => {
  if (req.headers.get('x-e2e-bypass') === 'true') {
    return NextResponse.next();
  }

  const rawHost = req.headers.get('host') || '';
  const hostname = normalizeHost(rawHost);
  const pathname = req.nextUrl.pathname;
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const requestProtocol =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? `${forwardedProto}:`
      : req.nextUrl.protocol;
  const buildHostPathUrl = (targetHost: string, targetPath: string) => {
    const url = req.nextUrl.clone();
    url.hostname = targetHost;
    url.pathname = targetPath;
    url.protocol = requestProtocol;
    url.port = '';
    return url;
  };
  const redirectToComingSoon = () => NextResponse.rewrite(new URL('/coming-soon', req.url));
  const consoleHost = normalizeHost(process.env.ACCESS_GATE_CONSOLE_WEB_HOST);
  const rootDomainHost = normalizeHost(process.env.NEXT_PUBLIC_ROOT_DOMAIN);
  const isConsolePath = isConsoleInternalPath(pathname);
  const consoleCanonicalPath = isConsolePath ? toConsoleCanonicalPath(pathname) : null;
  const isKnownConsoleInternalPath =
    consoleCanonicalPath !== null && isConsoleCanonicalPath(consoleCanonicalPath);
  const isConsoleRewriteRequest = req.headers.get(CONSOLE_REWRITE_HEADER) === '1';

  if (consoleHost && hostname && hostname !== consoleHost && isKnownConsoleInternalPath) {
    const canonicalConsoleUrl = buildHostPathUrl(consoleHost, consoleCanonicalPath!);
    return NextResponse.redirect(canonicalConsoleUrl, 308);
  }

  if (rootDomainHost && hostname === `www.${rootDomainHost}`) {
    const canonicalRootUrl = buildHostPathUrl(rootDomainHost, pathname);
    return NextResponse.redirect(canonicalRootUrl, 308);
  }

  let authenticatedSession: Awaited<ReturnType<typeof auth.protect>> | null = null;
  const ensureAuthenticated = async () => {
    if (!authenticatedSession) {
      authenticatedSession = await auth.protect();
    }
    return authenticatedSession;
  };

  if (accessGateConfig.enabled) {
    const hostAccess = resolveWebHostAccess(accessGateConfig, hostname);
    const allowPathWithoutDeveloperAuth =
      isHealthPath(pathname) || isComingSoonPath(pathname) || isAuthPath(pathname);

    if (hostAccess === 'public' || hostAccess === 'unknown') {
      if (!isHealthPath(pathname) && !isComingSoonPath(pathname)) {
        return redirectToComingSoon();
      }
    }

    if (hostAccess === 'developer' && !allowPathWithoutDeveloperAuth) {
      const session = await ensureAuthenticated();
      if (!isDeveloperAllowed(accessGateConfig, session.userId)) {
        return redirectToComingSoon();
      }
    }

    if (hostAccess === 'hybrid' && !allowPathWithoutDeveloperAuth) {
      const session = await auth();
      if (!isDeveloperAllowed(accessGateConfig, session.userId ?? null)) {
        return redirectToComingSoon();
      }
    }
  }

  if (consoleHost && hostname === consoleHost) {
    if (isKnownConsoleInternalPath && !isConsoleRewriteRequest) {
      const canonicalConsoleUrl = buildHostPathUrl(consoleHost, consoleCanonicalPath!);
      return NextResponse.redirect(canonicalConsoleUrl, 308);
    }

    if (isConsolePath) {
      await ensureAuthenticated();
      return NextResponse.next();
    }

    if (isConsoleCanonicalPath(pathname)) {
      await ensureAuthenticated();
      const internalConsolePath = toConsoleInternalPath(pathname);
      const consoleUrl = buildHostPathUrl(consoleHost, internalConsolePath);
      const rewriteHeaders = new Headers(req.headers);
      rewriteHeaders.set(CONSOLE_REWRITE_HEADER, '1');
      return NextResponse.rewrite(consoleUrl, {
        request: {
          headers: rewriteHeaders,
        },
      });
    }
  }

  if (isProtectedRoute(req)) {
    await ensureAuthenticated();
  }

  // Tenant resolution
  const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
  const tenantId = extractTenantId(rawHost, rootDomain);

  const requestHeaders = new Headers(req.headers);
  if (tenantId) {
    requestHeaders.set('x-temir-tenant-id', tenantId);
  }

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  if (tenantId) {
    response.cookies.set('x-temir-tenant-id', tenantId);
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
