import {
  context,
  metrics,
  propagation,
  ROOT_CONTEXT,
  SpanStatusCode,
  trace,
  type Context,
  type Counter,
  type Histogram,
  type Meter,
} from '@opentelemetry/api';
import type { SpanProcessor } from '@opentelemetry/sdk-trace-node';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import {
  MeterProvider,
  PeriodicExportingMetricReader,
  type MetricReader,
} from '@opentelemetry/sdk-metrics';
import { BatchSpanProcessor, NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';

export interface ObservabilityConfig {
  enabled: boolean;
  serviceName: string;
  serviceVersion?: string;
  /** Base OTLP HTTP endpoint, e.g. http://localhost:4318. */
  exporterEndpoint?: string;
  metricsExportIntervalMs?: number;
}

export interface ObservabilityHandle {
  enabled: boolean;
  shutdown: () => Promise<void>;
}

export interface ObservabilityOverrides {
  traceProcessor?: SpanProcessor;
  metricReader?: MetricReader;
}

let activeHandle: ObservabilityHandle | null = null;
let cachedMeter: Meter | null = null;
let httpDurationHistogram: Histogram | undefined;
let httpRequestsCounter: Counter | undefined;
let queueDurationHistogram: Histogram | undefined;
let queueJobsCounter: Counter | undefined;
let aiRunDurationHistogram: Histogram | undefined;
let modelCallDurationHistogram: Histogram | undefined;
let modelCallsCounter: Counter | undefined;
let toolCallsCounter: Counter | undefined;
let toolDurationHistogram: Histogram | undefined;

function resetInstruments(): void {
  cachedMeter = null;
  httpDurationHistogram = undefined;
  httpRequestsCounter = undefined;
  queueDurationHistogram = undefined;
  queueJobsCounter = undefined;
  aiRunDurationHistogram = undefined;
  modelCallDurationHistogram = undefined;
  modelCallsCounter = undefined;
  toolCallsCounter = undefined;
  toolDurationHistogram = undefined;
}

function meter(serviceName: string): Meter {
  if (!cachedMeter) {
    cachedMeter = metrics.getMeter(serviceName);
    httpDurationHistogram = cachedMeter.createHistogram(
      'virtuaops_http_server_request_duration_ms',
      {
        unit: 'ms',
        description: 'HTTP server request latency including handler time',
      },
    );
    httpRequestsCounter = cachedMeter.createCounter('virtuaops_http_server_requests_total', {
      description: 'HTTP server requests by route and status class',
    });
    queueDurationHistogram = cachedMeter.createHistogram('virtuaops_queue_job_duration_ms', {
      unit: 'ms',
      description: 'BullMQ job processing time inside the worker',
    });
    queueJobsCounter = cachedMeter.createCounter('virtuaops_queue_jobs_total', {
      description: 'BullMQ jobs by queue, name and outcome',
    });
    aiRunDurationHistogram = cachedMeter.createHistogram('virtuaops_ai_run_duration_ms', {
      unit: 'ms',
      description: 'End-to-end AI investigation execution time',
    });
    modelCallDurationHistogram = cachedMeter.createHistogram('virtuaops_model_call_duration_ms', {
      unit: 'ms',
      description: 'Model provider call latency',
    });
    modelCallsCounter = cachedMeter.createCounter('virtuaops_model_calls_total', {
      description: 'Model provider calls by provider, model and outcome',
    });
    toolCallsCounter = cachedMeter.createCounter('virtuaops_tool_calls_total', {
      description: 'Business tool executions by tool, status and approval requirement',
    });
    toolDurationHistogram = cachedMeter.createHistogram('virtuaops_tool_call_duration_ms', {
      unit: 'ms',
      description: 'Business tool execution latency',
    });
  }
  return cachedMeter;
}

function normalizeEndpoint(endpoint: string): string {
  return endpoint.replace(/\/+$/, '');
}

/**
 * Registers OpenTelemetry tracing and metrics for this process. When
 * disabled (the default outside production), every helper in this package
 * is a no-op through the OpenTelemetry API. Initialization is idempotent
 * per process; callers should invoke it once at startup.
 */
export function initObservability(
  config: ObservabilityConfig,
  overrides: ObservabilityOverrides = {},
): ObservabilityHandle {
  if (activeHandle) return activeHandle;

  if (!config.enabled) {
    activeHandle = {
      enabled: false,
      shutdown: async () => {
        activeHandle = null;
        resetInstruments();
      },
    };
    return activeHandle;
  }

  resetInstruments();

  const endpoint = normalizeEndpoint(config.exporterEndpoint ?? 'http://localhost:4318');
  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: config.serviceName,
    [ATTR_SERVICE_VERSION]: config.serviceVersion ?? '0.1.0',
  });

  const tracerProvider = new NodeTracerProvider({
    resource,
    spanProcessors: [
      overrides.traceProcessor ??
        new BatchSpanProcessor(new OTLPTraceExporter({ url: `${endpoint}/v1/traces` })),
    ],
  });
  tracerProvider.register();

  const meterProvider = new MeterProvider({
    resource,
    readers: [
      overrides.metricReader ??
        new PeriodicExportingMetricReader({
          exporter: new OTLPMetricExporter({ url: `${endpoint}/v1/metrics` }),
          exportIntervalMillis: config.metricsExportIntervalMs ?? 60_000,
        }),
    ],
  });
  metrics.setGlobalMeterProvider(meterProvider);
  meter(config.serviceName);

  activeHandle = {
    enabled: true,
    shutdown: async () => {
      activeHandle = null;
      resetInstruments();
      await Promise.allSettled([tracerProvider.shutdown(), meterProvider.shutdown()]);
    },
  };
  return activeHandle;
}

export function getTracer(serviceName = 'virtuaops') {
  return trace.getTracer(serviceName);
}

/**
 * Runs `fn` inside a named span, recording errors as span events and an
 * ERROR status. Attributes must never contain secrets, prompts or payload
 * bodies — identifiers and low-cardinality labels only.
 */
type ActiveSpan = NonNullable<ReturnType<typeof trace.getActiveSpan>>;

export async function withSpan<T>(
  name: string,
  fn: (span: ActiveSpan) => Promise<T>,
  attributes: Record<string, string | number | boolean> = {},
  parentContext?: Context,
): Promise<T> {
  const tracer = getTracer();
  const run = async (span: Parameters<typeof fn>[0]): Promise<T> => {
    try {
      const result = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message.slice(0, 500) : String(error),
      });
      span.recordException(error instanceof Error ? error : new Error(String(error)));
      throw error;
    } finally {
      span.end();
    }
  };
  if (parentContext) {
    return tracer.startActiveSpan(name, { attributes }, parentContext, run);
  }
  return tracer.startActiveSpan(name, { attributes }, run);
}

/** Extracts a remote parent context from a W3C traceparent value. */
export function contextFromTraceparent(traceparent: string | undefined): Context {
  if (!traceparent) return ROOT_CONTEXT;
  return propagation.extract(ROOT_CONTEXT, { traceparent });
}

/** Runs `fn` with the remote traceparent as the active context. */
export async function withRemoteContext<T>(
  traceparent: string | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  if (!traceparent || !trace.getTracerProvider()) {
    return fn();
  }
  return context.with(contextFromTraceparent(traceparent), fn);
}

/** Returns the active W3C traceparent header value, if any. */
export function currentTraceparent(): string | undefined {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  const value = carrier.traceparent;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function recordHttpRequest(input: {
  service: string;
  method: string;
  route: string;
  status: number;
  durationMs: number;
}): void {
  meter(input.service);
  const attributes = {
    'http.method': input.method,
    'http.route': input.route,
    'http.status_code': input.status,
    'http.status_class': `${Math.floor(input.status / 100)}xx`,
  };
  httpDurationHistogram?.record(input.durationMs, attributes);
  httpRequestsCounter?.add(1, attributes);
}

export function recordQueueJob(input: {
  service: string;
  queue: string;
  jobName: string;
  outcome: 'completed' | 'failed';
  durationMs: number;
  waitMs?: number;
}): void {
  meter(input.service);
  const attributes = {
    'queue.name': input.queue,
    'queue.job_name': input.jobName,
    'job.outcome': input.outcome,
  };
  queueDurationHistogram?.record(input.durationMs, attributes);
  queueJobsCounter?.add(1, attributes);
  if (typeof input.waitMs === 'number') {
    queueDurationHistogram?.record(input.waitMs, { ...attributes, 'queue.phase': 'wait' });
  }
}

export function recordAiRun(input: {
  service: string;
  provider: string;
  model: string;
  outcome: 'completed' | 'failed' | 'waiting_for_approval';
  durationMs: number;
}): void {
  meter(input.service);
  aiRunDurationHistogram?.record(input.durationMs, {
    'ai.provider': input.provider,
    'ai.model': input.model,
    'ai.outcome': input.outcome,
  });
}

export function recordModelCall(input: {
  service?: string;
  provider: string;
  model: string;
  operation: string;
  outcome: 'success' | 'error';
  durationMs: number;
  errorCode?: string;
}): void {
  meter(input.service ?? 'virtuaops');
  const attributes: Record<string, string> = {
    'model.provider': input.provider,
    'model.name': input.model,
    'model.operation': input.operation,
    'model.outcome': input.outcome,
  };
  if (input.errorCode) attributes['model.error_code'] = input.errorCode;
  modelCallDurationHistogram?.record(input.durationMs, attributes);
  modelCallsCounter?.add(1, attributes);
}

export function recordToolCall(input: {
  service?: string;
  toolName: string;
  status: 'EXECUTED' | 'PROPOSED' | 'FAILED';
  approvalRequired: boolean;
  durationMs: number;
}): void {
  meter(input.service ?? 'virtuaops');
  const attributes = {
    'tool.name': input.toolName,
    'tool.status': input.status,
    'tool.approval_required': input.approvalRequired,
  };
  toolCallsCounter?.add(1, attributes);
  toolDurationHistogram?.record(input.durationMs, attributes);
}
