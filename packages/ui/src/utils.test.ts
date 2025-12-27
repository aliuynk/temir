import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('utils', () => {
  describe('cn', () => {
    it('merges class names correctly', () => {
      expect(cn('foo', 'bar')).toBe('foo bar');
    });

    it('handles conditional classes', () => {
      const includeBar = true;
      const includeBaz = false;
      expect(cn('foo', includeBar && 'bar', includeBaz && 'baz')).toBe('foo bar');
    });

    it('merges tailwind classes using tailwind-merge', () => {
      expect(cn('p-4', 'p-2')).toBe('p-2');
    });
  });
});
