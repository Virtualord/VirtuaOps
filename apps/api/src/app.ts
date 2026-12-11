import { randomUUID } from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { env, isProduction, isTest } from './config';
import { logger } from './logger';
import { corsMiddleware, globalRateLimit, securityHeaders } from './middleware/security';
import { csrfProtection } from './middleware/csrf';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { observabilityMiddleware } from './middleware/observability';
import { healthRouter } from './modules/meta/health.routes';
import { apiRouter } from './routes';
import { openApiDocument } from './openapi';
import { serializeDecimals } from './http/serialize';

export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', isProduction ? 1 : false);

  // Keep every JSON response on the decimal-string money contract, including
  // routes that write res.json directly for custom metadata envelopes.
  app.use((_req, res, next) => {
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) =>
      originalJson(serializeDecimals(body))) as express.Response['json'];
    next();
  });

  app.use(
    pinoHttp({
      logger,
      autoLogging: !isTest,
      genReqId(req, res) {
        const header = req.headers['x-request-id'];
        const requestId =
          typeof header === 'string' && header.length > 0 && header.length <= 100
            ? header
            : randomUUID();
        res.setHeader('x-request-id', requestId);
        return requestId;
      },
      customLogLevel(_req, res, error) {
        if (error || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      serializers: {
        req(req) {
          return {
            id: req.id,
            method: req.method,
            url: req.url,
          };
        },
        res(res) {
          return { statusCode: res.statusCode };
        },
      },
    }),
  );

  app.use(observabilityMiddleware(env.OTEL_SERVICE_NAME));
  app.use(securityHeaders);
  app.use(corsMiddleware);

  // Health and API description are intentionally unauthenticated and have no
  // side effects, so they sit outside CSRF and tenant middleware.
  app.use('/health', healthRouter);

  app.get('/openapi.json', (_req, res) => {
    res.json(openApiDocument);
  });

  app.get('/docs', (_req, res) => {
    const paths = Object.entries(openApiDocument.paths).flatMap(([path, methods]) =>
      Object.entries(methods as Record<string, { tags?: string[]; summary?: string }>)
        .filter(([, operation]) => operation && typeof operation === 'object')
        .map(
          ([method, operation]) => `
            <tr>
              <td><code>${method.toUpperCase()}</code></td>
              <td><code>${path}</code></td>
              <td>${operation.summary ?? ''}</td>
              <td>${operation.tags?.[0] ?? ''}</td>
            </tr>`,
        ),
    );

    res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>VirtuaOps API</title>
  <style>
    :root { color-scheme: light; }
    body { font: 15px/1.6 ui-sans-serif, system-ui, sans-serif; margin: 0; padding: 48px 24px; background: #f4f2ec; color: #1a1f1c; }
    main { max-width: 980px; margin: 0 auto; background: #fff; border: 1px solid #dedbd2; border-radius: 16px; padding: 32px; }
    h1 { margin: 0 0 4px; font-size: 28px; letter-spacing: -0.02em; }
    p { margin: 0 0 24px; color: #5a615c; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid #ece9e1; vertical-align: top; }
    th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #777d78; }
    code { font: 12px ui-monospace, monospace; background: #f4f2ec; padding: 2px 5px; border-radius: 4px; }
    a { color: #2f6f4f; }
  </style>
</head>
<body>
  <main>
    <h1>VirtuaOps API</h1>
    <p>Version ${openApiDocument.info.version} · <a href="/openapi.json">OpenAPI 3.1 document</a> · <a href="/health/ready">Readiness</a></p>
    <table>
      <thead><tr><th>Method</th><th>Path</th><th>Summary</th><th>Tag</th></tr></thead>
      <tbody>${paths.join('')}</tbody>
    </table>
  </main>
</body>
</html>`);
  });

  app.use(globalRateLimit);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api/v1', csrfProtection, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
