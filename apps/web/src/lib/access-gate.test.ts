import { describe, expect, it } from 'vitest';

import {
  buildWebAccessGateConfig,
  isAuthPath,
  isComingSoonPath,
  isDeveloperAllowed,
  isHealthPath,
  normalizeHost,
  parseBoolean,
  parseCsvList,
  resolveWebHostAccess,
} from './access-gate';

describe('access-gate', () => {
  it('normalizes CSV lists and boolean flags', () => {
    expect(parseCsvList(' Dev-Console.Temir.ai, ,DEV-API.TEMIR.AI ')).toEqual([
      'dev-console.temir.ai',
      'dev-api.temir.ai',
    ]);

    expect(parseBoolean('true')).toBe(true);
    expect(parseBoolean('On')).toBe(true);
    expect(parseBoolean('false')).toBe(false);
    expect(parseBoolean(undefined)).toBe(false);
  });

  it('builds config from environment values', () => {
    const config = buildWebAccessGateConfig({
      ACCESS_GATE_ENABLED: 'true',
      ACCESS_GATE_PUBLIC_WEB_HOSTS: 'temir.ai,www.temir.ai',
      ACCESS_GATE_DEV_WEB_HOSTS: 'dev-console.temir.ai',
      ACCESS_GATE_DEV_USER_IDS: 'user_1,user_2',
    });

    expect(config.enabled).toBe(true);
    expect(config.publicHosts.has('temir.ai')).toBe(true);
    expect(config.developerHosts.has('dev-console.temir.ai')).toBe(true);
    expect(config.developerUserIds.has('user_1')).toBe(true);
  });

  it('resolves host access for public/dev/unknown hosts', () => {
    const config = buildWebAccessGateConfig({
      ACCESS_GATE_PUBLIC_WEB_HOSTS: 'temir.ai',
      ACCESS_GATE_DEV_WEB_HOSTS: 'dev-console.temir.ai,temir.ai',
    });

    expect(resolveWebHostAccess(config, 'temir.ai')).toBe('hybrid');
    expect(resolveWebHostAccess(config, 'dev-console.temir.ai')).toBe('developer');
    expect(resolveWebHostAccess(config, 'foo.temir.ai')).toBe('unknown');
  });

  it('validates developer identity against allowlist', () => {
    const configWithAllowlist = buildWebAccessGateConfig({
      ACCESS_GATE_DEV_USER_IDS: 'user_abc',
    });

    expect(isDeveloperAllowed(configWithAllowlist, 'user_abc')).toBe(true);
    expect(isDeveloperAllowed(configWithAllowlist, 'user_other')).toBe(false);

    const configWithoutAllowlist = buildWebAccessGateConfig({});
    expect(isDeveloperAllowed(configWithoutAllowlist, 'any-user')).toBe(false);
    expect(isDeveloperAllowed(configWithoutAllowlist, null)).toBe(false);
  });

  it('detects gating paths and host normalization', () => {
    expect(isComingSoonPath('/coming-soon')).toBe(true);
    expect(isHealthPath('/api/health')).toBe(true);
    expect(isAuthPath('/sign-in')).toBe(true);
    expect(isAuthPath('/sign-up/foo')).toBe(true);
    expect(isAuthPath('/console')).toBe(false);

    expect(normalizeHost('Dev-Console.Temir.ai:443')).toBe('dev-console.temir.ai');
  });
});
