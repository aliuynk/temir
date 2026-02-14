const RESERVED_SUBDOMAINS = new Set(['www', 'api', 'console']);

function normalizeDomain(input?: string): string | null {
  if (!input) return null;

  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;

  const withoutProtocol = trimmed.replace(/^https?:\/\//, '');
  const withoutPath = withoutProtocol.split('/')[0] ?? withoutProtocol;
  const withoutPort = withoutPath.split(':')[0] ?? withoutPath;

  return withoutPort || null;
}

export function extractTenantId(hostname: string, rootDomain?: string): string | null {
  if (!hostname) return null;

  // Remove port if present - split always returns at least one element
  const cleanHost = (hostname.split(':')[0] ?? hostname).toLowerCase();
  const parts = cleanHost.split('.');
  const normalizedRootDomain = normalizeDomain(rootDomain);

  if (normalizedRootDomain) {
    const suffix = `.${normalizedRootDomain}`;
    if (cleanHost.endsWith(suffix)) {
      const candidate = cleanHost.slice(0, -suffix.length);
      if (!candidate || candidate.includes('.') || RESERVED_SUBDOMAINS.has(candidate)) {
        return null;
      }
      return candidate;
    }
    return null;
  } else {
    // Fallback heuristic for development environments
    if (cleanHost.includes('localhost')) {
      // localhost -> null
      // foo.localhost -> foo
      if (parts.length > 1) {
        const candidate = parts[0] ?? null;
        if (candidate && !RESERVED_SUBDOMAINS.has(candidate)) {
          return candidate;
        }
      }
    } else {
      // something.com -> null
      // foo.something.com -> foo
      if (parts.length > 2) {
        const candidate = parts[0] ?? null;
        if (candidate && !RESERVED_SUBDOMAINS.has(candidate)) {
          return candidate;
        }
      }
    }
  }
  return null;
}

export function makeTenantUrl(tenantId: string, path: string = '/console'): string {
  // Ensure path starts with /
  const safePath = path.startsWith('/') ? path : `/${path}`;

  const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN;

  if (rootDomain) {
    const protocol = rootDomain.includes('localhost') ? 'http' : 'https';
    return `${protocol}://${tenantId}.${rootDomain}${safePath}`;
  }

  // Development / Localhost fallback
  if (typeof window !== 'undefined') {
    const port = window.location.port ? `:${window.location.port}` : '';
    return `${window.location.protocol}//${tenantId}.localhost${port}${safePath}`;
  }

  return safePath;
}
