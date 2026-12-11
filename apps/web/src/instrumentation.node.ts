import { initObservability } from '@virtuaops/observability';

/**
 * Server-side OpenTelemetry registration for the Next.js process. Next's own
 * instrumentation wraps requests/rendering in spans automatically once a
 * tracer provider is registered. Environment is read directly (not via the
 * shared config schema) because the web container intentionally does not
 * receive API/database secrets.
 */
initObservability({
  enabled: process.env.OTEL_ENABLED === 'true',
  serviceName: process.env.OTEL_WEB_SERVICE_NAME ?? 'virtuaops-web',
  serviceVersion: process.env.OTEL_SERVICE_VERSION ?? '0.1.0',
  exporterEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4318',
  metricsExportIntervalMs: Number(process.env.OTEL_METRICS_EXPORT_INTERVAL_MS ?? 60_000),
});
