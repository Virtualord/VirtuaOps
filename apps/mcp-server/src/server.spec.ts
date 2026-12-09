import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult, ReadResourceResult } from '@modelcontextprotocol/sdk/types.js';
import { createVirtuaOpsServer, type McpServerOptions, type WorkspaceApi } from './server';

const ticketFixture = {
  id: 'ticket-1',
  number: 1032,
  subject: 'Where is my order?',
  status: 'OPEN',
  priority: 'HIGH',
  category: 'DELIVERY_ISSUE',
  version: 4,
  customer: { id: 'customer-1', name: 'Meenal Bansal', email: 'meenal@example.com' },
  assignee: { id: 'user-1', name: 'Rohan Verma' },
  order: { id: 'order-1', orderNumber: 'NAR-1093', status: 'SHIPPED' },
  slaDueAt: '2026-12-08T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
  _count: { messages: 3, approvals: 1 },
  aiRuns: [{ id: 'run-1', status: 'WAITING_FOR_APPROVAL', currentStep: 'propose_action' }],
};

function fakeApi() {
  const api = {
    getWorkspace: vi.fn(async () => ({
      user: { id: 'user-1', name: 'Rohan Verma', email: 'demo@virtuaops.ai' },
      organization: {
        id: 'org-1',
        name: 'Narmada Home & Living',
        slug: 'narmada-home-living',
        role: 'OWNER',
      },
      detail: { role: 'OWNER', permissions: ['tickets:read', 'tickets:write'] },
    })),
    requestData: vi.fn(async (path: string) => {
      if (path.startsWith('/tickets/')) return ticketFixture;
      if (path.startsWith('/approvals/')) return { id: 'approval-1', status: 'PENDING' };
      return {};
    }),
    requestList: vi.fn(async () => ({
      data: [ticketFixture],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    })),
    postData: vi.fn(async (): Promise<Record<string, unknown>> => ({ id: 'created-1' })),
  };
  return api;
}

type FakeApi = ReturnType<typeof fakeApi>;

const open: Array<() => Promise<void>> = [];

async function connect(fake: FakeApi, options: McpServerOptions = {}) {
  const server = createVirtuaOpsServer(fake as unknown as WorkspaceApi, options);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'virtuaops-tests', version: '0.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  open.push(async () => {
    await client.close();
    await server.close();
  });
  return client;
}

function firstText(result: CallToolResult | ReadResourceResult): string {
  const contents = (result as ReadResourceResult).contents;
  if ('contents' in result && Array.isArray(contents)) {
    const entry = contents[0];
    if (!entry || !('text' in entry)) throw new Error('Expected a text resource');
    return entry.text;
  }
  const content = (result as CallToolResult).content;
  const entry = content.find((item) => item.type === 'text');
  if (!entry || entry.type !== 'text') throw new Error('Expected a text result');
  return entry.text;
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((close) => close()));
});

describe('VirtuaOps MCP server', () => {
  it('exposes the operational tool surface without approval decisions', async () => {
    const client = await connect(fakeApi());
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name).sort();

    expect(names).toEqual(
      [
        'add_ticket_message',
        'create_customer',
        'create_ticket',
        'get_ai_run',
        'get_analytics_overview',
        'get_approval',
        'get_customer',
        'get_order',
        'get_ticket',
        'get_workspace_context',
        'investigate_ticket',
        'list_ai_runs',
        'list_approvals',
        'list_orders',
        'list_tickets',
        'search_customers',
        'search_knowledge',
        'update_ticket_status',
      ].sort(),
    );
    expect(names.some((name) => /approve|reject|decide/.test(name))).toBe(false);

    const writeTools = tools.filter((tool) => tool.annotations?.readOnlyHint === false);
    expect(writeTools.map((tool) => tool.name).sort()).toEqual([
      'add_ticket_message',
      'create_customer',
      'create_ticket',
      'investigate_ticket',
      'update_ticket_status',
    ]);
  });

  it('lists tickets with filters and a compact summary', async () => {
    const fake = fakeApi();
    const client = await connect(fake);

    const result = (await client.callTool({
      name: 'list_tickets',
      arguments: { status: 'OPEN', priority: 'HIGH', search: 'order', page: 2 },
    })) as CallToolResult;

    expect(fake.requestList).toHaveBeenCalledWith(
      '/tickets',
      expect.objectContaining({
        query: expect.objectContaining({
          status: 'OPEN',
          priority: 'HIGH',
          search: 'order',
          page: 2,
          pageSize: 20,
        }),
      }),
    );

    const payload = JSON.parse(firstText(result)) as {
      pagination: { total: number };
      tickets: Array<Record<string, unknown>>;
    };
    expect(payload.pagination.total).toBe(1);
    expect(payload.tickets[0]).toMatchObject({
      id: 'ticket-1',
      number: 1032,
      assignee: 'Rohan Verma',
      messages: 3,
      latestRun: { id: 'run-1', status: 'WAITING_FOR_APPROVAL' },
    });
  });

  it('returns workspace context with the member role and permissions', async () => {
    const client = await connect(fakeApi());
    const result = (await client.callTool({
      name: 'get_workspace_context',
      arguments: {},
    })) as CallToolResult;
    const payload = JSON.parse(firstText(result)) as {
      user: { email: string };
      detail: { role: string; permissions: string[] };
    };
    expect(payload.user.email).toBe('demo@virtuaops.ai');
    expect(payload.detail.role).toBe('OWNER');
    expect(payload.detail.permissions).toContain('tickets:write');
  });

  it('blocks write tools when the deployment is read-only', async () => {
    const fake = fakeApi();
    const client = await connect(fake, { allowWrites: false });

    const result = (await client.callTool({
      name: 'create_customer',
      arguments: { name: 'Meenal Bansal', email: 'meenal@example.com' },
    })) as CallToolResult;

    expect(result.isError).toBe(true);
    expect(firstText(result)).toContain('read-only');
    expect(fake.postData).not.toHaveBeenCalled();
  });

  it('reads the current ticket version before a status transition', async () => {
    const fake = fakeApi();
    fake.postData.mockResolvedValueOnce({ id: 'ticket-1', status: 'RESOLVED', version: 5 });
    const client = await connect(fake);

    const result = (await client.callTool({
      name: 'update_ticket_status',
      arguments: { ticketId: 'ticket-1', status: 'RESOLVED', note: 'Reshipment confirmed' },
    })) as CallToolResult;

    expect(fake.requestData).toHaveBeenCalledWith('/tickets/ticket-1');
    expect(fake.postData).toHaveBeenCalledWith('/tickets/ticket-1/status', {
      status: 'RESOLVED',
      note: 'Reshipment confirmed',
      version: 4,
    });
    expect(JSON.parse(firstText(result))).toMatchObject({ status: 'RESOLVED', version: 5 });
  });

  it('sends an explicit version without refetching the ticket', async () => {
    const fake = fakeApi();
    const client = await connect(fake);

    await client.callTool({
      name: 'update_ticket_status',
      arguments: { ticketId: 'ticket-1', status: 'RESOLVED', version: 9 },
    });

    expect(fake.requestData).not.toHaveBeenCalled();
    expect(fake.postData).toHaveBeenCalledWith('/tickets/ticket-1/status', {
      status: 'RESOLVED',
      note: undefined,
      version: 9,
    });
  });

  it('serves ticket and approval resources as JSON', async () => {
    const fake = fakeApi();
    const client = await connect(fake);

    const ticket = (await client.readResource({
      uri: 'virtuaops://tickets/ticket-1',
    })) as ReadResourceResult;
    const ticketPayload = JSON.parse(firstText(ticket)) as { id: string; number: number };
    expect(ticketPayload).toMatchObject({ id: 'ticket-1', number: 1032 });

    await client.readResource({ uri: 'virtuaops://approvals/approval-1' });
    expect(fake.requestData).toHaveBeenCalledWith('/approvals/approval-1');
  });

  it('provides a triage prompt that stops before consequential actions', async () => {
    const client = await connect(fakeApi());
    const prompt = await client.getPrompt({
      name: 'triage_ticket',
      arguments: { ticketId: 'ticket-1' },
    });

    const message = prompt.messages[0];
    expect(message?.role).toBe('user');
    expect(message?.content.type).toBe('text');
    const text = message?.content.type === 'text' ? message.content.text : '';
    expect(text).toContain('get_ticket');
    expect(text).toContain('search_knowledge');
    expect(text).toContain('human must approve');
  });

  it('turns API failures into tool errors instead of crashing the server', async () => {
    const fake = fakeApi();
    fake.requestList.mockRejectedValueOnce(new Error('Ticket service unavailable'));
    const client = await connect(fake);

    const result = (await client.callTool({
      name: 'list_tickets',
      arguments: {},
    })) as CallToolResult;

    expect(result.isError).toBe(true);
    expect(firstText(result)).toContain('VirtuaOps error: Ticket service unavailable');

    // The server is still responsive after a failed tool call.
    const next = (await client.callTool({
      name: 'get_workspace_context',
      arguments: {},
    })) as CallToolResult;
    expect(next.isError).toBeFalsy();
  });
});
