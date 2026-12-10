import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';

/**
 * Loads the nearest `.env` file by walking up from the current working
 * directory. pnpm runs workspace scripts from the package directory, so the
 * repository-level `.env` must be discovered without hard-coded relative paths.
 */
export function loadEnvFiles(startDir = process.cwd(), maxDepth = 5): string | undefined {
  let current = resolve(startDir);
  for (let depth = 0; depth <= maxDepth; depth += 1) {
    const candidate = resolve(current, '.env');
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return candidate;
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return undefined;
}

const booleanFromString = z.enum(['true', 'false']).transform((value) => value === 'true');

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    WEB_URL: z.url().default('http://localhost:3000'),
    API_URL: z.url().default('http://localhost:4000'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
    QUEUE_DRIVER: z.enum(['bullmq', 'inline']).default('bullmq'),

    AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters'),
    ACCESS_TOKEN_TTL: z.string().default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    COOKIE_DOMAIN: optionalString,
    COOKIE_SECURE: booleanFromString.default(false),

    AI_PROVIDER: z.enum(['mock', 'nvidia']).default('mock'),
    AI_MODEL: z.string().default('nvidia/nemotron-3-ultra-550b-a55b'),
    AI_TEMPERATURE: z.coerce.number().min(0).max(2).default(1),
    AI_MAX_TOKENS: z.coerce.number().int().min(1).max(32768).default(4096),
    AI_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(180_000).default(60_000),
    AI_ENABLE_STREAMING: booleanFromString.default(true),
    AI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    AI_TOOL_MAX_ROUNDS: z.coerce.number().int().min(1).max(25).default(6),
    AI_TOOL_MAX_CALLS: z.coerce.number().int().min(1).max(50).default(10),
    AI_TOOL_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(15_000),
    AI_LOG_PROMPTS: booleanFromString.default(false),
    NVIDIA_API_KEY: optionalString,
    NVIDIA_BASE_URL: z.url().default('https://integrate.api.nvidia.com/v1'),
    NVIDIA_MODEL: z.string().default('nvidia/nemotron-3-ultra-550b-a55b'),

    EMBEDDING_PROVIDER: z.enum(['local-hash', 'nvidia']).default('local-hash'),
    EMBEDDING_MODEL: z.string().default('nvidia/llama-3.2-nv-embedqa-1b-v2'),
    EMBEDDING_DIMENSIONS: z.coerce.number().int().min(128).max(4096).default(1536),
    EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(128).default(32),
    NVIDIA_EMBEDDING_BASE_URL: z.url().default('https://integrate.api.nvidia.com/v1'),
    NVIDIA_EMBEDDING_API_KEY: optionalString,

    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    STORAGE_LOCAL_DIR: z.string().default('.data/uploads'),
    S3_REGION: z.string().default('us-east-1'),
    S3_BUCKET: optionalString,
    S3_ENDPOINT: optionalString,
    S3_ACCESS_KEY_ID: optionalString,
    S3_SECRET_ACCESS_KEY: optionalString,

    MCP_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
    MCP_PUBLIC_URL: z.url().default('http://localhost:4100'),
    MCP_API_TOKEN: optionalString,

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    OTEL_ENABLED: booleanFromString.default(false),
    OTEL_SERVICE_NAME: z.string().default('virtuaops-api'),
    OTEL_WORKER_SERVICE_NAME: z.string().default('virtuaops-worker'),
    OTEL_SERVICE_VERSION: z.string().default('0.1.0'),
    OTEL_EXPORTER_OTLP_ENDPOINT: z.url().default('http://localhost:4318'),
    OTEL_METRICS_EXPORT_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(3_600_000)
      .default(60_000),
  })
  .superRefine((env, ctx) => {
    if (env.AI_PROVIDER === 'nvidia' && !env.NVIDIA_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['NVIDIA_API_KEY'],
        message: 'NVIDIA_API_KEY is required when AI_PROVIDER is nvidia',
      });
    }
    if (env.EMBEDDING_PROVIDER === 'nvidia' && !env.NVIDIA_EMBEDDING_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['NVIDIA_EMBEDDING_API_KEY'],
        message: 'NVIDIA_EMBEDDING_API_KEY is required when EMBEDDING_PROVIDER is nvidia',
      });
    }
    if (env.STORAGE_DRIVER === 's3' && !env.S3_BUCKET) {
      ctx.addIssue({
        code: 'custom',
        path: ['S3_BUCKET'],
        message: 'S3_BUCKET is required when STORAGE_DRIVER is s3',
      });
    }
    if (env.NODE_ENV === 'production' && !env.COOKIE_SECURE) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true in production',
      });
    }
    if (env.NODE_ENV === 'production' && env.AUTH_SECRET.startsWith('change-me')) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_SECRET'],
        message: 'Replace the example AUTH_SECRET before running in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}

export function getEnv(): Env {
  if (!cached) cached = parseEnv();
  return cached;
}

export function resetEnvCache(): void {
  cached = undefined;
}

export const isProduction = (env: Env = getEnv()): boolean => env.NODE_ENV === 'production';
