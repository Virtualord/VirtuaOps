import { ZodError } from 'zod';
import { extractJsonObject, fetchWithRetry } from '../http';
import type {
  AIProvider,
  GenerateObjectRequest,
  GenerateObjectResult,
  GenerateTextRequest,
  GenerateTextResult,
  TokenUsage,
} from '../types';
import { ProviderError } from '../types';

export interface NVIDIAProviderConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  maxRetries: number;
  temperature: number;
  maxTokens: number;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: { content?: string | null };
    finish_reason?: string;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

const MAX_OUTPUT_ATTEMPTS = 2;

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

function toUsage(usage: ChatCompletionResponse['usage']): TokenUsage {
  return {
    promptTokens: usage?.prompt_tokens ?? 0,
    completionTokens: usage?.completion_tokens ?? 0,
    totalTokens: usage?.total_tokens ?? 0,
  };
}

/**
 * NVIDIA Nemotron adapter for the OpenAI-compatible hosted API.
 * The API key is held only in this process, never logged or persisted.
 */
export class NVIDIAProvider implements AIProvider {
  readonly name = 'nvidia' as const;
  readonly model: string;
  private readonly config: NVIDIAProviderConfig;

  constructor(config: NVIDIAProviderConfig) {
    if (!config.apiKey) {
      throw new ProviderError(
        'AI_NOT_CONFIGURED',
        'NVIDIA_API_KEY is required for the NVIDIA provider',
      );
    }
    this.config = config;
    this.model = config.model;
  }

  async generateObject<T>(request: GenerateObjectRequest<T>): Promise<GenerateObjectResult<T>> {
    const startedAt = performance.now();
    let correction = '';
    let lastIssue = 'The response did not match the required JSON contract.';

    for (let attempt = 0; attempt < MAX_OUTPUT_ATTEMPTS; attempt += 1) {
      const messages = [
        { role: 'system', content: request.system },
        {
          role: 'user',
          content: correction ? `${request.prompt}\n\n${correction}` : request.prompt,
        },
      ];

      const response = await this.chat(messages, {
        temperature: request.temperature,
        maxTokens: request.maxTokens,
        json: true,
        signal: request.signal,
      });

      const content = response.choices?.[0]?.message?.content;
      if (!content) {
        lastIssue = 'The provider returned an empty response.';
        correction = `Your previous response was empty. ${lastIssue} Return only the JSON object.`;
        continue;
      }

      try {
        const parsed = extractJsonObject(content);
        const data = request.schema.parse(parsed);
        return {
          data,
          usage: toUsage(response.usage),
          latencyMs: Math.round(performance.now() - startedAt),
        };
      } catch (error) {
        if (error instanceof ZodError) {
          lastIssue = error.issues
            .slice(0, 5)
            .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
            .join('; ');
        } else {
          lastIssue = error instanceof Error ? error.message : 'JSON parsing failed.';
        }
        correction = `Your previous response failed validation: ${lastIssue}. Return a corrected JSON object that satisfies the contract exactly.`;
      }
    }

    throw new ProviderError(
      'AI_OUTPUT_INVALID',
      `The model response failed validation after ${MAX_OUTPUT_ATTEMPTS} attempts: ${lastIssue}`,
    );
  }

  async generateText(request: GenerateTextRequest): Promise<GenerateTextResult> {
    const startedAt = performance.now();
    const response = await this.chat(
      [
        { role: 'system', content: request.system },
        { role: 'user', content: request.prompt },
      ],
      {
        temperature: request.temperature,
        maxTokens: request.maxTokens,
        json: false,
        signal: request.signal,
      },
    );
    const text = response.choices?.[0]?.message?.content;
    if (!text) {
      throw new ProviderError('AI_OUTPUT_INVALID', 'The provider returned an empty response');
    }
    return {
      text,
      usage: toUsage(response.usage),
      latencyMs: Math.round(performance.now() - startedAt),
    };
  }

  private async chat(
    messages: Array<{ role: string; content: string }>,
    options: {
      temperature?: number;
      maxTokens?: number;
      json: boolean;
      signal?: AbortSignal;
    },
  ): Promise<ChatCompletionResponse> {
    const url = `${normalizeBaseUrl(this.config.baseUrl)}/chat/completions`;
    const body: Record<string, unknown> = {
      model: this.config.model,
      messages,
      temperature: options.temperature ?? this.config.temperature,
      max_tokens: options.maxTokens ?? this.config.maxTokens,
      stream: false,
    };
    if (options.json) {
      body.response_format = { type: 'json_object' };
    }

    const response = await fetchWithRetry(
      url,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
      },
      {
        maxRetries: this.config.maxRetries,
        timeoutMs: this.config.timeoutMs,
        providerLabel: 'NVIDIA inference',
        signal: options.signal,
      },
    );

    try {
      return (await response.json()) as ChatCompletionResponse;
    } catch {
      throw new ProviderError('AI_OUTPUT_INVALID', 'NVIDIA returned a non-JSON response');
    }
  }
}
