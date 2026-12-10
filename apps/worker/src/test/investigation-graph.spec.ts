import { describe, expect, it, vi } from 'vitest';
import { MockAIProvider, type TriageContext } from '@virtuaops/ai';
import { PrismaCheckpointSaver, InMemoryCheckpointStore } from '../workflows/checkpointer';
import {
  buildInvestigationGraph,
  resumeInvestigationGraph,
  runInvestigationGraph,
  type InvestigationGraphDeps,
} from '../workflows/investigation-graph';
import type { LoadedTicketContext } from '../workflows/context';
import type { ToolExecutionOutcome } from '../workflows/tools';

function loadedContext(overrides: Partial<TriageContext> = {}): LoadedTicketContext {
  const base: TriageContext = {
    organization: { name: 'Narmada Home & Living', approvalThreshold: '5000.00', currency: 'INR' },
    ticket: {
      number: 1006,
      subject: 'Refund for returned cushion covers',
      description: 'My return was received. Where is my refund?',
      category: 'REFUND_REQUEST',
      priority: 'HIGH',
      createdAt: new Date('2026-12-05T10:00:00Z').toISOString(),
      messages: [
        {
          authorType: 'CUSTOMER',
          body: 'The return arrived last week. Please refund me.',
          createdAt: new Date('2026-12-05T10:00:00Z').toISOString(),
        },
      ],
    },
    customer: { name: 'Meenal Bansal', email: 'meenal@example.com', status: 'ACTIVE', tags: [] },
    order: {
      orderNumber: 'NAR-1093',
      status: 'DELIVERED',
      total: '13798.00',
      currency: 'INR',
      placedAt: new Date('2026-12-01T10:00:00Z').toISOString(),
      items: [{ name: 'Cushion Cover', sku: 'NAR-CUSH-01', quantity: 1, unitPrice: '13798.00' }],
      shippingAddress: { city: 'Bhopal' },
      notes: null,
    },
    shipment: null,
    knowledge: [],
  };
  return {
    ...base,
    ...overrides,
    ticketId: 'ticket-1',
    ticketStatus: 'OPEN',
    assigneeId: null,
    orderId: 'order-1',
  } as LoadedTicketContext;
}

interface Harness {
  deps: InvestigationGraphDeps;
  ensureApproval: ReturnType<typeof vi.fn>;
  executeToolCall: ReturnType<typeof vi.fn>;
  provider: MockAIProvider;
  approvalCreations: () => number;
}

interface SharedApproval {
  creations: number;
}

function makeDeps(
  store: InMemoryCheckpointStore,
  context: LoadedTicketContext,
  sharedApproval: SharedApproval = { creations: 0 },
): Harness {
  const provider = new MockAIProvider();
  const ensureApproval = vi.fn(async () => {
    const created = sharedApproval.creations === 0;
    if (created) sharedApproval.creations += 1;
    return { id: 'approval-1', status: 'PENDING', created };
  });
  const executeToolCall = vi.fn(
    async (_ctx: unknown, call: { id: string; name: string }): Promise<ToolExecutionOutcome> => ({
      toolName: call.name,
      callId: call.id,
      ok: true,
      status: 'EXECUTED',
      approvalRequired: false,
      result:
        call.name === 'search_knowledge'
          ? {
              results: [
                {
                  title: 'Returns & Refunds Policy',
                  chunkIndex: 2,
                  excerpt: 'Refunds above the threshold require manager approval.',
                  score: 0.88,
                },
              ],
            }
          : { found: true },
      latencyMs: 2,
    }),
  );

  const deps: InvestigationGraphDeps = {
    loadTicketContext: async () => ({ context, query: 'refund policy' }),
    executeToolCall: executeToolCall as never,
    provider,
    ensureApproval: ensureApproval as never,
    checkpointer: new PrismaCheckpointSaver(store),
    toolLoopConfig: { maxRounds: 6, maxToolCalls: 10, turnTimeoutMs: 5_000 },
    checkpoint: async () => undefined,
  };
  return {
    deps,
    ensureApproval,
    executeToolCall,
    provider,
    approvalCreations: () => sharedApproval.creations,
  };
}

const input = {
  organizationId: 'org-1',
  ticketId: 'ticket-1',
  runId: 'run-1',
  threadId: 'thread-run-1',
};

describe('durable investigation graph', () => {
  it('interrupts for approval, then resumes the same thread after a simulated restart', async () => {
    const store = new InMemoryCheckpointStore();
    const first = makeDeps(store, loadedContext());

    const firstRun = await runInvestigationGraph(input, first.deps);
    expect(firstRun.status).toBe('interrupted');
    if (firstRun.status === 'interrupted') {
      expect(firstRun.interrupt.approvalId).toBe('approval-1');
      expect(firstRun.interrupt.action).toBe('REFUND');
      expect(firstRun.triage?.recommendation.action).toBe('REFUND');
      expect(firstRun.toolRecords.map((record) => record.toolName)).toContain('search_knowledge');
    }
    expect(first.approvalCreations()).toBe(1);
    const providerCallsAfterInterrupt = first.executeToolCall.mock.calls.length;
    expect(providerCallsAfterInterrupt).toBeGreaterThan(0);

    // Simulate a worker restart: brand-new deps and saver instance over the
    // same durable store, resumed with the database decision.
    const restarted = makeDeps(store, loadedContext(), { creations: first.approvalCreations() });
    const resumed = await resumeInvestigationGraph(
      input,
      { approvalId: 'approval-1', status: 'EXECUTED' },
      restarted.deps,
    );
    expect(resumed.status).toBe('completed');
    if (resumed.status === 'completed') {
      expect(resumed.approvalOutcome).toBe('EXECUTED');
      expect(resumed.triage.recommendation.action).toBe('REFUND');
      expect(resumed.context.knowledge[0]?.title).toBe('Returns & Refunds Policy');
    }
    // Node replay after resume re-asks for the approval but must not create
    // a second one, and must not re-run the tool loop.
    expect(restarted.approvalCreations()).toBe(1);
    expect(restarted.executeToolCall).not.toHaveBeenCalled();

    // Duplicate resume is a no-op: completed threads replay nothing.
    const duplicate = await resumeInvestigationGraph(
      input,
      { approvalId: 'approval-1', status: 'EXECUTED' },
      restarted.deps,
    );
    expect(duplicate.status).toBe('completed');
    if (duplicate.status === 'completed') {
      expect(duplicate.alreadyCompleted).toBe(true);
    }
    expect(restarted.executeToolCall).not.toHaveBeenCalled();
  });

  it('completes without an approval for informational tickets', async () => {
    const store = new InMemoryCheckpointStore();
    const context = loadedContext({
      ticket: {
        number: 1007,
        subject: 'What material is the shell?',
        description: 'Is the Alpine shell breathable?',
        category: 'PRODUCT_QUESTION',
        priority: 'LOW',
        createdAt: new Date('2026-12-05T10:00:00Z').toISOString(),
        messages: [],
      },
      order: null,
      shipment: null,
    });
    const harness = makeDeps(store, context);
    const result = await runInvestigationGraph(
      { ...input, threadId: 'thread-run-2', runId: 'run-2' },
      harness.deps,
    );
    expect(result.status).toBe('completed');
    expect(harness.ensureApproval).not.toHaveBeenCalled();
    if (result.status === 'completed') {
      expect(result.approvalId).toBeUndefined();
    }
  });

  it('builds a graph whose state history is readable from the checkpointer', async () => {
    const store = new InMemoryCheckpointStore();
    const harness = makeDeps(store, loadedContext());
    const graph = buildInvestigationGraph(harness.deps);
    await graph.invoke(
      {
        organizationId: input.organizationId,
        ticketId: input.ticketId,
        runId: input.runId,
        threadId: input.threadId,
      },
      {
        configurable: {
          thread_id: input.threadId,
          organization_id: input.organizationId,
          run_id: input.runId,
        },
      },
    );
    const history: string[] = [];
    for await (const tuple of graph.getStateHistory({
      configurable: {
        thread_id: input.threadId,
        organization_id: input.organizationId,
        run_id: input.runId,
      },
    })) {
      history.push(String(tuple.config.configurable?.checkpoint_id));
    }
    expect(history.length).toBeGreaterThan(1);
    const rows = await store.listByThread(input.threadId);
    const checkpointRows = rows.filter(
      (row) => (row.state as { kind?: string } | null)?.kind === 'langgraph-checkpoint',
    );
    expect(checkpointRows.length).toBe(history.length);
  });
});
