import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, ReadResourceResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import {
  CUSTOMER_STATUSES,
  ORDER_STATUSES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from '@virtuaops/shared';
import type { ApiList, RequestOptions, SessionPayload } from './api-client';

export interface WorkspaceApi {
  getWorkspace(): Promise<{
    user: SessionPayload['user'];
    organization: SessionPayload['organizations'][number];
    detail: Record<string, unknown>;
  }>;
  requestData<T>(path: string, options?: RequestOptions): Promise<T>;
  requestList<T>(path: string, options?: RequestOptions): Promise<ApiList<T>>;
  postData<T>(path: string, body: unknown, options?: RequestOptions): Promise<T>;
}

export interface McpServerOptions {
  allowWrites?: boolean;
  organizationName?: string;
}

interface TicketRecord {
  id: string;
  number: number;
  subject: string;
  status: string;
  priority: string;
  category: string;
  version?: number;
  createdAt?: string;
  updatedAt?: string;
  slaDueAt?: string | null;
  customer?: { id?: string; name?: string; email?: string };
  assignee?: { id?: string; name?: string } | null;
  order?: { id?: string; orderNumber?: string; status?: string } | null;
  _count?: { messages?: number; approvals?: number };
  aiRuns?: Array<{ id: string; status: string; currentStep?: string | null; createdAt?: string }>;
}

interface CustomerRecord {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  company?: string | null;
  status?: string;
  tags?: string[];
  createdAt?: string;
  _count?: { orders?: number; tickets?: number };
}

interface OrderRecord {
  id: string;
  orderNumber: string;
  status: string;
  totalCents: number;
  currency: string;
  placedAt?: string;
  customer?: { id?: string; name?: string; email?: string };
  _count?: { items?: number; shipments?: number; tickets?: number };
}

interface ApprovalRecord {
  id: string;
  title: string;
  type: string;
  status: string;
  risk: string;
  description?: string | null;
  proposedAction?: Record<string, unknown>;
  requestedAt?: string;
  expiresAt?: string | null;
  ticket?: { id?: string; number?: number; subject?: string; customer?: { name?: string } };
  run?: { id?: string; status?: string; model?: string } | null;
}

interface AIRunListRecord {
  id: string;
  status: string;
  currentStep?: string | null;
  model: string;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt?: string;
  error?: string | null;
  ticket?: { id?: string; number?: number; subject?: string; customer?: { name?: string } };
  approvals?: Array<{ id: string; status: string; type: string; title: string }>;
  _count?: { toolExecutions?: number; checkpoints?: number };
}

interface KnowledgeSearchRecord {
  id: string;
  documentId: string;
  title: string;
  fileName: string;
  chunkIndex: number;
  excerpt: string;
  score: number;
  metadata?: Record<string, unknown>;
}

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, openWorldHint: false, destructiveHint: false } as const;

function textResult(value: unknown): CallToolResult {
  return {
    content: [
      {
        type: 'text',
        text: typeof value === 'string' ? value : JSON.stringify(value, null, 2),
      },
    ],
  };
}

function errorResult(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : 'The VirtuaOps request failed';
  return {
    isError: true,
    content: [{ type: 'text', text: `VirtuaOps error: ${message}` }],
  };
}

function summarizeTicket(ticket: TicketRecord) {
  return {
    id: ticket.id,
    number: ticket.number,
    subject: ticket.subject,
    status: ticket.status,
    priority: ticket.priority,
    category: ticket.category,
    customer: ticket.customer
      ? { id: ticket.customer.id, name: ticket.customer.name, email: ticket.customer.email }
      : null,
    assignee: ticket.assignee?.name ?? 'Unassigned',
    order: ticket.order
      ? { id: ticket.order.id, orderNumber: ticket.order.orderNumber, status: ticket.order.status }
      : null,
    slaDueAt: ticket.slaDueAt ?? null,
    updatedAt: ticket.updatedAt ?? null,
    messages: ticket._count?.messages ?? null,
    latestRun: ticket.aiRuns?.[0]
      ? {
          id: ticket.aiRuns[0].id,
          status: ticket.aiRuns[0].status,
          step: ticket.aiRuns[0].currentStep ?? null,
        }
      : null,
  };
}

function summarizeCustomer(customer: CustomerRecord) {
  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    company: customer.company ?? null,
    phone: customer.phone ?? null,
    status: customer.status ?? null,
    tags: customer.tags ?? [],
    orders: customer._count?.orders ?? null,
    tickets: customer._count?.tickets ?? null,
  };
}

function summarizeOrder(order: OrderRecord) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    totalCents: order.totalCents,
    currency: order.currency,
    placedAt: order.placedAt ?? null,
    customer: order.customer
      ? { id: order.customer.id, name: order.customer.name, email: order.customer.email }
      : null,
    items: order._count?.items ?? null,
    shipments: order._count?.shipments ?? null,
    tickets: order._count?.tickets ?? null,
  };
}

function summarizeApproval(approval: ApprovalRecord) {
  return {
    id: approval.id,
    title: approval.title,
    type: approval.type,
    status: approval.status,
    risk: approval.risk,
    requestedAt: approval.requestedAt ?? null,
    expiresAt: approval.expiresAt ?? null,
    ticket: approval.ticket
      ? {
          id: approval.ticket.id,
          number: approval.ticket.number,
          subject: approval.ticket.subject,
          customer: approval.ticket.customer?.name ?? null,
        }
      : null,
    proposedAction: approval.proposedAction ?? null,
  };
}

function summarizeRun(run: AIRunListRecord) {
  return {
    id: run.id,
    status: run.status,
    currentStep: run.currentStep ?? null,
    model: run.model,
    error: run.error ?? null,
    ticket: run.ticket
      ? {
          id: run.ticket.id,
          number: run.ticket.number,
          subject: run.ticket.subject,
          customer: run.ticket.customer?.name ?? null,
        }
      : null,
    approvals: run.approvals ?? [],
    toolExecutions: run._count?.toolExecutions ?? null,
    checkpoints: run._count?.checkpoints ?? null,
    startedAt: run.startedAt ?? null,
    completedAt: run.completedAt ?? null,
    createdAt: run.createdAt ?? null,
  };
}

const paginationShape = {
  page: z.coerce.number().int().min(1).default(1).describe('Page number, starting at 1'),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .default(20)
    .describe('Results per page, maximum 50'),
} as const;

/**
 * Builds the MCP surface. Every tool reaches VirtuaOps through the public
 * authenticated API using the caller's real membership and permissions.
 * Approval decisions are deliberately excluded: those stay a human-only UI
 * action so an autonomous client cannot approve its own proposal.
 */
export function createVirtuaOpsServer(
  api: WorkspaceApi,
  options: McpServerOptions = {},
): McpServer {
  const allowWrites = options.allowWrites ?? true;
  const server = new McpServer(
    { name: 'virtuaops', version: '0.1.0' },
    {
      instructions: [
        'VirtuaOps is an AI business-operations and customer-support platform.',
        'All data is scoped to the organization of the authenticated member.',
        'Start with get_workspace_context, then use list/get tools before writing.',
        'Every proposal that has a consequential external effect requires a human approval in the web UI.',
        'You cannot approve or reject actions through MCP, and you must not claim that an external refund, payment or carrier action occurred.',
        options.organizationName ? `Active organization: ${options.organizationName}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
    },
  );

  const requireWriteAccess = (): void => {
    if (!allowWrites) {
      throw new Error(
        'This MCP server is configured read-only. Set MCP_ALLOW_WRITES=true to enable write tools.',
      );
    }
  };

  server.registerTool(
    'get_workspace_context',
    {
      title: 'Get workspace context',
      description:
        'Return the signed-in member, the active organization, role, permissions and high-level workspace counts. Call this first.',
      annotations: READ_ONLY,
    },
    async () => {
      try {
        const workspace = await api.getWorkspace();
        return textResult(workspace);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'list_tickets',
    {
      title: 'List support tickets',
      description:
        'List tickets in the active organization filtered by status, priority, category, free-text search or assignee.',
      inputSchema: {
        status: z.enum(TICKET_STATUSES).optional(),
        priority: z.enum(TICKET_PRIORITIES).optional(),
        category: z.enum(TICKET_CATEGORIES).optional(),
        search: z
          .string()
          .trim()
          .max(200)
          .optional()
          .describe('Subject, customer, order or number'),
        assigneeId: z
          .string()
          .trim()
          .max(64)
          .optional()
          .describe("A user id, 'me', or 'unassigned'"),
        ...paginationShape,
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const result = await api.requestList<TicketRecord>('/tickets', {
          query: {
            status: args.status,
            priority: args.priority,
            category: args.category,
            search: args.search,
            assigneeId: args.assigneeId,
            page: args.page,
            pageSize: args.pageSize,
          },
        });
        return textResult({
          pagination: result.meta,
          tickets: result.data.map(summarizeTicket),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_ticket',
    {
      title: 'Get ticket detail',
      description:
        'Return one ticket with its customer, order and shipments, full message thread (up to 300 messages), approvals and recent AI runs.',
      inputSchema: {
        ticketId: z.string().trim().min(1).describe('Ticket id from list_tickets'),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const ticket = await api.requestData<Record<string, unknown>>(
          `/tickets/${encodeURIComponent(args.ticketId)}`,
        );
        return textResult(ticket);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'search_customers',
    {
      title: 'Search customers',
      description:
        'Search customer records by name, email or company. Returns order and ticket counts.',
      inputSchema: {
        search: z.string().trim().max(200).optional(),
        status: z.enum(CUSTOMER_STATUSES).optional(),
        ...paginationShape,
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const result = await api.requestList<CustomerRecord>('/customers', {
          query: {
            search: args.search,
            status: args.status,
            page: args.page,
            pageSize: args.pageSize,
            sort: 'name',
            order: 'asc',
          },
        });
        return textResult({
          pagination: result.meta,
          customers: result.data.map(summarizeCustomer),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_customer',
    {
      title: 'Get customer detail',
      description:
        'Return one customer with relationship notes, lifetime value, recent orders and recent tickets.',
      inputSchema: {
        customerId: z.string().trim().min(1),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const customer = await api.requestData<Record<string, unknown>>(
          `/customers/${encodeURIComponent(args.customerId)}`,
        );
        return textResult(customer);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'list_orders',
    {
      title: 'List orders',
      description: 'List orders by status, customer or free-text order/customer search.',
      inputSchema: {
        search: z.string().trim().max(200).optional(),
        status: z.enum(ORDER_STATUSES).optional(),
        customerId: z.string().trim().max(64).optional(),
        ...paginationShape,
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const result = await api.requestList<OrderRecord>('/orders', {
          query: {
            search: args.search,
            status: args.status,
            customerId: args.customerId,
            page: args.page,
            pageSize: args.pageSize,
          },
        });
        return textResult({
          pagination: result.meta,
          orders: result.data.map(summarizeOrder),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_order',
    {
      title: 'Get order detail',
      description:
        'Return one order with line items, shipping address, shipment events and linked tickets.',
      inputSchema: {
        orderId: z.string().trim().min(1),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const order = await api.requestData<Record<string, unknown>>(
          `/orders/${encodeURIComponent(args.orderId)}`,
        );
        return textResult(order);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'list_approvals',
    {
      title: 'List approval requests',
      description:
        'List consequential actions proposed by AI investigations. Use get_approval for evidence. Approving or rejecting must be done by a human in the VirtuaOps web app; these tools cannot decide.',
      inputSchema: {
        status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'EXECUTED', 'FAILED']).optional(),
        search: z.string().trim().max(200).optional(),
        ...paginationShape,
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const result = await api.requestList<ApprovalRecord>('/approvals', {
          query: {
            status: args.status,
            search: args.search,
            page: args.page,
            pageSize: args.pageSize,
          },
        });
        return textResult({
          pagination: result.meta,
          approvals: result.data.map(summarizeApproval),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_approval',
    {
      title: 'Get approval detail',
      description:
        'Return the full proposed action, evidence, risk, decision history and linked AI run for an approval. Read-only.',
      inputSchema: {
        approvalId: z.string().trim().min(1),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const approval = await api.requestData<Record<string, unknown>>(
          `/approvals/${encodeURIComponent(args.approvalId)}`,
        );
        return textResult(approval);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'list_ai_runs',
    {
      title: 'List AI investigations',
      description:
        'List durable AI workflow runs with their current step, linked ticket, approvals and tool/checkpoint counts.',
      inputSchema: {
        status: z
          .enum(['QUEUED', 'RUNNING', 'WAITING_FOR_APPROVAL', 'COMPLETED', 'FAILED', 'CANCELLED'])
          .optional(),
        search: z.string().trim().max(200).optional(),
        ...paginationShape,
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const result = await api.requestList<AIRunListRecord>('/ai-runs', {
          query: {
            status: args.status,
            search: args.search,
            page: args.page,
            pageSize: args.pageSize,
          },
        });
        return textResult({
          pagination: result.meta,
          runs: result.data.map(summarizeRun),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_ai_run',
    {
      title: 'Get AI investigation ledger',
      description:
        'Return one AI run with observable stages (classification, retrieval, investigation, proposal, output), tool executions and durable checkpoints. Hidden model reasoning is never stored.',
      inputSchema: {
        runId: z.string().trim().min(1),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const run = await api.requestData<Record<string, unknown>>(
          `/ai-runs/${encodeURIComponent(args.runId)}`,
        );
        return textResult(run);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'search_knowledge',
    {
      title: 'Search policy knowledge',
      description:
        'Semantic search across ready policy documents in this organization. Returns source document, chunk index, excerpt and similarity score.',
      inputSchema: {
        query: z.string().trim().min(2).max(300).describe('Policy question or keywords'),
        limit: z.coerce.number().int().min(1).max(12).default(5),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const results = await api.requestData<KnowledgeSearchRecord[]>('/knowledge/search', {
          query: { q: args.query, limit: args.limit },
        });
        return textResult({
          query: args.query,
          results: results.map((result) => ({
            documentId: result.documentId,
            title: result.title,
            fileName: result.fileName,
            chunkIndex: result.chunkIndex,
            score: result.score,
            excerpt: result.excerpt,
          })),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_analytics_overview',
    {
      title: 'Get operational overview',
      description:
        'Return queue, SLA, AI acceptance, approval value and customer metrics for the active organization.',
      annotations: READ_ONLY,
    },
    async () => {
      try {
        const overview = await api.requestData<Record<string, unknown>>('/analytics/overview');
        return textResult(overview);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'create_customer',
    {
      title: 'Create customer',
      description:
        'Create a customer record in the active organization. Requires customers:write. Email must be unique in this organization.',
      inputSchema: {
        name: z.string().trim().min(2).max(120),
        email: z.email(),
        phone: z.string().trim().min(5).max(40).optional(),
        company: z.string().trim().max(120).optional(),
        status: z.enum(CUSTOMER_STATUSES).default('ACTIVE'),
        tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
      },
      annotations: WRITE,
    },
    async (args) => {
      try {
        requireWriteAccess();
        const customer = await api.postData<CustomerRecord>('/customers', args);
        return textResult(summarizeCustomer(customer));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'create_ticket',
    {
      title: 'Create ticket',
      description:
        'Create a support ticket for an existing customer. Requires tickets:write. If automatic AI investigations are enabled, a run is queued and its id is returned.',
      inputSchema: {
        customerId: z
          .string()
          .trim()
          .min(1)
          .describe('Use search_customers or create_customer first'),
        subject: z.string().trim().min(4).max(200),
        description: z.string().trim().min(10).max(10_000),
        priority: z.enum(TICKET_PRIORITIES).default('MEDIUM'),
        category: z.enum(TICKET_CATEGORIES).default('OTHER'),
        orderId: z.string().trim().min(1).optional(),
        channel: z.enum(['EMAIL', 'CHAT', 'PHONE', 'WEB']).default('EMAIL'),
      },
      annotations: WRITE,
    },
    async (args) => {
      try {
        requireWriteAccess();
        const ticket = await api.postData<Record<string, unknown>>('/tickets', args);
        return textResult(ticket);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'add_ticket_message',
    {
      title: 'Add ticket message',
      description:
        'Append a message to a ticket. Public messages are customer-visible in the conversation; internal notes are staff-only. Requires messages:write.',
      inputSchema: {
        ticketId: z.string().trim().min(1),
        body: z.string().trim().min(1).max(20_000),
        visibility: z.enum(['PUBLIC', 'INTERNAL']).default('PUBLIC'),
      },
      annotations: WRITE,
    },
    async (args) => {
      try {
        requireWriteAccess();
        const message = await api.postData<Record<string, unknown>>(
          `/tickets/${encodeURIComponent(args.ticketId)}/messages`,
          { body: args.body, visibility: args.visibility },
        );
        return textResult(message);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'update_ticket_status',
    {
      title: 'Change ticket status',
      description:
        'Move a ticket through a permitted status transition. Pass the version from get_ticket, or omit it to read the current version automatically. Requires tickets:write.',
      inputSchema: {
        ticketId: z.string().trim().min(1),
        status: z.enum(TICKET_STATUSES),
        note: z.string().trim().max(500).optional(),
        version: z.coerce.number().int().min(1).optional(),
      },
      annotations: WRITE,
    },
    async (args) => {
      try {
        requireWriteAccess();
        let version = args.version;
        if (version === undefined) {
          const ticket = await api.requestData<{ version?: number }>(
            `/tickets/${encodeURIComponent(args.ticketId)}`,
          );
          version = ticket.version;
        }
        if (!version) throw new Error('The ticket version could not be determined');
        const updated = await api.postData<Record<string, unknown>>(
          `/tickets/${encodeURIComponent(args.ticketId)}/status`,
          { status: args.status, note: args.note, version },
        );
        return textResult(updated);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'investigate_ticket',
    {
      title: 'Start AI investigation',
      description:
        'Queue a durable AI investigation for a ticket. Requires ai:run and a non-terminal ticket with no active run. This starts a workflow; it does not execute refunds or reshipments.',
      inputSchema: {
        ticketId: z.string().trim().min(1),
        force: z.boolean().default(false).describe('Reserved for reruns; currently passed through'),
      },
      annotations: WRITE,
    },
    async (args) => {
      try {
        requireWriteAccess();
        const run = await api.postData<Record<string, unknown>>(
          `/tickets/${encodeURIComponent(args.ticketId)}/investigate`,
          { force: args.force },
        );
        return textResult(run);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerResource(
    'ticket',
    new ResourceTemplate('virtuaops://tickets/{ticketId}', { list: undefined }),
    {
      title: 'VirtuaOps ticket',
      description: 'Ticket detail, thread, approvals and AI runs as JSON.',
      mimeType: 'application/json',
    },
    async (uri, variables): Promise<ReadResourceResult> => {
      const ticketId = String(variables.ticketId ?? '');
      if (!ticketId) throw new Error('ticketId is required');
      const ticket = await api.requestData<Record<string, unknown>>(
        `/tickets/${encodeURIComponent(ticketId)}`,
      );
      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: 'application/json',
            text: JSON.stringify(ticket, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    'approval',
    new ResourceTemplate('virtuaops://approvals/{approvalId}', { list: undefined }),
    {
      title: 'VirtuaOps approval',
      description: 'Proposed action, evidence and decision history as JSON. Read-only.',
      mimeType: 'application/json',
    },
    async (uri, variables): Promise<ReadResourceResult> => {
      const approvalId = String(variables.approvalId ?? '');
      if (!approvalId) throw new Error('approvalId is required');
      const approval = await api.requestData<Record<string, unknown>>(
        `/approvals/${encodeURIComponent(approvalId)}`,
      );
      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: 'application/json',
            text: JSON.stringify(approval, null, 2),
          },
        ],
      };
    },
  );

  server.registerPrompt(
    'triage_ticket',
    {
      title: 'Triage a support ticket',
      description:
        'A safe investigation brief: gather ticket evidence, cite policy, propose next steps and stop before any consequential action.',
      argsSchema: {
        ticketId: z.string().trim().min(1).describe('Ticket id to triage'),
      },
    },
    (args) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Triage VirtuaOps ticket ${args.ticketId}.`,
              '1. Call get_ticket for the full context.',
              '2. Use search_knowledge to find the policies that apply.',
              '3. Check linked approvals with list_approvals if the situation looks consequential.',
              '4. Summarize: customer impact, evidence, applicable policy, recommended action and residual risk.',
              '5. If the action has an external effect (refund, reshipment, payment, outbound customer promise), say that a human must approve it in VirtuaOps. Do not claim the action was executed.',
            ].join('\n'),
          },
        },
      ],
    }),
  );

  return server;
}
