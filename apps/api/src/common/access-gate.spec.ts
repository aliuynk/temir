import { buildApiAccessGateConfig, shouldBlockPublicApiRequest } from './access-gate';

describe('API access gate', () => {
  it('blocks non-allowlisted paths on configured public hosts', () => {
    const config = buildApiAccessGateConfig({
      ACCESS_GATE_ENABLED: 'true',
      ACCESS_GATE_PUBLIC_API_HOSTS: 'api.temir.ai',
      ACCESS_GATE_PUBLIC_API_ALLOW_PATH_PREFIXES: '/health,/v1/slack/events',
    });

    expect(shouldBlockPublicApiRequest(config, 'api.temir.ai', '/v1/catalog')).toBe(true);
    expect(shouldBlockPublicApiRequest(config, 'api.temir.ai:443', '/v1/catalog')).toBe(true);
  });

  it('allows configured path prefixes and unknown hosts', () => {
    const config = buildApiAccessGateConfig({
      ACCESS_GATE_ENABLED: 'true',
      ACCESS_GATE_PUBLIC_API_HOSTS: 'api.temir.ai',
      ACCESS_GATE_PUBLIC_API_ALLOW_PATH_PREFIXES:
        '/health,/v1/payments/webhooks/stripe,/v1/slack/events',
    });

    expect(shouldBlockPublicApiRequest(config, 'api.temir.ai', '/health')).toBe(false);
    expect(shouldBlockPublicApiRequest(config, 'api.temir.ai', '/health?full=true')).toBe(false);
    expect(shouldBlockPublicApiRequest(config, 'api.temir.ai', '/v1/slack/events')).toBe(false);
    expect(
      shouldBlockPublicApiRequest(config, 'api.temir.ai', '/v1/payments/webhooks/stripe/connect'),
    ).toBe(false);
    expect(shouldBlockPublicApiRequest(config, 'dev-api.temir.ai', '/v1/catalog')).toBe(false);
  });

  it('does nothing when gate is disabled', () => {
    const config = buildApiAccessGateConfig({
      ACCESS_GATE_ENABLED: 'false',
      ACCESS_GATE_PUBLIC_API_HOSTS: 'api.temir.ai',
    });

    expect(shouldBlockPublicApiRequest(config, 'api.temir.ai', '/v1/catalog')).toBe(false);
  });
});
