import { z } from 'zod';
import type { ToolDefinition } from './types';

/**
 * Converts a Zod argument schema into the JSON-Schema `parameters` object
 * sent to OpenAI-compatible tool-calling APIs. The `$schema` keyword emitted
 * by `z.toJSONSchema` is stripped because hosted providers reject it.
 */
export function toolDefinitionFromZod(
  name: string,
  description: string,
  schema: z.ZodTypeAny,
): ToolDefinition {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
  delete jsonSchema.$schema;
  return { name, description, parameters: jsonSchema };
}

/** Stable stringify used for idempotency keys and test fixtures. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`;
}
