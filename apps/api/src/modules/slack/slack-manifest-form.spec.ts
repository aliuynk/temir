import type { HelperManifest } from '@temir/schemas';

import {
  renderSlackBlocksForManifestInputs,
  validateAndSerializeSlackViewInputs,
} from './slack-manifest-form';

type ManifestInput = HelperManifest['inputs'][number];

describe('slack-manifest-form', () => {
  describe('renderSlackBlocksForManifestInputs', () => {
    it('renders one Slack input block per supported input', () => {
      const inputs: ManifestInput[] = [
        { name: 'prompt', type: 'string', required: true, multiline: false },
        { name: 'count', type: 'number', required: false },
        { name: 'flag', type: 'boolean', required: false, default: true },
        {
          name: 'mode',
          type: 'enum',
          required: true,
          options: [
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
          ],
        },
        { name: 'payload', type: 'json', required: false },
      ];

      const { blocks, unsupportedInputs } = renderSlackBlocksForManifestInputs(inputs);

      expect(unsupportedInputs).toEqual([]);
      expect(blocks).toHaveLength(inputs.length);
      expect(blocks[0]).toMatchObject({
        type: 'input',
        block_id: 'input_prompt',
        element: { type: 'plain_text_input', action_id: 'prompt' },
      });
      expect(blocks[3]).toMatchObject({
        type: 'input',
        block_id: 'input_mode',
        element: { type: 'static_select', action_id: 'mode' },
      });
    });

    it('marks file inputs as unsupported', () => {
      const inputs: ManifestInput[] = [
        {
          name: 'file',
          type: 'file',
          required: true,
          accept: ['application/pdf'],
          max_size_mb: 25,
        },
      ];

      const { blocks, unsupportedInputs } = renderSlackBlocksForManifestInputs(inputs);

      expect(blocks).toHaveLength(0);
      expect(unsupportedInputs).toHaveLength(1);
      expect(unsupportedInputs[0]?.type).toBe('file');
    });

    it('uses external_select for large enums', () => {
      const options = Array.from({ length: 150 }).map((_, i) => ({ value: `opt_${i}` }));
      const inputs: ManifestInput[] = [{ name: 'choice', type: 'enum', required: true, options }];

      const { blocks, unsupportedInputs } = renderSlackBlocksForManifestInputs(inputs);

      expect(unsupportedInputs).toEqual([]);
      expect(blocks).toHaveLength(1);
      expect(blocks[0]).toMatchObject({
        type: 'input',
        block_id: 'input_choice',
        element: { type: 'external_select', action_id: 'choice', min_query_length: 0 },
      });
    });
  });

  describe('validateAndSerializeSlackViewInputs', () => {
    it('parses and validates inputs, producing a single inputs object', () => {
      const manifestInputs: ManifestInput[] = [
        { name: 'prompt', type: 'string', required: true, multiline: false },
        { name: 'n', type: 'number', required: true },
        { name: 'enabled', type: 'boolean', required: true },
        { name: 'payload', type: 'json', required: true },
      ];

      const result = validateAndSerializeSlackViewInputs({
        manifestInputs,
        stateValues: {
          input_prompt: { prompt: { type: 'plain_text_input', value: 'hi' } },
          input_n: { n: { type: 'plain_text_input', value: '42' } },
          input_enabled: { enabled: { type: 'static_select', selected_option: { value: 'true' } } },
          input_payload: { payload: { type: 'plain_text_input', value: '{"a":1}' } },
        },
      });

      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(result.inputs).toEqual({ prompt: 'hi', n: 42, enabled: true, payload: { a: 1 } });
    });

    it('returns Slack block errors when validation fails', () => {
      const manifestInputs: ManifestInput[] = [
        { name: 'prompt', type: 'string', required: true, multiline: false },
      ];

      const result = validateAndSerializeSlackViewInputs({
        manifestInputs,
        stateValues: {
          input_prompt: { prompt: { type: 'plain_text_input', value: '' } },
        },
      });

      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('expected errors');
      expect(result.errorsByBlockId).toEqual({ input_prompt: 'This field is required' });
    });

    it('omits optional empty strings from the final inputs object', () => {
      const manifestInputs: ManifestInput[] = [
        { name: 'note', type: 'string', required: false, multiline: false },
      ];

      const result = validateAndSerializeSlackViewInputs({
        manifestInputs,
        stateValues: {
          input_note: { note: { type: 'plain_text_input', value: '' } },
        },
      });

      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(result.inputs).toEqual({ note: undefined });
    });
  });
});
