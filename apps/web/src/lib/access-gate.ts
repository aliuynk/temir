export type WebHostAccess = 'public' | 'developer' | 'hybrid' | 'unknown';

export interface WebAccessGateConfig {
  enabled: boolean;
  publicHosts: Set<string>;
  developerHosts: Set<string>;
  developerUserIds: Set<string>;
}

const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);

export function parseCsvList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function normalizeHost(host: string | null | undefined): string {
  if (!host) return '';
  return host.split(':')[0]?.trim().toLowerCase() ?? '';
}

export function parseBoolean(value: string | undefined): boolean {
  return value ? TRUE_VALUES.has(value.trim().toLowerCase()) : false;
}

export function buildWebAccessGateConfig(
  env: Record<string, string | undefined> = process.env,
): WebAccessGateConfig {
  return {
    enabled: parseBoolean(env.ACCESS_GATE_ENABLED),
    publicHosts: new Set(parseCsvList(env.ACCESS_GATE_PUBLIC_WEB_HOSTS)),
    developerHosts: new Set(parseCsvList(env.ACCESS_GATE_DEV_WEB_HOSTS)),
    developerUserIds: new Set(parseCsvList(env.ACCESS_GATE_DEV_USER_IDS)),
  };
}

export function resolveWebHostAccess(config: WebAccessGateConfig, host: string): WebHostAccess {
  const isPublicHost = config.publicHosts.has(host);
  const isDeveloperHost = config.developerHosts.has(host);

  if (isPublicHost && isDeveloperHost) {
    return 'hybrid';
  }

  if (isPublicHost) {
    return 'public';
  }

  if (isDeveloperHost) {
    return 'developer';
  }

  return 'unknown';
}

export function isDeveloperAllowed(config: WebAccessGateConfig, userId: string | null): boolean {
  if (!userId) return false;

  if (config.developerUserIds.size === 0) return false;

  return config.developerUserIds.has(userId.toLowerCase());
}

export function isComingSoonPath(pathname: string): boolean {
  return pathname === '/coming-soon';
}

export function isHealthPath(pathname: string): boolean {
  return pathname === '/api/health';
}

export function isAuthPath(pathname: string): boolean {
  return pathname.startsWith('/sign-in') || pathname.startsWith('/sign-up');
}
