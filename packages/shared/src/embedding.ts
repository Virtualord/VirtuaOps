import { createHash } from 'node:crypto';

/**
 * Deterministic, dependency-free feature-hashing embedding for local development,
 * demos and CI. It captures lexical overlap only and must never be presented as
 * a semantic-quality embedding or used to claim retrieval quality metrics.
 */
export function localHashEmbedding(text: string, dimensions = 1536): number[] {
  if (!Number.isInteger(dimensions) || dimensions < 8) {
    throw new Error('Embedding dimensions must be an integer of at least 8');
  }

  const vector = new Float64Array(dimensions);
  const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
  const tokens = normalized.match(/[a-z0-9][a-z0-9'-]*/g) ?? [];

  const add = (token: string, weight: number) => {
    const digest = createHash('sha256').update(token).digest();
    const index = digest.readUInt32BE(0) % dimensions;
    const sign = (digest[4] ?? 0) % 2 === 0 ? 1 : -1;
    vector[index] = (vector[index] ?? 0) + weight * sign;
  };

  tokens.forEach((token, index) => {
    add(token, 1);
    if (index > 0) add(`${tokens[index - 1]} ${token}`, 0.45);
  });

  let magnitude = 0;
  for (const value of vector) magnitude += value * value;
  magnitude = Math.sqrt(magnitude) || 1;

  return Array.from(vector, (value) => Number((value / magnitude).toFixed(6)));
}

export function toPgVector(values: number[]): string {
  return `[${values.join(',')}]`;
}
