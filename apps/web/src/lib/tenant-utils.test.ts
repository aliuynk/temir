import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { extractTenantId, makeTenantUrl } from './tenant-utils';

describe('extractTenantId', () => {
  it('should return null for empty hostname', () => {
    expect(extractTenantId('')).toBeNull();
  });

  it('should extract tenant from localhost subdomain', () => {
    expect(extractTenantId('foo.localhost')).toBe('foo');
    expect(extractTenantId('foo.localhost:3000')).toBe('foo');
  });

  it('should return null for localhost root', () => {
    expect(extractTenantId('localhost')).toBeNull();
    expect(extractTenantId('localhost:3000')).toBeNull();
  });

  it('should extract tenant from custom domain with root domain configured', () => {
    expect(extractTenantId('foo.myapp.com', 'myapp.com')).toBe('foo');
  });

  it('should return null for root domain itself', () => {
    expect(extractTenantId('myapp.com', 'myapp.com')).toBeNull();
  });

  it('should ignore reserved subdomains on configured root domain', () => {
    expect(extractTenantId('console.myapp.com', 'myapp.com')).toBeNull();
    expect(extractTenantId('www.myapp.com', 'myapp.com')).toBeNull();
    expect(extractTenantId('api.myapp.com', 'myapp.com')).toBeNull();
  });

  it('should ignore nested subdomains for tenant extraction', () => {
    expect(extractTenantId('foo.bar.myapp.com', 'myapp.com')).toBeNull();
  });

  it('should fallback to part extraction if no root domain configured', () => {
    expect(extractTenantId('foo.bar.com')).toBe('foo');
    expect(extractTenantId('bar.com')).toBeNull(); // length 2
  });
});

describe('makeTenantUrl', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('should construct url with root domain', () => {
    process.env.NEXT_PUBLIC_ROOT_DOMAIN = 'app.com';
    expect(makeTenantUrl('foo')).toBe('https://foo.app.com/console');
    expect(makeTenantUrl('foo', '/settings')).toBe('https://foo.app.com/settings');
  });

  it('should handle localhost root domain correctly', () => {
    process.env.NEXT_PUBLIC_ROOT_DOMAIN = 'localhost:3000';
    expect(makeTenantUrl('foo')).toBe('http://foo.localhost:3000/console');
  });
});
