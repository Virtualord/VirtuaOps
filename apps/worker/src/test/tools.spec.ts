import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  createToolExecutor,
  type BusinessToolDefinition,
  type StoredToolRecord,
  type ToolRecordStore,
} from '../workflows/tools';

function memoryStore(initial: StoredToolRecord[] = []) {
  const records = new Map<string, StoredToolRecord & { key: string }>();
  initial.forEach((record, index) => {
    records.set(`existing-${index}`, { ...record, key: `seed-${index}` });
  });
  const created: Array<{ toolName: string; key: string }> = [];
  const store: ToolRecordStore = {
    async findByIdempotencyKey(_org, key) {
      for (const record of records.values()) {
        if (record.key === key) return record;
      }
      return null;
    },
    async create(input) {
      const id = `rec-${created.length + 1}`;
      created.push({ toolName: input.toolName, key: input.idempotencyKey });
      records.set(id, {
        id,
        key: input.idempotencyKey,
        status: 'PROPOSED',
        result: undefined,
      });
      return { id };
    },
    async update(id, data) {
      const record = records.get(id);
      if (record) {
        record.status = data.status;
        record.result = data.result;
      }
    },
  };
  return { store, records, created };
}

const ctx = { organizationId: 'org-1', runId: 'run-1', ticketId: 'ticket-1' };

function readTool(handler: BusinessToolDefinition['handler']): BusinessToolDefinition {
  return {
    name: 'get_order_details',
    description: 'read',
    schema: z.object({ orderNumber: z.string().min(3) }).strict(),
    requiresApproval: false,
    readOnly: true,
    handler,
  };
}

describe('business tool executor', () => {
  it('rejects unknown tools and records the failure', async () => {
    const { store, created } = memoryStore();
    const execute = createToolExecutor({ store, tools: [readTool(async () => ({}))] });
    const outcome = await execute(ctx, { id: 'c1', name: 'run_sql', arguments: {} });
    expect(outcome.ok).toBe(false);
    expect(outcome.status).toBe('FAILED');
    expect(outcome.error).toMatch(/Unknown tool/);
    expect(created).toHaveLength(1);
  });

  it('validates arguments with Zod before any handler runs', async () => {
    const handler = vi.fn(async () => ({ ok: true }));
    const { store } = memoryStore();
    const execute = createToolExecutor({ store, tools: [readTool(handler)] });
    const outcome = await execute(ctx, {
      id: 'c1',
      name: 'get_order_details',
      arguments: { orderNumber: 42, extra: 'nope' },
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toMatch(/Invalid arguments/);
    expect(handler).not.toHaveBeenCalled();
  });

  it('flags unparseable provider arguments as invalid without executing', async () => {
    const handler = vi.fn(async () => ({ ok: true }));
    const { store } = memoryStore();
    const execute = createToolExecutor({ store, tools: [readTool(handler)] });
    const outcome = await execute(ctx, {
      id: 'c1',
      name: 'get_order_details',
      arguments: {},
      parseError: 'Tool arguments were not valid JSON',
    });
    expect(outcome.ok).toBe(false);
    expect(handler).not.toHaveBeenCalled();
  });

  it('never executes sensitive tools; it records a PROPOSED approval-gated result', async () => {
    const handler = vi.fn(async () => ({ executed: true }));
    const sensitive: BusinessToolDefinition = {
      name: 'propose_refund',
      description: 'refund',
      schema: z.object({ amount: z.string() }).strict(),
      requiresApproval: true,
      readOnly: false,
      handler,
    };
    const { store, records } = memoryStore();
    const execute = createToolExecutor({ store, tools: [sensitive] });
    const outcome = await execute(ctx, {
      id: 'c1',
      name: 'propose_refund',
      arguments: { amount: '100.00' },
    });
    expect(handler).not.toHaveBeenCalled();
    expect(outcome.status).toBe('PROPOSED');
    expect(outcome.approvalRequired).toBe(true);
    expect(outcome.result).toMatchObject({ status: 'approval_required' });
    expect([...records.values()][0]?.status).toBe('PROPOSED');
  });

  it('passes the backend organization context to handlers, never model-supplied tenant ids', async () => {
    let seenOrg: string | undefined;
    const tool = readTool(async (handlerCtx) => {
      seenOrg = handlerCtx.organizationId;
      return { found: true };
    });
    const { store } = memoryStore();
    const execute = createToolExecutor({ store, tools: [tool] });
    const outcome = await execute(ctx, {
      id: 'c1',
      name: 'get_order_details',
      arguments: { orderNumber: 'NAR-1', organizationId: 'attacker-org' },
    });
    // Extra model-supplied fields are rejected by the strict schema.
    expect(outcome.ok).toBe(false);
    expect(seenOrg).toBeUndefined();

    const retry = await execute(ctx, {
      id: 'c2',
      name: 'get_order_details',
      arguments: { orderNumber: 'NAR-1' },
    });
    expect(retry.ok).toBe(true);
    expect(seenOrg).toBe('org-1');
  });

  it('times out slow handlers and records FAILED', async () => {
    const tool = readTool(
      () => new Promise((resolve) => setTimeout(() => resolve({ late: true }), 200)) as never,
    );
    const { store } = memoryStore();
    const execute = createToolExecutor({ store, tools: [tool], timeoutMs: 20, maxReadRetries: 0 });
    const outcome = await execute(ctx, {
      id: 'c1',
      name: 'get_order_details',
      arguments: { orderNumber: 'NAR-1' },
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toMatch(/timed out/);
  });

  it('returns cached results for repeated identical calls without re-executing', async () => {
    const handler = vi.fn(async () => ({ fresh: true }));
    const { store, created } = memoryStore();
    const execute = createToolExecutor({ store, tools: [readTool(handler)] });
    const call = { id: 'c1', name: 'get_order_details', arguments: { orderNumber: 'NAR-1' } };
    const first = await execute(ctx, call);
    const second = await execute(ctx, { ...call, id: 'c2' });
    expect(first.ok).toBe(true);
    expect(second.cached).toBe(true);
    expect(second.result).toEqual({ fresh: true });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(created).toHaveLength(1);
  });
});
