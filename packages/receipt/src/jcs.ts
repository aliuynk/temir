/**
 * JSON Canonicalization Scheme (RFC 8785).
 *
 * Object keys are sorted by UTF-16 code units, there is no whitespace, strings use
 * JSON escaping and numbers use the ECMAScript number-to-string rules, which is what
 * JSON.stringify already does for finite numbers.
 */
export function canonicalize(value: unknown): string {
  if (value === null) return 'null';

  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) throw new TypeError('JCS: non-finite numbers are not allowed');
      return JSON.stringify(value);
    case 'string':
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) {
        return `[${value.map((item) => canonicalize(item === undefined ? null : item)).join(',')}]`;
      }
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record)
        .filter((key) => record[key] !== undefined)
        .sort(compareUtf16);
      return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`;
    }
    default:
      throw new TypeError(`JCS: unsupported type ${typeof value}`);
  }
}

function compareUtf16(a: string, b: string): number {
  // Default string comparison in JS is already by UTF-16 code units.
  return a < b ? -1 : a > b ? 1 : 0;
}
