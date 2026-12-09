import { describe, expect, it } from 'vitest';
import { readMcpConfig } from './config';

const baseEnv = {
  MCP_EMAIL: 'agent@example.com',
  MCP_PASSWORD: 'correct-horse-battery',
} satisfies NodeJS.ProcessEnv;

describe('readMcpConfig', () => {
  it('allows an empty bearer token on a loopback HTTP bind', () => {
    const config = readMcpConfig({
      ...baseEnv,
      MCP_TRANSPORT: 'http',
      MCP_HOST: '127.0.0.1',
      MCP_API_TOKEN: '',
    });
    expect(config).toMatchObject({
      transport: 'http',
      host: '127.0.0.1',
      apiToken: undefined,
      allowWrites: true,
      timeoutMs: 30_000,
    });
  });

  it('requires a bearer token when the HTTP transport is exposed', () => {
    expect(() =>
      readMcpConfig({
        ...baseEnv,
        MCP_TRANSPORT: 'http',
        MCP_HOST: '0.0.0.0',
      }),
    ).toThrow(/MCP_API_TOKEN is required/);
  });

  it('rejects a short bearer token', () => {
    expect(() =>
      readMcpConfig({
        ...baseEnv,
        MCP_TRANSPORT: 'http',
        MCP_HOST: '0.0.0.0',
        MCP_API_TOKEN: 'short',
      }),
    ).toThrow(/at least 16 characters/);
  });

  it('accepts a token-protected non-loopback server and a disallowed write flag', () => {
    const config = readMcpConfig({
      ...baseEnv,
      MCP_TRANSPORT: 'http',
      MCP_HOST: '0.0.0.0',
      MCP_API_TOKEN: 'a-sufficiently-long-token',
      MCP_ALLOW_WRITES: 'false',
      MCP_ORGANIZATION_ID: 'org-1',
    });
    expect(config).toMatchObject({
      apiToken: 'a-sufficiently-long-token',
      allowWrites: false,
      organizationId: 'org-1',
    });
  });

  it('rejects malformed credentials with actionable messages', () => {
    expect(() => readMcpConfig({ MCP_PASSWORD: 'long-enough-password' })).toThrow(/MCP_EMAIL/);
    expect(() => readMcpConfig({ MCP_EMAIL: 'agent@example.com' })).toThrow(/MCP_PASSWORD/);
  });
});
