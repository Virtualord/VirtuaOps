import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type {
  AIProvider,
  ChatMessage,
  ChatWithToolsRequest,
  ChatWithToolsResult,
} from '@virtuaops/ai';
import { runModelToolLoop, type ToolExecutorFn } from '../workflows/tool-loop';
import type { ToolExecutionOutcome } from '../workflows/tools';

const schema = z.object({ answer: z.number() }).strict();

function fakeProvider(
  queue: Array<Partial<ChatWithToolsResult>>,
): Pick<AIProvider, 'chatWithTools'> {
  let index = 0;
  return {
    async chatWithTools(_request: ChatWithToolsRequest): Promise<ChatWithToolsResult> {
      const step = queue[Math.min(index, queue.length - 1)]!;
      index += 1;
      return {
        content: step.content ?? null,
        toolCalls: step.toolCalls ?? [],
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
        latencyMs: 3,
        finishReason: step.toolCalls?.length ? 'tool_calls' : 'stop',
      };
    },
  };
}

function okOutcome(toolName: string, result: unknown): ToolExecutionOutcome {
  return {
    toolName,
    callId: 'c1',
    ok: true,
    status: 'EXECUTED',
    approvalRequired: false,
    result,
    latencyMs: 2,
  };
}

function baseInput(provider: Pick<AIProvider, 'chatWithTools'>, executeTool: ToolExecutorFn) {
  return {
    provider,
    executeTool,
    messages: [
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'go' },
    ] as ChatMessage[],
    tools: [{ name: 'lookup', description: 'd', parameters: { type: 'object' } }],
    schema,
  };
}

describe('runModelToolLoop', () => {
  it('executes multiple model-selected tools then returns the validated final answer', async () => {
    const execute = vi.fn(async (call: { id: string; name: string }) =>
      okOutcome(call.name, { value: call.id }),
    );
    const provider = fakeProvider([
      { toolCalls: [{ id: '1', name: 'lookup', arguments: { q: 'a' } }] },
      {
        toolCalls: [
          { id: '2', name: 'lookup', arguments: { q: 'b' } },
          { id: '3', name: 'lookup', arguments: { q: 'c' } },
        ],
      },
      { content: '{"answer": 42}' },
    ]);

    const result = await runModelToolLoop(baseInput(provider, execute));
    expect(result.data.answer).toBe(42);
    expect(result.toolRecords).toHaveLength(3);
    expect(result.toolResults.get('lookup')).toEqual({ value: '3' });
    expect(result.usage.totalTokens).toBe(6);
  });

  it('sends validation failures back to the model and accepts the correction', async () => {
    const provider = fakeProvider([
      { content: '{"answer": "not-a-number"}' },
      { content: '{"answer": 7}' },
    ]);
    const result = await runModelToolLoop(baseInput(provider, async () => okOutcome('lookup', {})));
    expect(result.data.answer).toBe(7);
    expect(result.rounds).toBe(2);
  });

  it('stops after the correction budget instead of looping forever', async () => {
    const provider = fakeProvider([{ content: '{"wrong": true}' }]);
    await expect(
      runModelToolLoop({
        ...baseInput(provider, async () => okOutcome('lookup', {})),
        config: { maxRounds: 10, maxCorrectionAttempts: 1 },
      }),
    ).rejects.toThrow(/failed validation/);
  });

  it('enforces the maximum number of tool calls', async () => {
    const provider = fakeProvider([
      {
        toolCalls: [
          { id: '1', name: 'lookup', arguments: {} },
          { id: '2', name: 'lookup', arguments: {} },
        ],
      },
      { content: '{"answer": 1}' },
    ]);
    await expect(
      runModelToolLoop({
        ...baseInput(provider, async (call) => okOutcome(call.name, {})),
        config: { maxToolCalls: 1 },
      }),
    ).rejects.toThrow(/maximum of 1 tool calls/);
  });

  it('enforces the maximum number of model rounds', async () => {
    const provider = fakeProvider([{ toolCalls: [{ id: '1', name: 'lookup', arguments: {} }] }]);
    await expect(
      runModelToolLoop({
        ...baseInput(provider, async (call) => okOutcome(call.name, {})),
        config: { maxRounds: 2, maxToolCalls: 100 },
      }),
    ).rejects.toThrow(/maximum of 2 model rounds/);
  });

  it('returns structured tool failures to the model instead of throwing', async () => {
    let sawErrorResult = false;
    const provider: Pick<AIProvider, 'chatWithTools'> = {
      async chatWithTools(request) {
        sawErrorResult = request.messages.some(
          (message) => message.role === 'tool' && message.content.includes('boom'),
        );
        if (!sawErrorResult) {
          return {
            content: null,
            toolCalls: [{ id: '1', name: 'lookup', arguments: {} }],
            usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
            latencyMs: 1,
          };
        }
        return {
          content: '{"answer": 5}',
          toolCalls: [],
          usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
          latencyMs: 1,
        };
      },
    };
    const execute: ToolExecutorFn = async (call) => ({
      toolName: call.name,
      callId: call.id,
      ok: false,
      status: 'FAILED',
      approvalRequired: false,
      error: 'boom',
      latencyMs: 1,
    });

    const result = await runModelToolLoop(baseInput(provider, execute));
    expect(result.data.answer).toBe(5);
    expect(sawErrorResult).toBe(true);
  });
});
