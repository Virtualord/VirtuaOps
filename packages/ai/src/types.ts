import type { z } from 'zod';

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface GenerateObjectRequest<T> {
  /** Stable task name used by the deterministic mock. */
  task: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  /** Untrusted structured context; mock providers use it for deterministic output. */
  context?: unknown;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface GenerateTextRequest {
  task: string;
  system: string;
  prompt: string;
  context?: unknown;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface GenerateObjectResult<T> {
  data: T;
  usage: TokenUsage;
  latencyMs: number;
}

export interface GenerateTextResult {
  text: string;
  usage: TokenUsage;
  latencyMs: number;
}

/** JSON-Schema parameters for one model-selectable tool. */
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** A single model-selected tool invocation. Arguments are unvalidated here. */
export interface ToolCall {
  id: string;
  name: string;
  arguments: unknown;
  /** Set when the provider returned arguments that were not valid JSON. */
  parseError?: string;
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content?: string | null; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export interface ChatWithToolsRequest {
  task: string;
  messages: ChatMessage[];
  tools: ToolDefinition[];
  /** Untrusted structured context for deterministic mock providers. */
  context?: unknown;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  toolChoice?: 'auto' | 'none' | 'required';
}

export interface ChatWithToolsResult {
  /** Final assistant text, or null when the model requested tool calls. */
  content: string | null;
  toolCalls: ToolCall[];
  usage: TokenUsage;
  latencyMs: number;
  finishReason?: string;
}

export interface AIProvider {
  readonly name: 'mock' | 'nvidia';
  readonly model: string;
  generateObject<T>(request: GenerateObjectRequest<T>): Promise<GenerateObjectResult<T>>;
  generateText(request: GenerateTextRequest): Promise<GenerateTextResult>;
  /**
   * One model turn with tool definitions. The caller owns the loop: it must
   * validate and execute any returned tool calls through backend services and
   * append the structured results before calling again.
   */
  chatWithTools(request: ChatWithToolsRequest): Promise<ChatWithToolsResult>;
}

export class ProviderError extends Error {
  readonly code:
    | 'PROVIDER_UNAVAILABLE'
    | 'PROVIDER_RATE_LIMITED'
    | 'PROVIDER_TIMEOUT'
    | 'PROVIDER_REJECTED'
    | 'AI_OUTPUT_INVALID'
    | 'AI_NOT_CONFIGURED';

  readonly status: number | undefined;
  readonly retryable: boolean;

  constructor(
    code: ProviderError['code'],
    message: string,
    options: { status?: number; retryable?: boolean; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'ProviderError';
    this.code = code;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
  }
}
