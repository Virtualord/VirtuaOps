const SECRET_KEY = /secret|token|password|api[_-]?key|authorization|credential/i;

/** Removes credential-shaped keys from integration metadata before returning it. */
export function sanitizeIntegrationConfig(value: unknown, depth = 0): unknown {
  if (depth > 4) return null;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeIntegrationConfig(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SECRET_KEY.test(key))
        .map(([key, nested]) => [key, sanitizeIntegrationConfig(nested, depth + 1)]),
    );
  }
  return value;
}
