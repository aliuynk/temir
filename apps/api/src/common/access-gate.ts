export interface ApiAccessGateConfig {
  enabled: boolean;
  publicHosts: Set<string>;
  allowedPathPrefixes: string[];
}

const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);

function parseCsvList(value: string | undefined): string[] {
  if (!value) return [];

  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeHost(host: string | null | undefined): string {
  if (!host) return '';
  return host.split(':')[0]?.trim().toLowerCase() ?? '';
}

function normalizePath(path: string): string {
  const withoutQuery = path.split('?')[0] ?? path;
  if (!withoutQuery.startsWith('/')) {
    return `/${withoutQuery}`;
  }
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery;
}

function isAllowedPath(path: string, prefixes: string[]): boolean {
  const normalizedPath = normalizePath(path);

  return prefixes.some((prefix) => {
    const normalizedPrefix = normalizePath(prefix);
    if (normalizedPrefix === '/') return true;
    if (normalizedPath === normalizedPrefix) return true;
    return normalizedPath.startsWith(`${normalizedPrefix}/`);
  });
}

function parseBoolean(value: string | undefined): boolean {
  return value ? TRUE_VALUES.has(value.trim().toLowerCase()) : false;
}

export function buildApiAccessGateConfig(
  env: Record<string, string | undefined> = process.env,
): ApiAccessGateConfig {
  return {
    enabled: parseBoolean(env.ACCESS_GATE_ENABLED),
    publicHosts: new Set(
      parseCsvList(env.ACCESS_GATE_PUBLIC_API_HOSTS).map((host) => normalizeHost(host)),
    ),
    allowedPathPrefixes: parseCsvList(env.ACCESS_GATE_PUBLIC_API_ALLOW_PATH_PREFIXES),
  };
}

export function shouldBlockPublicApiRequest(
  config: ApiAccessGateConfig,
  host: string | null | undefined,
  path: string,
): boolean {
  if (!config.enabled) return false;

  const normalizedHost = normalizeHost(host);
  if (!normalizedHost || !config.publicHosts.has(normalizedHost)) return false;

  if (isAllowedPath(path, config.allowedPathPrefixes)) return false;

  return true;
}
