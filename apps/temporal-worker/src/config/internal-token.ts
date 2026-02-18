const DEFAULT_INTERNAL_API_TOKEN = 'dev-internal-token';

/**
 * Resolve the internal API token with production-safe behavior.
 *
 * - Production: token is required and must not be the development default.
 * - Non-production: allow fallback for local development convenience.
 */
export function getInternalApiToken(callerName: string): string {
  const token = process.env.INTERNAL_API_TOKEN;
  const isProduction =
    process.env.NODE_ENV?.toLowerCase() === 'production' ||
    Boolean(process.env.KUBERNETES_SERVICE_HOST);

  if (isProduction) {
    if (!token) {
      throw new Error(
        `[${callerName}] INTERNAL_API_TOKEN must be configured in production. Refusing to start with a development fallback.`,
      );
    }

    if (token === DEFAULT_INTERNAL_API_TOKEN) {
      throw new Error(
        `[${callerName}] INTERNAL_API_TOKEN must not be "${DEFAULT_INTERNAL_API_TOKEN}" in production.`,
      );
    }

    return token;
  }

  if (!token) {
    console.warn(
      `[${callerName}] INTERNAL_API_TOKEN is not set. Using "${DEFAULT_INTERNAL_API_TOKEN}" for local development.`,
    );
    return DEFAULT_INTERNAL_API_TOKEN;
  }

  return token;
}
