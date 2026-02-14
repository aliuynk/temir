'use client';

import { useEffect, useState } from 'react';

import { TENANT_COOKIE_NAME } from '@/lib/tenant-cookie';
import { extractTenantId } from '../lib/tenant-utils';

export function useTenant() {
  const [tenantId, setTenantId] = useState<string | null>(null);

  useEffect(() => {
    // Try to get from cookie first (set by middleware)
    const match = document.cookie.match(new RegExp(`(^| )${TENANT_COOKIE_NAME}=([^;]+)`));
    if (match?.[2]) {
      setTenantId(decodeURIComponent(match[2]));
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
