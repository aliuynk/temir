export function extractTenantId(hostname: string, rootDomain?: string): string | null {
    if (!hostname) return null;

    const cleanHost = hostname.split(':')[0];
    const parts = cleanHost.split('.');

    if (rootDomain) {
        if (cleanHost.endsWith(rootDomain) && cleanHost !== rootDomain) {
            return cleanHost.replace(`.${rootDomain}`, '');
        }
    } else {
        // Fallback heuristic
        if (cleanHost.includes('localhost')) {
            // localhost -> null
            // foo.localhost -> foo
            if (parts.length > 1) return parts[0];
        } else {
            // something.com -> null
            // foo.something.com -> foo
            if (parts.length > 2) return parts[0];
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
