import type { HelperManifest } from '@ac/types';

type ManifestInput = HelperManifest['inputs'][number];

export function buildInitialValuesFromManifest(
  inputs: ManifestInput[],
  overrides?: Record<string, unknown>,
): Record<string, unknown> {
  const defaults: Record<string, unknown> = {};
  inputs.forEach((input) => {
    switch (input.type) {
      case 'boolean':
        defaults[input.name] = input.default ?? false;
        break;
      case 'enum':
        defaults[input.name] = input.default ?? input.options[0]?.value ?? '';
        break;
      case 'number':
        defaults[input.name] = typeof input.default === 'number' ? input.default : '';
        break;
      case 'string':
        defaults[input.name] = input.default ?? '';
        break;
      case 'json':
        defaults[input.name] = '{}';
        break;
      case 'file':
        defaults[input.name] = null;
        break;
      default:
        defaults[input.name] = '';
        break;
    }
  });
  return overrides ? { ...defaults, ...overrides } : defaults;
}

export function serializeManifestInputs(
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
      case 'number': {
        if (value === '' || value === null || value === undefined) {
          serialized[key] = undefined;
          return;
        }
        if (typeof value === 'string') {
          const parsed = Number(value);
          serialized[key] = Number.isNaN(parsed) ? value : parsed;
          return;
        }
        serialized[key] = value;
        return;
      }
      case 'boolean': {
        serialized[key] = Boolean(value);
        return;
      }
      case 'json': {
        if (typeof value === 'string') {
          const trimmed = value.trim();
          if (!trimmed) {
            serialized[key] = undefined;
            return;
          }
          try {
            serialized[key] = JSON.parse(trimmed);
          } catch {
            serialized[key] = value;
          }
          return;
        }
        serialized[key] = value;
        return;
      }
      case 'file': {
        if (value && typeof value === 'object' && 'name' in value && 'size' in value) {
          const fileValue = value as { name: string; size: number; type?: string };
          serialized[key] = {
            name: fileValue.name,
            size: fileValue.size,
            type: fileValue.type,
          };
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
