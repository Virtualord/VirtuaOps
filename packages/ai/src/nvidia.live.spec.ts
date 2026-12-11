import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createAIProvider } from './providers';

/**
 * Live NVIDIA integration tests. These are opt-in only: they run when
 * RUN_LIVE_NVIDIA_TESTS=1 and a real NVIDIA_API_KEY is present in the
 * environment. They are skipped in CI by default so credentials and quota
 * are never required for the deterministic suite. Results from these tests
 * must be recorded honestly; a skipped suite is not a pass.
 */
const runLive = process.env.RUN_LIVE_NVIDIA_TESTS === '1' && Boolean(process.env.NVIDIA_API_KEY);
const describeLive = runLive ? describe : describe.skip;

describeLive('live NVIDIA Nemotron (explicit opt-in)', () => {
  const getProvider = () =>
    createAIProvider({
      provider: 'nvidia',
      model: process.env.NVIDIA_MODEL ?? 'nvidia/nemotron-3-ultra-550b-a55b',
      baseUrl: process.env.NVIDIA_BASE_URL ?? 'https://integrate.api.nvidia.com/v1',
      apiKey: process.env.NVIDIA_API_KEY,
      timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 60_000),
      maxRetries: 1,
      temperature: 0,
      maxTokens: 512,
    });

  it('returns a normal text response', { timeout: 120_000 }, async () => {
    const result = await getProvider().generateText({
      task: 'ticket_summary',
      system: 'Reply with the single word: ok',
      prompt: 'Say ok.',
    });
    expect(result.text.trim().length).toBeGreaterThan(0);
    expect(result.latencyMs).toBeGreaterThan(0);
  });

  it('returns structured JSON matching a Zod contract', { timeout: 180_000 }, async () => {
    const result = await getProvider().generateObject({
      task: 'live_probe',
      system: 'Return only JSON {"sentiment":"NEUTRAL","confidence":0.5}',
      prompt: 'Classify this ticket: "Where is my parcel?"',
      schema: z
        .object({
          sentiment: z.enum(['POSITIVE', 'NEUTRAL', 'FRUSTRATED', 'ANGRY']),
          confidence: z.number().min(0).max(1),
        })
        .strict(),
    });
    expect(result.data.sentiment).toBeDefined();
    expect(result.data.confidence).toBeGreaterThanOrEqual(0);
  });

  it(
    'either calls a tool or returns text, with valid structure',
    { timeout: 180_000 },
    async () => {
      const result = await getProvider().chatWithTools({
        task: 'live_tool_probe',
        messages: [{ role: 'user', content: 'Look up order NAR-1093 and tell me its status.' }],
        tools: [
          {
            name: 'get_order_details',
            description: 'Fetch one order by order number',
            parameters: {
              type: 'object',
              properties: { orderNumber: { type: 'string' } },
              required: ['orderNumber'],
              additionalProperties: false,
            },
          },
        ],
      });
      if (result.toolCalls.length > 0) {
        expect(result.toolCalls[0]?.name).toBe('get_order_details');
      } else {
        expect(result.content?.trim().length).toBeGreaterThan(0);
      }
    },
  );
});
