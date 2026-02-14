export const TENANT_COOKIE_NAME = 'x-temir-tenant-id';

export function setTenantCookie(tenantId: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  const secureAttribute = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${TENANT_COOKIE_NAME}=${encodeURIComponent(
    tenantId,
  )}; Path=/; SameSite=Lax${secureAttribute}`;
}
