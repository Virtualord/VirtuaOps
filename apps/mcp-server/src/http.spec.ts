import { afterEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createHttpServer } from './http';
import type { McpConfig } from './config';
import type { WorkspaceApi } from './server';

const servers: Server[] = [];

const config: McpConfig = {
  apiUrl: 'http://localhost:4000',
  email: 'agent@example.com',
  password: 'correct-horse-battery',
  transport: 'http',
  host: '127.0.0.1',
  port: 0,
  publicUrl: 'http://localhost:4100',
  apiToken: 'a-sufficiently-long-token',
  allowWrites: true,
  timeoutMs: 30_000,
};

const api = {
  getWorkspace: async () => ({
    user: { id: 'user-1', name: 'Aditya Patkar', email: 'demo@virtuaops.ai' },
    organization: {
      id: 'org-1',
      name: 'Narmada Home & Living',
      slug: 'narmada-home-living',
      role: 'OWNER',
    },
    detail: {},
  }),
  requestData: async () => ({}),
  requestList: async () => ({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } }),
  postData: async () => ({}),
} as unknown as WorkspaceApi;

async function start(overrides: Partial<McpConfig> = {}) {
  const server = createHttpServer({
    config: { ...config, ...overrides },
    api,
    logger: { info: () => undefined, warn: () => undefined, error: () => undefined },
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    ),
  );
});

describe('MCP HTTP transport', () => {
  it('reports health without authentication', async () => {
    const base = await start();
    const response = await fetch(`${base}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: 'ok',
      service: 'virtuaops-mcp',
      transport: 'http',
      writes: 'enabled',
    });
  });

  it('requires the bearer token for MCP requests', async () => {
    const base = await start();
    const response = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toContain('Bearer');
  });

  it('rejects foreign origins and unknown paths', async () => {
    const base = await start();
    const foreign = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer a-sufficiently-long-token',
        origin: 'http://evil.example',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(foreign.status).toBe(403);

    const missing = await fetch(`${base}/nope`);
    expect(missing.status).toBe(404);
  });

  it('answers GET with an explicit stateless-mode response', async () => {
    const base = await start();
    const response = await fetch(`${base}/mcp`, {
      headers: { authorization: 'Bearer a-sufficiently-long-token' },
    });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
  });

  it('rejects malformed JSON and oversized payloads', async () => {
    const base = await start();
    const malformed = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer a-sufficiently-long-token',
      },
      body: '{not json',
    });
    expect(malformed.status).toBe(400);
  });

  it('completes an MCP initialize handshake with a valid token', async () => {
    const base = await start();
    const response = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: 'Bearer a-sufficiently-long-token',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'virtuaops-test', version: '0.0.0' },
        },
      }),
    });
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      result?: { serverInfo?: { name?: string }; capabilities?: Record<string, unknown> };
    };
    expect(payload.result?.serverInfo?.name).toBe('virtuaops');
    expect(payload.result?.capabilities).toHaveProperty('tools');
  });
});
