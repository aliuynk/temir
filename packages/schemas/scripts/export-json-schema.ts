/**
 * Export Zod schemas as JSON Schema for cross-language codegen.
 *
 * Usage: pnpm --filter @ac/schemas export:json-schema
 *
 * This generates JSON Schema files that can be consumed by:
 * - Go: go-jsonschema or quicktype
 * - Python: datamodel-codegen
 * - Other languages via quicktype
 */

import { zodToJsonSchema } from 'zod-to-json-schema';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  RunTokenSchema,
  ReceiptSchema,
  HelperManifestSchema,
  LedgerEntrySchema,
  InstallPricingSchema,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outputDir = join(__dirname, '../dist/json-schema');

// Ensure output directory exists
mkdirSync(outputDir, { recursive: true });

// Schema exports with their names
const schemas = [
  { schema: RunTokenSchema, name: 'RunTokenClaims' },
  { schema: ReceiptSchema, name: 'ReceiptV1' },
  { schema: HelperManifestSchema, name: 'HelperManifest' },
  { schema: LedgerEntrySchema, name: 'LedgerEntry' },
  { schema: InstallPricingSchema, name: 'InstallPricing' },
];

console.log('Exporting JSON Schemas to:', outputDir);

for (const { schema, name } of schemas) {
  const jsonSchema = zodToJsonSchema(schema, {
    name,
    // Use definitions for complex types
    definitionPath: '$defs',
    // Include descriptions from Zod
    errorMessages: true,
  });

  const outputPath = join(outputDir, `${name}.schema.json`);
  writeFileSync(outputPath, JSON.stringify(jsonSchema, null, 2));
  console.log(`  ✓ ${name} → ${outputPath}`);
}

// Also export a combined schema file for convenience
const combinedSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  $id: 'https://agentcommons.io/schemas/combined.json',
  title: 'Agent Commons Schemas',
  $defs: {} as Record<string, unknown>,
};

for (const { schema, name } of schemas) {
  const jsonSchema = zodToJsonSchema(schema, { name });
  // Remove wrapper and add to $defs
  if ('definitions' in jsonSchema && typeof jsonSchema.definitions === 'object') {
    Object.assign(combinedSchema.$defs, jsonSchema.definitions);
  }
  combinedSchema.$defs[name] = jsonSchema;
}

const combinedPath = join(outputDir, 'combined.schema.json');
writeFileSync(combinedPath, JSON.stringify(combinedSchema, null, 2));
console.log(`  ✓ Combined → ${combinedPath}`);

console.log('\nJSON Schema export complete.');






