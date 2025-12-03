'use client';

import { useEffect, useState } from 'react';
import { extractTenantId } from '../lib/tenant-utils';

export function useTenant() {
    const [tenantId, setTenantId] = useState<string | null>(null);

    useEffect(() => {
        // Try to get from cookie first (set by middleware)
        const match = document.cookie.match(new RegExp('(^| )x-tenant-id=([^;]+)'));
        if (match?.[2]) {
            setTenantId(match[2]);
            return;
        }

        // Fallback to domain parsing
        const hostname = window.location.hostname;
        const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN;

        const extracted = extractTenantId(hostname, rootDomain);
        if (extracted) {
            setTenantId(extracted);
        }
    }, []);

    return tenantId;
}
