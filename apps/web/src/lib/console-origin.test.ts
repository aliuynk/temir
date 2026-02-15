import { describe, expect, it } from 'vitest';

import { getConsoleEntryHref } from './console-origin';

describe('console-origin', () => {
  it('returns configured console host over HTTPS by default', () => {
    expect(getConsoleEntryHref({ ACCESS_GATE_CONSOLE_WEB_HOST: 'console.temir.ai' })).toBe(
      'https://console.temir.ai',
    );
  });

  it('keeps localhost on HTTP', () => {
    expect(getConsoleEntryHref({ ACCESS_GATE_CONSOLE_WEB_HOST: 'localhost:3000' })).toBe(
      'http://localhost:3000',
    );
  });

  it('falls back to internal /console path when unset', () => {
    expect(getConsoleEntryHref({})).toBe('/console');
  });
});
