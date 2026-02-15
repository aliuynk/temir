function normalizeHost(value: string): string {
  const withoutProtocol = value.replace(/^https?:\/\//i, '');
  const withoutPath = withoutProtocol.split('/')[0] ?? withoutProtocol;

  return withoutPath.trim().toLowerCase();
}

export function getConsoleEntryHref(
  env: Record<string, string | undefined> = process.env,
): string {
  const rawHost = env.ACCESS_GATE_CONSOLE_WEB_HOST;
  if (!rawHost) {
    return '/console';
  }

  const host = normalizeHost(rawHost);
  if (!host) {
    return '/console';
  }

  const protocol = host.includes('localhost') ? 'http' : 'https';
  return `${protocol}://${host}`;
}
