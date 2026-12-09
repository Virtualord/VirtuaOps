import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createVirtuaOpsServer, type WorkspaceApi } from './server.js';
import type { McpConfig } from './config.js';

const MAX_BODY_BYTES = 4 * 1024 * 1024;

export interface HttpServerDependencies {
  config: McpConfig;
  api: WorkspaceApi;
  organizationName?: string | null;
  logger?: Pick<Console, 'info' | 'error' | 'warn'>;
}

function originOf(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function isLoopback(host: string): boolean {
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
}

function tokenMatches(header: string | undefined, expected: string): boolean {
  if (!header?.startsWith('Bearer ')) return false;
  const provided = header.slice('Bearer '.length).trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function writeJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > MAX_BODY_BYTES) {
      throw Object.assign(new Error('Request body too large'), { status: 413 });
    }
    chunks.push(buffer);
  }
  if (size === 0) return undefined;
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw Object.assign(new Error('Request body must be valid JSON'), { status: 400 });
  }
}

/**
 * Streamable HTTP transport in stateless mode. A fresh MCP server and transport
 * are created per request, which is the SDK-recommended stateless pattern and
 * keeps concurrent clients isolated. The underlying VirtuaOps session is
 * process-wide (one configured workspace member) and refreshes itself.
 */
export function createHttpServer({
  config,
  api,
  organizationName,
  logger = console,
}: HttpServerDependencies): Server {
  const publicOrigin = originOf(config.publicUrl);
  const expectedHost = new URL(config.publicUrl).host;

  const authorize = (req: IncomingMessage): boolean => {
    if (config.apiToken) {
      return tokenMatches(req.headers.authorization, config.apiToken);
    }
    // Config validation guarantees a token for non-loopback binds. On loopback
    // an unauthenticated server is local-only, which keeps `pnpm dev` pleasant.
    return isLoopback(config.host);
  };

  const originAllowed = (req: IncomingMessage): boolean => {
    const origin = req.headers.origin;
    if (!origin) return true; // native MCP clients do not send Origin
    const parsed = originOf(origin);
    if (!parsed) return false;
    if (parsed === publicOrigin) return true;
    const hostname = new URL(parsed).hostname;
    return isLoopback(hostname);
  };

  const hostAllowed = (req: IncomingMessage): boolean => {
    const host = req.headers.host;
    if (!host) return true;
    if (host === expectedHost) return true;
    const hostname = host.replace(/:\d+$/, '');
    return isLoopback(hostname);
  };

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (url.pathname === '/health') {
      writeJson(res, 200, {
        status: 'ok',
        service: 'virtuaops-mcp',
        transport: 'http',
        writes: config.allowWrites ? 'enabled' : 'read-only',
      });
      return;
    }

    if (url.pathname !== '/' && url.pathname !== '/mcp') {
      writeJson(res, 404, { error: 'Not found' });
      return;
    }

    if (!hostAllowed(req) || !originAllowed(req)) {
      writeJson(res, 403, { error: 'Host or origin is not allowed' });
      return;
    }

    if (!authorize(req)) {
      writeJson(
        res,
        401,
        { error: 'Unauthorized' },
        { 'www-authenticate': 'Bearer realm="virtuaops-mcp"' },
      );
      return;
    }

    if (req.method !== 'POST') {
      // Stateless mode has no standalone SSE stream to open and no session to
      // delete. Telling clients this explicitly is clearer than an empty 405.
      writeJson(
        res,
        405,
        { error: 'This stateless MCP endpoint accepts POST requests only' },
        { allow: 'POST' },
      );
      return;
    }

    let body: unknown;
    try {
      body = await readBody(req);
    } catch (error) {
      const status = (error as { status?: number }).status ?? 400;
      writeJson(res, status, { error: error instanceof Error ? error.message : 'Bad request' });
      return;
    }

    const server = createVirtuaOpsServer(api, {
      allowWrites: config.allowWrites,
      organizationName: organizationName ?? undefined,
    });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (error) {
      logger.error('MCP HTTP request failed', error);
      if (!res.headersSent) {
        writeJson(res, 500, { error: 'Internal MCP server error' });
      }
    } finally {
      await transport.close().catch(() => undefined);
      await server.close().catch(() => undefined);
    }
  });
}

export function listenHttpServer(server: Server, config: McpConfig): Promise<Server> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
