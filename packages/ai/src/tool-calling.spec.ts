import { afterEach, describe, expect, it, vi } from 'vitest';
import { NVIDIAProvider } from './providers/nvidia';
import { MockAIProvider } from './providers/mock';
import { ProviderError, type ChatMessage, type ToolDefinition } from './types';
import { triageResultSchema, type TriageContext } from './triage';

const tools: ToolDefinition[] = [
  { name: 'get_order_details', description: 'Fetch order', parameters: { type: 'object' } },
  { name: 'get_shipment_status', description: 'Fetch shipment', parameters: { type: 'object' } },
  { name: 'search_knowledge', description: 'Search policy', parameters: { type: 'object' } },
];

const baseContext: TriageContext = {
  organization: { name: 'Narmada Home & Living', approvalThreshold: '5000.00', currency: 'INR' },
  ticket: {
    number: 1006,
    subject: "My order NAR-1093 hasn't arrived",
    description: 'The side tables were supposed to arrive yesterday and tracking has not moved.',
    category: 'DELIVERY_ISSUE',
    priority: 'HIGH',
    createdAt: new Date('2026-12-05T10:00:00Z').toISOString(),
    messages: [
      {
        authorType: 'CUSTOMER',
        body: 'This is unacceptable.',
        createdAt: new Date('2026-12-05T10:00:00Z').toISOString(),
      },
    ],
  },
  customer: { name: 'Meenal Bansal', email: 'meenal@example.com', status: 'VIP', tags: [] },
  order: {
    orderNumber: 'NAR-1093',
    status: 'SHIPPED',
    total: '13798.00',
    currency: 'INR',
    placedAt: new Date('2026-12-01T10:00:00Z').toISOString(),
    items: [
      { name: 'Mango Wood Side Table', sku: 'NAR-TABL-03', quantity: 2, unitPrice: '6899.00' },
    ],
    shippingAddress: { city: 'Bhopal' },
    notes: null,
  },
  shipment: {
    carrier: 'Blue Dart',
    trackingNumber: 'DEMO-TRACK-1',
    status: 'DELAYED',
    estimatedDeliveryAt: new Date('2026-12-04T10:00:00Z').toISOString(),
    lastLocation: 'Nashik, Maharashtra',
    latestEvents: [],
  },
  knowledge: [],
};

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function makeNvidia(overrides: Partial<ConstructorParameters<typeof NVIDIAProvider>[0]> = {}) {
  return new NVIDIAProvider({
    apiKey: 'test-key-not-real',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: 'nvidia/nemotron-3-ultra-550b-a55b',
    timeoutMs: 1_000,
    maxRetries: 0,
    temperature: 0,
    maxTokens: 512,
    ...overrides,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('NVIDIA tool calling (mocked HTTP)', () => {
  it('parses a single function call with structured arguments', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: {
                    name: 'get_order_details',
                    arguments: JSON.stringify({ orderNumber: 'NAR-1093' }),
                  },
                },
              ],
            },
            finish_reason: 'tool_calls',
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await makeNvidia().chatWithTools({
      task: 'ticket_triage',
      messages: [{ role: 'user', content: 'investigate' }],
      tools,
      context: baseContext,
    });

    expect(result.toolCalls).toEqual([
      { id: 'call_1', name: 'get_order_details', arguments: { orderNumber: 'NAR-1093' } },
    ]);
    expect(result.content).toBeNull();
    const sentInit = (fetchMock.mock.calls as unknown as Array<[string, RequestInit]>)[0]?.[1];
    const sentBody = JSON.parse(String(sentInit?.body)) as Record<string, unknown>;
    expect(sentBody.tools).toHaveLength(3);
    expect(sentBody.tool_choice).toBe('auto');
  });

  it('parses multiple tool calls in one turn', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: 'a',
                    type: 'function',
                    function: {
                      name: 'get_order_details',
                      arguments: '{"orderNumber":"NAR-1093"}',
                    },
                  },
                  {
                    id: 'b',
                    type: 'function',
                    function: {
                      name: 'search_knowledge',
                      arguments: '{"query":"delivery delay","limit":3}',
                    },
                  },
                ],
              },
              finish_reason: 'tool_calls',
            },
          ],
          usage: {},
        }),
      ),
    );

    const result = await makeNvidia().chatWithTools({
      task: 'ticket_triage',
      messages: [{ role: 'user', content: 'investigate' }],
      tools,
    });
    expect(result.toolCalls.map((call) => call.name)).toEqual([
      'get_order_details',
      'search_knowledge',
    ]);
  });

  it('flags malformed argument JSON instead of throwing, so the backend can record it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: 'bad',
                    type: 'function',
                    function: { name: 'get_order_details', arguments: '{not-json' },
                  },
                ],
              },
              finish_reason: 'tool_calls',
            },
          ],
          usage: {},
        }),
      ),
    );

    const result = await makeNvidia().chatWithTools({
      task: 'ticket_triage',
      messages: [{ role: 'user', content: 'investigate' }],
      tools,
    });
    expect(result.toolCalls[0]?.parseError).toMatch(/not valid JSON/);
    expect(result.toolCalls[0]?.arguments).toEqual({});
  });

  it('returns final text content when the model stops calling tools', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
        }),
      ),
    );
    const result = await makeNvidia().chatWithTools({
      task: 'ticket_triage',
      messages: [{ role: 'user', content: 'investigate' }],
      tools,
    });
    expect(result.content).toBe('{"ok":true}');
    expect(result.toolCalls).toEqual([]);
    expect(result.usage.totalTokens).toBe(5);
  });

  it('maps malformed (non-JSON) provider bodies to AI_OUTPUT_INVALID', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('this is not json', { status: 200 })),
    );
    await expect(
      makeNvidia().generateText({ task: 'ticket_summary', system: 's', prompt: 'p' }),
    ).rejects.toMatchObject({ code: 'AI_OUTPUT_INVALID' });
  });

  it('maps rate limits to PROVIDER_RATE_LIMITED and honours Retry-After', async () => {
    const fetchMock = vi.fn(
      async () => new Response('slow down', { status: 429, headers: { 'retry-after': '0' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      makeNvidia({ maxRetries: 1 }).generateText({
        task: 'ticket_summary',
        system: 's',
        prompt: 'p',
      }),
    ).rejects.toMatchObject({ code: 'PROVIDER_RATE_LIMITED', status: 429, retryable: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry non-retryable provider rejections', async () => {
    const fetchMock = vi.fn(async () => new Response('bad request', { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      makeNvidia({ maxRetries: 3 }).generateText({
        task: 'ticket_summary',
        system: 's',
        prompt: 'p',
      }),
    ).rejects.toBeInstanceOf(ProviderError);
    await expect(
      makeNvidia({ maxRetries: 0 }).generateText({
        task: 'ticket_summary',
        system: 's',
        prompt: 'p',
      }),
    ).rejects.toMatchObject({ code: 'PROVIDER_REJECTED', status: 400 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('maps request timeouts to PROVIDER_TIMEOUT', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: unknown, init?: RequestInit) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('timed out', 'TimeoutError'));
          });
        });
      }),
    );
    await expect(
      makeNvidia({ timeoutMs: 20, maxRetries: 0 }).generateText({
        task: 'ticket_summary',
        system: 's',
        prompt: 'p',
      }),
    ).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT' });
  });

  it('retries a transient 500 once and then succeeds', async () => {
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1;
        if (calls === 1)
          return new Response('boom', { status: 500, headers: { 'retry-after': '0' } });
        return jsonResponse({
          choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }],
          usage: {},
        });
      }),
    );
    const result = await makeNvidia({ maxRetries: 1 }).generateText({
      task: 'ticket_summary',
      system: 's',
      prompt: 'p',
    });
    expect(result.text).toBe('hello');
    expect(calls).toBe(2);
  });
});

describe('mock tool provider (deterministic)', () => {
  it('selects order, shipment and knowledge tools in order, then answers', async () => {
    const provider = new MockAIProvider();
    const messages: ChatMessage[] = [{ role: 'user', content: 'investigate' }];
    const names: string[] = [];

    for (let round = 0; round < 6; round += 1) {
      const result = await provider.chatWithTools({
        task: 'ticket_triage',
        messages,
        tools,
        context: baseContext,
      });
      if (result.toolCalls.length === 0) {
        const parsed = triageResultSchema.parse(JSON.parse(result.content ?? '{}'));
        expect(parsed.recommendation.action).toBe('RESHIPMENT');
        expect(names).toEqual(['get_order_details', 'get_shipment_status', 'search_knowledge']);
        return;
      }
      const call = result.toolCalls[0]!;
      names.push(call.name);
      messages.push({ role: 'assistant', content: null, toolCalls: result.toolCalls });
      const payload =
        call.name === 'search_knowledge'
          ? {
              results: [
                {
                  title: 'Shipping & Delivery Policy',
                  chunkIndex: 1,
                  excerpt: 'Delayed VIP deliveries qualify for expedited reshipment review.',
                  score: 0.91,
                },
              ],
            }
          : { ok: true };
      messages.push({
        role: 'tool',
        toolCallId: call.id,
        name: call.name,
        content: JSON.stringify(payload),
      });
    }
    throw new Error('mock did not finish within six rounds');
  });

  it('honours an explicit tool script before the default order', async () => {
    const provider = new MockAIProvider('mock/nemotron-deterministic-v1', [
      { name: 'search_knowledge', arguments: { query: 'delivery delay policy', limit: 5 } },
    ]);
    const result = await provider.chatWithTools({
      task: 'ticket_triage',
      messages: [{ role: 'user', content: 'investigate' }],
      tools,
      context: baseContext,
    });
    expect(result.toolCalls[0]?.name).toBe('search_knowledge');
    expect(result.toolCalls[0]?.arguments).toEqual({ query: 'delivery delay policy', limit: 5 });
  });
});
