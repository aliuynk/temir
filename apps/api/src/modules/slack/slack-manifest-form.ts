import { createSchemaFromManifestInputs } from '@temir/schemas';
import type { HelperManifest } from '@temir/schemas';

import type {
  SlackBlock,
  SlackInputValue,
  SlackSelectOption,
  SlackTextObject,
} from './slack.types';

type ManifestInput = HelperManifest['inputs'][number];

const INPUT_BLOCK_PREFIX = 'input_';

export function slackBlockIdForInput(inputName: string): string {
  return `${INPUT_BLOCK_PREFIX}${inputName}`;
}

export function slackActionIdForInput(inputName: string): string {
  return inputName;
}

export function renderSlackBlocksForManifestInputs(inputs: ManifestInput[]): {
  blocks: SlackBlock[];
  unsupportedInputs: ManifestInput[];
} {
  const blocks: SlackBlock[] = [];
  const unsupportedInputs: ManifestInput[] = [];

  for (const input of inputs) {
    const blockId = slackBlockIdForInput(input.name);
    const actionId = slackActionIdForInput(input.name);
    const labelText = (input.label ?? input.name).slice(0, 75);
    const hintText = input.ui?.helper_text ?? input.description;

    const label: SlackTextObject = {
      type: 'plain_text',
      text: labelText,
      emoji: true,
    };

    const optional = input.required === false;
    const hint =
      typeof hintText === 'string' && hintText.trim()
        ? ({
            type: 'plain_text',
            text: hintText.slice(0, 2000),
            emoji: true,
          } satisfies SlackTextObject)
        : undefined;

    switch (input.type) {
      case 'string': {
        blocks.push({
          type: 'input',
          block_id: blockId,
          label,
          optional,
          hint,
          element: {
            type: 'plain_text_input',
            action_id: actionId,
            multiline: input.multiline ?? false,
            initial_value: input.default,
            placeholder: input.ui?.placeholder
              ? { type: 'plain_text', text: input.ui.placeholder }
              : undefined,
          },
        });
        break;
      }
      case 'number': {
        blocks.push({
          type: 'input',
          block_id: blockId,
          label,
          optional,
          hint,
          element: {
            type: 'plain_text_input',
            action_id: actionId,
            initial_value: typeof input.default === 'number' ? String(input.default) : undefined,
            placeholder: input.ui?.placeholder
              ? { type: 'plain_text', text: input.ui.placeholder }
              : undefined,
          },
        });
        break;
      }
      case 'boolean': {
        const yesOption: SlackSelectOption = {
          text: { type: 'plain_text', text: 'Yes' },
          value: 'true',
        };
        const noOption: SlackSelectOption = {
          text: { type: 'plain_text', text: 'No' },
          value: 'false',
        };

        blocks.push({
          type: 'input',
          block_id: blockId,
          label,
          optional,
          hint,
          element: {
            type: 'static_select',
            action_id: actionId,
            placeholder: {
              type: 'plain_text',
              text: input.ui?.placeholder ?? 'Select…',
            },
            options: [yesOption, noOption],
            initial_option:
              typeof input.default === 'boolean'
                ? input.default
                  ? yesOption
                  : noOption
                : undefined,
          },
        });
        break;
      }
      case 'enum': {
        const options: SlackSelectOption[] = input.options.map((opt) => ({
          text: { type: 'plain_text', text: (opt.label ?? opt.value).slice(0, 75) },
          value: opt.value,
        }));
        const initialOption = input.default
          ? options.find((opt) => opt.value === input.default)
          : undefined;
        const isLargeEnum = options.length > 100;

        blocks.push({
          type: 'input',
          block_id: blockId,
          label,
          optional,
          hint,
          element: {
            type: isLargeEnum ? 'external_select' : 'static_select',
            action_id: actionId,
            placeholder: {
              type: 'plain_text',
              text: input.ui?.placeholder ?? 'Select…',
            },
            options: isLargeEnum ? undefined : options,
            min_query_length: isLargeEnum ? 0 : undefined,
            initial_option: initialOption,
          },
        });
        break;
      }
      case 'json': {
        blocks.push({
          type: 'input',
          block_id: blockId,
          label,
          optional,
          hint,
          element: {
            type: 'plain_text_input',
            action_id: actionId,
            multiline: true,
            initial_value: '{}',
            placeholder: input.ui?.placeholder
              ? { type: 'plain_text', text: input.ui.placeholder }
              : { type: 'plain_text', text: '{"key":"value"}' },
          },
        });
        break;
      }
      case 'file': {
        unsupportedInputs.push(input);
        break;
      }
      default: {
        unsupportedInputs.push(input);
      }
    }
  }

  return { blocks, unsupportedInputs };
}

export function validateAndSerializeSlackViewInputs(args: {
  manifestInputs: ManifestInput[];
  stateValues: Record<string, Record<string, SlackInputValue>>;
}):
  | { ok: true; inputs: Record<string, unknown> }
  | { ok: false; errorsByBlockId: Record<string, string> } {
  const raw = parseSlackViewStateToRawInputs(args.stateValues, args.manifestInputs);

  const schema = createSchemaFromManifestInputs(args.manifestInputs);
  const parsed = schema.safeParse(raw);

  if (!parsed.success) {
    const errorsByBlockId: Record<string, string> = {};

    for (const issue of parsed.error.issues) {
      const fieldName = String(issue.path[0] ?? '');
      if (!fieldName) continue;
      const blockId = slackBlockIdForInput(fieldName);
      if (errorsByBlockId[blockId]) continue;
      errorsByBlockId[blockId] = issue.message;
    }

    if (Object.keys(errorsByBlockId).length === 0) {
      errorsByBlockId[slackBlockIdForInput(args.manifestInputs[0]?.name ?? 'unknown')] =
        'Invalid inputs';
    }

    return { ok: false, errorsByBlockId };
  }

  return { ok: true, inputs: serializeManifestInputs(parsed.data, args.manifestInputs) };
}

function parseSlackViewStateToRawInputs(
  stateValues: Record<string, Record<string, SlackInputValue>>,
  inputs: ManifestInput[],
): Record<string, unknown> {
  const raw: Record<string, unknown> = {};

  for (const input of inputs) {
    const blockId = slackBlockIdForInput(input.name);
    const actionId = slackActionIdForInput(input.name);
    const value = stateValues?.[blockId]?.[actionId];

    switch (input.type) {
      case 'string':
      case 'json':
      case 'number':
        raw[input.name] = value?.value ?? '';
        break;

      case 'enum':
        raw[input.name] = value?.selected_option?.value;
        break;

      case 'boolean':
        raw[input.name] =
          value?.selected_option?.value === 'true'
            ? true
            : value?.selected_option?.value === 'false'
              ? false
              : undefined;
        break;

      case 'file':
        raw[input.name] = undefined;
        break;
    }
  }

  return raw;
}

function serializeManifestInputs(
  values: Record<string, unknown>,
  inputs: ManifestInput[],
): Record<string, unknown> {
  const serialized: Record<string, unknown> = {};
  const inputMap = new Map(inputs.map((input) => [input.name, input]));

  Object.entries(values).forEach(([key, value]) => {
    const manifestInput = inputMap.get(key);
    if (!manifestInput) {
      serialized[key] = value;
      return;
    }

    switch (manifestInput.type) {
      case 'json': {
        if (typeof value === 'string') {
          const trimmed = value.trim();
          if (!trimmed) {
            if (manifestInput.required === false) {
              serialized[key] = undefined;
              return;
            }
            serialized[key] = {};
            return;
          }
          serialized[key] = JSON.parse(trimmed);
          return;
        }
        serialized[key] = value;
        return;
      }
      case 'string': {
        if (typeof value === 'string' && manifestInput.required === false && !value.trim()) {
          serialized[key] = undefined;
          return;
        }
        serialized[key] = value;
        return;
      }
      default: {
        serialized[key] = value;
        return;
      }
    }
  });

  return serialized;
}
