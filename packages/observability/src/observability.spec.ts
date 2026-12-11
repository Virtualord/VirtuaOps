import { afterEach, describe, expect, it } from 'vitest';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-node';
import {
  initObservability,
  recordHttpRequest,
  recordModelCall,
  recordQueueJob,
  recordToolCall,
  withSpan,
} from './index';

let handle: ReturnType<typeof initObservability> | undefined;

afterEach(async () => {
  await handle?.shutdown();
  handle = undefined;
});

describe('observability (disabled)', () => {
  it('is a no-op and never throws when OTEL is disabled', async () => {
    handle = initObservability({ enabled: false, serviceName: 'test-disabled' });
    expect(handle.enabled).toBe(false);
    const value = await withSpan('test.operation', async () => 'ok', { 'test.x': 1 });
    expect(value).toBe('ok');
    recordHttpRequest({
      service: 'test-disabled',
      method: 'GET',
      route: '/health/ready',
      status: 200,
      durationMs: 3,
    });
    recordToolCall({
      toolName: 'search_knowledge',
      status: 'FAILED',
      approvalRequired: false,
      durationMs: 5,
    });
  });
});

describe('observability (enabled with in-memory exporters)', () => {
  it('exports spans with attributes and records metrics', async () => {
    const spanExporter = new InMemorySpanExporter();
    const metricExporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
    const metricReader = new PeriodicExportingMetricReader({
      exporter: metricExporter,
      exportIntervalMillis: 3_600_000,
    });
    handle = initObservability(
      { enabled: true, serviceName: 'test-enabled', exporterEndpoint: 'http://localhost:4318' },
      {
        traceProcessor: new SimpleSpanProcessor(spanExporter),
        metricReader,
      },
    );
    expect(handle.enabled).toBe(true);

    const value = await withSpan(
      'test.operation',
      async (span) => {
        span.setAttribute('test.result', 'done');
        return 42;
      },
      { 'test.input': 'abc' },
    );
    expect(value).toBe(42);

    await expect(
      withSpan('test.failing', async () => {
        throw new Error('kaput');
      }),
    ).rejects.toThrow('kaput');

    recordHttpRequest({
      service: 'test-enabled',
      method: 'POST',
      route: '/api/v1/tickets',
      status: 201,
      durationMs: 12,
    });
    recordQueueJob({
      service: 'test-enabled',
      queue: 'ai-workflows',
      jobName: 'investigation',
      outcome: 'completed',
      durationMs: 100,
      waitMs: 5,
    });
    recordModelCall({
      provider: 'nvidia',
      model: 'test-model',
      operation: 'chatWithTools',
      outcome: 'error',
      durationMs: 9,
      errorCode: 'PROVIDER_RATE_LIMITED',
    });

    const { resourceMetrics } = await metricReader.collect();
    const metricNames = resourceMetrics.scopeMetrics
      .flatMap((scope) => scope.metrics.map((metric) => metric.descriptor.name))
      .sort();
    expect(metricNames).toContain('virtuaops_http_server_request_duration_ms');
    expect(metricNames).toContain('virtuaops_queue_jobs_total');
    expect(metricNames).toContain('virtuaops_model_calls_total');

    const spans = spanExporter.getFinishedSpans();
    const operation = spans.find((span) => span.name === 'test.operation');
    expect(operation?.attributes['test.input']).toBe('abc');
    expect(operation?.attributes['test.result']).toBe('done');
    const failing = spans.find((span) => span.name === 'test.failing');
    expect(failing?.status.code).toBe(2);
  });
});
