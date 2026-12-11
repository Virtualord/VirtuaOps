import { ZodError, type z } from 'zod';
import {
  extractJsonObject,
  ProviderError,
  type AIProvider,
  type ChatMessage,
  type TokenUsage,
  type ToolDefinition,
} from '@virtuaops/ai';
import { logger } from '../logger';
import type { ToolExecutionOutcome } from './tools';

export interface ToolLoopConfig {
  /** Maximum model turns (tool rounds plus final-answer corrections). */
  maxRounds: number;
  /** Maximum total tool calls across the whole loop. */
  maxToolCalls: number;
  /** Per-model-turn timeout. */
  turnTimeoutMs: number;
  /** How many invalid final answers may be sent back for correction. */
  maxCorrectionAttempts: number;
}

export const DEFAULT_TOOL_LOOP_CONFIG: ToolLoopConfig = {
  maxRounds: 6,
  maxToolCalls: 10,
  turnTimeoutMs: 60_000,
  maxCorrectionAttempts: 2,
};

export interface ToolLoopResult<T> {
  data: T;
  toolRecords: ToolExecutionOutcome[];
  /** Latest structured result per tool name, keyed by tool name. */
  toolResults: Map<string, unknown>;
  usage: TokenUsage;
  rounds: number;
  modelLatencyMs: number;
}

export type ToolExecutorFn = (call: {
  id: string;
  name: string;
  arguments: unknown;
  parseError?: string;
}) => Promise<ToolExecutionOutcome>;

function addUsage(total: TokenUsage, next: TokenUsage): TokenUsage {
  return {
    promptTokens: total.promptTokens + next.promptTokens,
    completionTokens: total.completionTokens + next.completionTokens,
    totalTokens: total.totalTokens + next.totalTokens,
  };
}

function truncate(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars)}…[truncated]` : text;
}

function validationSummary(error: unknown): string {
  if (error instanceof ZodError) {
    return error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ')
      .slice(0, 500);
  }
  return (error instanceof Error ? error.message : String(error)).slice(0, 500);
}

/**
 * Controlled model-selected tool loop. The model may request registered
 * business tools; every call is validated and executed by the injected
 * backend executor (never by the model), and structured results are returned
 * to the model as tool messages. The loop is bounded by rounds, total calls,
 * correction attempts and per-turn timeouts, so a misbehaving model cannot
 * spin forever or execute anything itself.
 */
export async function runModelToolLoop<T>(input: {
  provider: Pick<AIProvider, 'chatWithTools'>;
  executeTool: ToolExecutorFn;
  messages: ChatMessage[];
  tools: ToolDefinition[];
  schema: z.ZodType<T>;
  context?: unknown;
  task?: string;
  config?: Partial<ToolLoopConfig>;
  runId?: string;
}): Promise<ToolLoopResult<T>> {
  const config: ToolLoopConfig = { ...DEFAULT_TOOL_LOOP_CONFIG, ...input.config };
  const messages: ChatMessage[] = [...input.messages];
  const toolRecords: ToolExecutionOutcome[] = [];
  const toolResults = new Map<string, unknown>();
  let usage: TokenUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  let modelLatencyMs = 0;
  let corrections = 0;
  let toolCallsMade = 0;

  for (let round = 1; round <= config.maxRounds; round += 1) {
    const response = await input.provider.chatWithTools({
      task: input.task ?? 'ticket_triage_tools',
      messages,
      tools: input.tools,
      context: input.context,
      signal: AbortSignal.timeout(config.turnTimeoutMs),
    });
    usage = addUsage(usage, response.usage);
    modelLatencyMs += response.latencyMs;

    messages.push({
      role: 'assistant',
      content: response.content,
      ...(response.toolCalls.length ? { toolCalls: response.toolCalls } : {}),
    });

    if (response.toolCalls.length > 0) {
      if (toolCallsMade + response.toolCalls.length > config.maxToolCalls) {
        throw new Error(
          `Tool loop exceeded the maximum of ${config.maxToolCalls} tool calls for this run`,
        );
      }
      for (const call of response.toolCalls) {
        toolCallsMade += 1;
        const outcome = await input.executeTool(call);
        toolRecords.push(outcome);
        const payload = outcome.ok
          ? (outcome.result ?? { ok: true })
          : { error: outcome.error ?? 'tool execution failed' };
        toolResults.set(call.name, payload);
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          name: call.name,
          content: truncate(JSON.stringify(payload), 12_000),
        });
      }
      continue;
    }

    const content = response.content?.trim() ?? '';
    if (!content) {
      corrections += 1;
      if (corrections > config.maxCorrectionAttempts) {
        throw new ProviderError(
          'AI_OUTPUT_INVALID',
          'The model returned empty responses repeatedly',
        );
      }
      messages.push({
        role: 'user',
        content:
          'Your previous response was empty. Return the final JSON object now; do not call more tools unless essential evidence is still missing.',
      });
      continue;
    }

    try {
      const data = input.schema.parse(extractJsonObject(content));
      return { data, toolRecords, toolResults, usage, rounds: round, modelLatencyMs };
    } catch (error) {
      corrections += 1;
      const summary = validationSummary(error);
      logger.warn(
        { runId: input.runId, correction: corrections, issue: summary },
        'model final answer failed validation; requesting correction',
      );
      if (corrections > config.maxCorrectionAttempts) {
        throw new ProviderError(
          'AI_OUTPUT_INVALID',
          `The model response failed validation after ${config.maxCorrectionAttempts} corrections: ${summary}`,
        );
      }
      messages.push({
        role: 'user',
        content: `Your previous JSON failed validation: ${summary}. Return a corrected JSON object that satisfies the contract exactly. Do not call tools in this reply.`,
      });
      // Force a text answer on the correction turn by removing tools next
      // round via an empty tool list would change provider behaviour; keep
      // tools available but the instruction above is explicit. If the model
      // calls tools again they still count against the bounded budgets.
    }
  }

  throw new Error(
    `Tool loop exceeded the maximum of ${config.maxRounds} model rounds without a final answer`,
  );
}
