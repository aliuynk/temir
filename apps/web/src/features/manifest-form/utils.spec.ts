import type { HelperManifest } from '@ac/types';
import { describe, expect, it } from 'vitest';
import { buildInitialValuesFromManifest, serializeManifestInputs } from './utils';

const sampleInputs: HelperManifest['inputs'] = [
  { name: 'title', type: 'string', required: true, multiline: false },
  {
    name: 'verbosity',
    type: 'enum',
    options: [
      { value: 'low' },
      { value: 'high' },
    ],
    default: 'high',
    required: true,
  },
  { name: 'limit', type: 'number', min: 1, max: 10, default: 3, required: true },
  { name: 'notify', type: 'boolean', default: true, required: true },
  { name: 'payload', type: 'json', required: true },
  { name: 'upload', type: 'file', accept: ['application/pdf'], required: true, max_size_mb: 10 },
];

describe('buildInitialValuesFromManifest', () => {
  it('returns sensible defaults per input type', () => {
    const values = buildInitialValuesFromManifest(sampleInputs);
    expect(values.title).toBe('');
    expect(values.verbosity).toBe('high');
    expect(values.limit).toBe(3);
    expect(values.notify).toBe(true);
    expect(values.payload).toBe('{}');
    expect(values.upload).toBeNull();
  });
});

describe('serializeManifestInputs', () => {
  it('parses number and json values while preserving other fields', () => {
    const rawValues = {
      title: 'Test run',
      verbosity: 'low',
      limit: '5',
      notify: false,
      payload: '{"ok":true}',
      upload: { name: 'invoice.pdf', size: 1234, type: 'application/pdf' },
    };

    const serialized = serializeManifestInputs(rawValues, sampleInputs);
    expect(serialized.title).toBe('Test run');
    expect(serialized.verbosity).toBe('low');
    expect(serialized.limit).toBe(5);
    expect(serialized.notify).toBe(false);
    expect(serialized.payload).toEqual({ ok: true });
    expect(serialized.upload).toEqual({ name: 'invoice.pdf', size: 1234, type: 'application/pdf' });
  });

  it('keeps unparsable json strings as-is', () => {
    const serialized = serializeManifestInputs({ payload: '{bad json' }, sampleInputs);
    expect(serialized.payload).toBe('{bad json');
  });
});
