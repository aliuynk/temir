export const getApiOptions = (tenantId?: string | null) => {
  const headers: Record<string, string> = {};
  if (tenantId) {
    headers['x-temir-tenant-id'] = tenantId;
  }
  return {
    headers,
  };
};
