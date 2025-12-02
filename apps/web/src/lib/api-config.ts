export const getApiOptions = (tenantId?: string | null) => {
    const headers: Record<string, string> = {};
    if (tenantId) {
        headers['x-tenant-id'] = tenantId;
    }
    return {
        headers,
    };
};
