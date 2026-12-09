#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { VirtuaOpsApiClient } from './api-client.js';
import { loadConfiguration } from './config.js';
import { createHttpServer, listenHttpServer } from './http.js';
import { createVirtuaOpsServer } from './server.js';

/**
 * MCP process entrypoint.
 *
 * stdio is the default for local agent clients. HTTP serves a shared deployment
 * behind a bearer token and binds to loopback unless explicitly configured
 * otherwise. The process acts as one real VirtuaOps member and never bypasses
 * the public API's authentication, permissions or tenant scoping.
 */
async function main(): Promise<void> {
  const config = loadConfiguration();
  const api = new VirtuaOpsApiClient({
    apiUrl: config.apiUrl,
    email: config.email,
    password: config.password,
    organizationId: config.organizationId,
    timeoutMs: config.timeoutMs,
  });

  // Warm the session so configuration mistakes surface in the logs early. A
  // temporary API outage must not prevent the MCP process from starting; the
  // client retries on demand.
  await api.ensureSession().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[virtuaops-mcp] initial sign-in failed, will retry on demand: ${message}`);
  });

  if (config.transport === 'stdio') {
    const server = createVirtuaOpsServer(api, {
      allowWrites: config.allowWrites,
      organizationName: api.organizationName ?? undefined,
    });
    await server.connect(new StdioServerTransport());
    console.error(
      `[virtuaops-mcp] ready over stdio (writes: ${config.allowWrites ? 'enabled' : 'read-only'})`,
    );
    return;
  }

  const httpServer = createHttpServer({
    config,
    api,
    organizationName: api.organizationName,
  });
  await listenHttpServer(httpServer, config);
  console.error(
    `[virtuaops-mcp] listening on http://${config.host}:${config.port}/mcp (writes: ${
      config.allowWrites ? 'enabled' : 'read-only'
    })`,
  );

  let closing = false;
  const shutdown = (signal: string): void => {
    if (closing) return;
    closing = true;
    console.error(`[virtuaops-mcp] received ${signal}, shutting down`);
    httpServer.close((error) => {
      if (error) console.error('[virtuaops-mcp] shutdown error', error);
      process.exit(error ? 1 : 0);
    });
    // Do not let a lingering keep-alive connection hold the process open.
    setTimeout(() => process.exit(0), 5_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  console.error('[virtuaops-mcp] fatal startup error', error);
  process.exit(1);
});
