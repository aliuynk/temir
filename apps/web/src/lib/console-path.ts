const CONSOLE_BASE_PATH = '/console';
const CONSOLE_CANONICAL_PREFIXES = [
  '/helpers',
  '/marketplace',
  '/runs',
  '/receipts',
  '/settings',
  '/builder',
  '/integrations',
];

export function isConsoleInternalPath(pathname: string): boolean {
  return pathname === CONSOLE_BASE_PATH || pathname.startsWith(`${CONSOLE_BASE_PATH}/`);
}

export function toConsoleCanonicalPath(pathname: string): string {
  if (pathname === CONSOLE_BASE_PATH) {
    return '/';
  }

  if (pathname.startsWith(`${CONSOLE_BASE_PATH}/`)) {
    return pathname.slice(CONSOLE_BASE_PATH.length);
  }

  return pathname;
}

export function toConsoleInternalPath(pathname: string): string {
  if (isConsoleInternalPath(pathname)) {
    return pathname;
  }

  if (pathname === '/') {
    return CONSOLE_BASE_PATH;
  }

  return `${CONSOLE_BASE_PATH}${pathname}`;
}

export function isConsoleCanonicalPath(pathname: string): boolean {
  if (pathname === '/') {
    return true;
  }

  return CONSOLE_CANONICAL_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function normalizeConsolePathname(pathname: string): string {
  if (isConsoleCanonicalPath(pathname)) {
    return toConsoleInternalPath(pathname);
  }

  return pathname;
}
