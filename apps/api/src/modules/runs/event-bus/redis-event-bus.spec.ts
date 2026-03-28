import { formatRedisEndpointForLogs } from './redis-event-bus';

describe('formatRedisEndpointForLogs', () => {
  it('redacts credentials from redis urls', () => {
    expect(
      formatRedisEndpointForLogs(
        'rediss://default:super-secret-password@unbiased-toucan-32745.upstash.io:6379',
      ),
    ).toBe('rediss://unbiased-toucan-32745.upstash.io:6379');
  });

  it('preserves database path without leaking auth', () => {
    expect(formatRedisEndpointForLogs('redis://user:password@localhost:6379/2')).toBe(
      'redis://localhost:6379/2',
    );
  });

  it('returns a redacted placeholder for malformed urls', () => {
    expect(formatRedisEndpointForLogs('not a valid redis url')).toBe('<redacted>');
  });
});
