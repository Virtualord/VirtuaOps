import { describe, expect, it } from 'vitest';
import { parseEnv } from './index';

const base = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  AUTH_SECRET: 'a'.repeat(48),
  NODE_ENV: 'test',
};

describe('environment validation', () => {
  it('applies safe development defaults', () => {
    const env = parseEnv(base);
    expect(env.API_PORT).toBe(4000);
    expect(env.AI_PROVIDER).toBe('mock');
    expect(env.AI_MAX_TOKENS).toBe(4096);
    expect(env.COOKIE_SECURE).toBe(false);
  });

  it('rejects a short auth secret', () => {
    expect(() => parseEnv({ ...base, AUTH_SECRET: 'short' })).toThrow(/AUTH_SECRET/);
  });

  it('requires a key when the NVIDIA provider is enabled', () => {
    expect(() => parseEnv({ ...base, AI_PROVIDER: 'nvidia' })).toThrow(/NVIDIA_API_KEY/);
  });

  it('parses explicit booleans correctly', () => {
    const env = parseEnv({
      ...base,
      AI_ENABLE_STREAMING: 'false',
      COOKIE_SECURE: 'true',
    });
    expect(env.AI_ENABLE_STREAMING).toBe(false);
    expect(env.COOKIE_SECURE).toBe(true);
  });

  it('rejects insecure production cookies', () => {
    expect(() =>
      parseEnv({
        ...base,
        NODE_ENV: 'production',
        AUTH_SECRET: 'secure-production-secret-value-with-32-plus-chars',
      }),
    ).toThrow(/COOKIE_SECURE/);
  });
});
