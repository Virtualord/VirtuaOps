import { dirname, resolve } from 'node:path';
import { getEnv, loadEnvFiles } from '@virtuaops/config';

const envFile = loadEnvFiles(process.cwd());
const repoRoot = envFile ? dirname(envFile) : process.cwd();

export const env = getEnv();
export const isProduction = env.NODE_ENV === 'production';

export const storageRoot = resolve(repoRoot, env.STORAGE_LOCAL_DIR);

export const aiProviderConfig = {
  provider: env.AI_PROVIDER,
  model: env.AI_PROVIDER === 'nvidia' ? env.NVIDIA_MODEL : 'mock/nemotron-deterministic-v1',
  baseUrl: env.NVIDIA_BASE_URL,
  apiKey: env.NVIDIA_API_KEY,
  timeoutMs: env.AI_TIMEOUT_MS,
  maxRetries: env.AI_MAX_RETRIES,
  temperature: env.AI_TEMPERATURE,
  maxTokens: env.AI_MAX_TOKENS,
};

export const observabilityConfig = {
  enabled: env.OTEL_ENABLED,
  serviceName: env.OTEL_WORKER_SERVICE_NAME,
  serviceVersion: env.OTEL_SERVICE_VERSION,
  exporterEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
  metricsExportIntervalMs: env.OTEL_METRICS_EXPORT_INTERVAL_MS,
};

export const toolLoopConfig = {
  maxRounds: env.AI_TOOL_MAX_ROUNDS,
  maxToolCalls: env.AI_TOOL_MAX_CALLS,
  toolTimeoutMs: env.AI_TOOL_TIMEOUT_MS,
};

export const embeddingConfig = {
  provider: env.EMBEDDING_PROVIDER,
  model: env.EMBEDDING_PROVIDER === 'nvidia' ? env.EMBEDDING_MODEL : 'local-hash-v1',
  dimensions: env.EMBEDDING_DIMENSIONS,
  batchSize: env.EMBEDDING_BATCH_SIZE,
  baseUrl: env.NVIDIA_EMBEDDING_BASE_URL,
  apiKey: env.NVIDIA_EMBEDDING_API_KEY,
  timeoutMs: env.AI_TIMEOUT_MS,
  maxRetries: env.AI_MAX_RETRIES,
};
