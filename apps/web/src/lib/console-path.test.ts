import { describe, expect, it } from 'vitest';

import {
  isConsoleCanonicalPath,
  isConsoleInternalPath,
  normalizeConsolePathname,
  toConsoleCanonicalPath,
  toConsoleInternalPath,
} from './console-path';

describe('console-path', () => {
  it('maps internal console routes to canonical routes', () => {
    expect(toConsoleCanonicalPath('/console')).toBe('/');
    expect(toConsoleCanonicalPath('/console/helpers')).toBe('/helpers');
    expect(toConsoleCanonicalPath('/helpers')).toBe('/helpers');
  });

  it('maps canonical console routes back to internal routes', () => {
    expect(toConsoleInternalPath('/')).toBe('/console');
    expect(toConsoleInternalPath('/helpers')).toBe('/console/helpers');
    expect(toConsoleInternalPath('/console/helpers')).toBe('/console/helpers');
  });

  it('identifies canonical and internal console paths', () => {
    expect(isConsoleInternalPath('/console/runs')).toBe(true);
    expect(isConsoleInternalPath('/runs')).toBe(false);

    expect(isConsoleCanonicalPath('/')).toBe(true);
    expect(isConsoleCanonicalPath('/runs')).toBe(true);
    expect(isConsoleCanonicalPath('/console/runs')).toBe(false);
  });

  it('normalizes canonical paths for console navigation state', () => {
    expect(normalizeConsolePathname('/helpers')).toBe('/console/helpers');
    expect(normalizeConsolePathname('/console/helpers')).toBe('/console/helpers');
    expect(normalizeConsolePathname('/marketplace')).toBe('/console/marketplace');
    expect(normalizeConsolePathname('/onboarding')).toBe('/onboarding');
  });
});
