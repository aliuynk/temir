import { z } from 'zod';
import type { HelperManifest } from './index';

type ManifestInput = HelperManifest['inputs'][number];

export function createSchemaFromManifestInputs(inputs: ManifestInput[]) {
    const shape: Record<string, z.ZodTypeAny> = {};

    inputs.forEach((input) => {
        let schema: z.ZodTypeAny;

        switch (input.type) {
            case 'string':
                schema = z.string();
                if (input.required !== false) {
                    schema = (schema as z.ZodString).min(1, 'This field is required');
                } else {
                    schema = (schema as z.ZodString).optional().or(z.literal(''));
                }
                if (input.min_length !== undefined) {
                    schema = (schema as z.ZodString).min(input.min_length, `Must be at least ${input.min_length} characters`);
                }
                if (input.max_length !== undefined) {
                    schema = (schema as z.ZodString).max(input.max_length, `Must be at most ${input.max_length} characters`);
                }
                if (input.pattern) {
                    schema = (schema as z.ZodString).regex(new RegExp(input.pattern.regex), input.pattern.message || 'Invalid format');
                }
                break;

            case 'number':
                // Handle number inputs which might come as strings from HTML inputs
                schema = z.preprocess((val) => {
                    if (val === '' || val === undefined || val === null) return undefined;
                    const num = Number(val);
                    return isNaN(num) ? val : num;
                }, z.number({ invalid_type_error: 'Must be a number' }));

                if (input.required !== false) {
                    // z.number() is required by default
                } else {
                    schema = schema.optional();
                }

                if (input.min !== undefined) {
                    schema = (schema as z.ZodNumber).min(input.min, `Must be at least ${input.min}`);
                }
                if (input.max !== undefined) {
                    schema = (schema as z.ZodNumber).max(input.max, `Must be at most ${input.max}`);
                }
                break;

            case 'boolean':
                schema = z.boolean();
                if (input.required === false) {
                    schema = schema.optional();
                }
                break;

            case 'enum':
                const values = input.options.map((o) => o.value) as [string, ...string[]];
                if (values.length > 0) {
                    schema = z.enum(values);
                    if (input.required !== false) {
                        // required by default
                    } else {
                        schema = schema.optional();
                    }
                } else {
                    schema = z.string(); // Fallback for empty enum
                }
                break;

            case 'json':
                schema = z.string().refine((val) => {
                    if (!val) return input.required === false;
                    try {
                        JSON.parse(val);
                        return true;
                    } catch {
                        return false;
                    }
                }, 'Must be valid JSON');

                if (input.required !== false) {
                    // Refine handles empty check for required
                } else {
                    schema = schema.optional().or(z.literal(''));
                }
                break;

            case 'file':
                // File validation is complex in Zod + Client, usually we validate the File object
                // Here we expect a File object or similar
                schema = z.any().refine((val) => {
                    if (!val) return input.required === false;
                    return true; // Basic existence check
                }, 'File is required');

                if (input.max_size_mb) {
                    schema = schema.refine((val) => {
                        if (!val || !val.size) return true;
                        return val.size / (1024 * 1024) <= (input.max_size_mb || 25);
                    }, `File size must be less than ${input.max_size_mb}MB`);
                }
                break;

            default:
                schema = z.any();
        }

        shape[input.name] = schema;
    });

    return z.object(shape);
}
