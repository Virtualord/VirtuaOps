import { z } from 'zod';
import { loadEnvFiles } from '@virtuaops/config';

const booleanFromString = z
  .enum(['true', 'false'])
  .default('true')
  .transform((value) => value === 'true');

const mcpEnvSchema = z.object({
  API_URL: z.url().default('http://localhost:4000'),
  MCP_EMAIL: z.email('MCP_EMAIL must be a valid email address'),
  MCP_PASSWORD: z.string().min(8, 'MCP_PASSWORD must be at least 8 characters'),
  MCP_ORGANIZATION_ID: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  MCP_TRANSPORT: z.enum(['stdio', 'http']).default('stdio'),
  MCP_HOST: z.string().trim().default('127.0.0.1'),
  MCP_PORT: z.coerce.number().int().min(1).max(65_535).default(4100),
  MCP_PUBLIC_URL: z.url().default('http://localhost:4100'),
  MCP_API_TOKEN: z
    .string()
    .optional()
    .transform((value) => (value?.trim() ? value.trim() : undefined))
    .refine((value) => value === undefined || value.length >= 16, {
      message: 'MCP_API_TOKEN must be at least 16 characters when set',
    }),
  MCP_ALLOW_WRITES: booleanFromString,
  MCP_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
});

export type McpConfig = {
  apiUrl: string;
  email: string;
  password: string;
  organizationId?: string;
  transport: 'stdio' | 'http';
  host: string;
  port: number;
  publicUrl: string;
  apiToken?: string;
  allowWrites: boolean;
  timeoutMs: number;
};

export function readMcpConfig(source: NodeJS.ProcessEnv = process.env): McpConfig {
  const parsed = mcpEnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(
      `Invalid MCP configuration:\n${issues}\n\nRun the MCP server with MCP_EMAIL and MCP_PASSWORD set to a real workspace member.`,
    );
  }

  const env = parsed.data;
  if (env.MCP_TRANSPORT === 'http') {
    const host = env.MCP_HOST;
    const loopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
    if (!loopback && !env.MCP_API_TOKEN) {
      throw new Error(
        'MCP_API_TOKEN is required when the HTTP transport listens on a non-loopback address',
      );
    }
  }

  return {
    apiUrl: env.API_URL,
    email: env.MCP_EMAIL,
    password: env.MCP_PASSWORD,
    organizationId: env.MCP_ORGANIZATION_ID,
    transport: env.MCP_TRANSPORT,
    host: env.MCP_HOST,
    port: env.MCP_PORT,
    publicUrl: env.MCP_PUBLIC_URL,
    apiToken: env.MCP_API_TOKEN,
    allowWrites: env.MCP_ALLOW_WRITES,
    timeoutMs: env.MCP_TIMEOUT_MS,
  };
}

export function loadConfiguration(): McpConfig {
  loadEnvFiles();
  return readMcpConfig();
}
