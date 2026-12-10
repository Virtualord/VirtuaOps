import type { NextFunction, Request, Response } from 'express';
import { context, SpanStatusCode, trace } from '@opentelemetry/api';
import { contextFromTraceparent, recordHttpRequest } from '@virtuaops/observability';
import { env } from '../config';

/**
 * Creates one server span per request, continuing any inbound W3C
 * traceparent, and records duration/count metrics on response finish.
 * Route attributes use the matched route template (never raw URLs) so
 * cardinality stays bounded and query secrets cannot leak into telemetry.
 */
export function observabilityMiddleware(serviceName: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const startedAt = performance.now();
    const routePath = () => {
      const route = (req as Request & { route?: { path?: unknown } }).route;
      const base = (req as Request & { baseUrl?: string }).baseUrl ?? '';
      return typeof route?.path === 'string' ? `${base}${route.path}` : req.path;
    };
    const parent = contextFromTraceparent(
      typeof req.headers.traceparent === 'string' ? req.headers.traceparent : undefined,
    );
    const tracer = trace.getTracer(serviceName);
    const span = tracer.startSpan(
      'http.server.request',
      {
        attributes: {
          'http.method': req.method,
          'http.route': routePath(),
          'service.name': serviceName,
        },
      },
      parent,
    );

    res.on('finish', () => {
      const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
      const route = routePath();
      span.setAttribute('http.route', route);
      span.setAttribute('http.status_code', res.statusCode);
      if (res.statusCode >= 500) {
        span.setStatus({ code: SpanStatusCode.ERROR, message: `HTTP ${res.statusCode}` });
      }
      span.end();
      recordHttpRequest({
        service: serviceName,
        method: req.method,
        route,
        status: res.statusCode,
        durationMs,
      });
    });

    context.with(trace.setSpan(parent, span), () => {
      (req as Request & { observabilitySpan?: unknown }).observabilitySpan = span;
      next();
    });
  };
}

export function observabilityConfig() {
  return {
    enabled: env.OTEL_ENABLED,
    serviceName: env.OTEL_SERVICE_NAME,
    serviceVersion: env.OTEL_SERVICE_VERSION,
    exporterEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
    metricsExportIntervalMs: env.OTEL_METRICS_EXPORT_INTERVAL_MS,
  };
}
