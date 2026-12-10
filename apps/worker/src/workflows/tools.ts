import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  stableStringify,
  toolDefinitionFromZod,
  type ToolCall,
  type ToolDefinition,
} from '@virtuaops/ai';
import { prisma, type Prisma } from '@virtuaops/database';
import { recordToolCall, withSpan } from '@virtuaops/observability';
import { logger } from '../logger';
import { retrieveKnowledge } from './context';

export interface BusinessToolContext {
  organizationId: string;
  runId: string;
  ticketId: string;
}

export type BusinessToolHandler = (ctx: BusinessToolContext, args: never) => Promise<unknown>;

export interface BusinessToolDefinition {
  name: string;
  description: string;
  schema: z.ZodTypeAny;
  /** Sensitive tools are recorded as proposals and never executed here. */
  requiresApproval: boolean;
  readOnly: boolean;
  handler: BusinessToolHandler;
}

const orderNumberSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().min(3).max(64));

const moneySchema = z.string().regex(/^\d+(\.\d{1,2})?$/, 'Expected a decimal amount string');

async function resolveOrder(ctx: BusinessToolContext, orderNumber: string | undefined) {
  const include = {
    items: true,
    shipments: { orderBy: { createdAt: 'desc' as const }, take: 1 },
  };
  if (orderNumber) {
    return prisma.order.findFirst({
      where: { organizationId: ctx.organizationId, orderNumber },
      include,
    });
  }
  const ticket = await prisma.ticket.findFirst({
    where: { id: ctx.ticketId, organizationId: ctx.organizationId, deletedAt: null },
    include: { order: { include } },
  });
  return ticket?.order ?? null;
}

function orderPayload(order: NonNullable<Awaited<ReturnType<typeof resolveOrder>>>): unknown {
  return {
    found: true,
    orderNumber: order.orderNumber,
    status: order.status,
    total: order.total.toString(),
    currency: order.currency,
    placedAt: order.placedAt.toISOString(),
    items: order.items.map((item) => ({
      name: item.nameSnapshot,
      sku: item.skuSnapshot,
      quantity: item.quantity,
      unitPrice: item.unitPrice.toString(),
    })),
    shippingAddress: order.shippingAddress,
    notes: order.notes,
  };
}

function shipmentEventSummary(event: unknown): Record<string, string> {
  if (!event || typeof event !== 'object') return { label: String(event) };
  const record = event as Record<string, unknown>;
  const summary: Record<string, string> = {};
  for (const key of ['at', 'label', 'location', 'status']) {
    const value = record[key];
    if (typeof value === 'string' || typeof value === 'number') summary[key] = String(value);
  }
  return summary;
}

export const BUSINESS_TOOLS: BusinessToolDefinition[] = [
  {
    name: 'get_order_details',
    description:
      'Fetch the full details of an order in the current organization by order number. Omit orderNumber to use the order linked to the current ticket.',
    schema: z.object({ orderNumber: orderNumberSchema.optional() }).strict(),
    requiresApproval: false,
    readOnly: true,
    handler: async (ctx, args: { orderNumber?: string }) => {
      const order = await resolveOrder(ctx, args.orderNumber);
      if (!order) {
        return {
          found: false,
          orderNumber: args.orderNumber ?? null,
          message: 'No matching order exists in this organization.',
        };
      }
      return orderPayload(order);
    },
  },
  {
    name: 'get_shipment_status',
    description:
      'Fetch the latest carrier shipment status for an order in the current organization. Omit both arguments to use the current ticket order.',
    schema: z
      .object({
        orderNumber: orderNumberSchema.optional(),
        trackingNumber: z.string().trim().min(3).max(64).optional(),
      })
      .strict(),
    requiresApproval: false,
    readOnly: true,
    handler: async (ctx, args: { orderNumber?: string; trackingNumber?: string }) => {
      if (args.trackingNumber) {
        const shipment = await prisma.shipment.findFirst({
          where: { organizationId: ctx.organizationId, trackingNumber: args.trackingNumber },
          include: { order: { select: { orderNumber: true } } },
        });
        if (!shipment) {
          return {
            found: false,
            message: 'No shipment with that tracking number exists in this organization.',
          };
        }
        return {
          found: true,
          orderNumber: shipment.order.orderNumber,
          carrier: shipment.carrier,
          trackingNumber: shipment.trackingNumber,
          status: shipment.status,
          estimatedDeliveryAt: shipment.estimatedDeliveryAt?.toISOString() ?? null,
          lastLocation: shipment.lastLocation,
          latestEvents: Array.isArray(shipment.events)
            ? shipment.events.slice(-5).map(shipmentEventSummary)
            : [],
        };
      }
      const order = await resolveOrder(ctx, args.orderNumber);
      const shipment = order?.shipments[0] ?? null;
      if (!order || !shipment) {
        return {
          found: false,
          message: 'No shipment is linked to this order in this organization.',
        };
      }
      return {
        found: true,
        orderNumber: order.orderNumber,
        carrier: shipment.carrier,
        trackingNumber: shipment.trackingNumber,
        status: shipment.status,
        estimatedDeliveryAt: shipment.estimatedDeliveryAt?.toISOString() ?? null,
        lastLocation: shipment.lastLocation,
        latestEvents: Array.isArray(shipment.events)
          ? shipment.events.slice(-5).map(shipmentEventSummary)
          : [],
      };
    },
  },
  {
    name: 'search_knowledge',
    description:
      'Search this organization knowledge base for policy excerpts relevant to a query. Returns titled excerpts with chunk indexes and relevance scores.',
    schema: z
      .object({
        query: z.string().trim().min(3).max(500),
        limit: z.number().int().min(1).max(10).default(5),
      })
      .strict(),
    requiresApproval: false,
    readOnly: true,
    handler: async (ctx, args: { query: string; limit: number }) => {
      const results = await retrieveKnowledge(ctx.organizationId, args.query, args.limit);
      return { results };
    },
  },
  {
    name: 'propose_refund',
    description:
      'Propose a refund for human approval. This never executes a payment: it records the proposal so a manager can approve or reject it.',
    schema: z
      .object({
        amount: moneySchema,
        currency: z.string().trim().length(3).default('INR'),
        reason: z.string().trim().min(10).max(500),
      })
      .strict(),
    requiresApproval: true,
    readOnly: false,
    handler: async () => {
      throw new Error(
        'propose_refund requires human approval and is never executed by the tool loop',
      );
    },
  },
  {
    name: 'propose_reshipment',
    description:
      'Propose a priority reshipment for human approval. This never dispatches a parcel: it records the proposal so a manager can approve or reject it.',
    schema: z
      .object({
        orderNumber: orderNumberSchema.optional(),
        reason: z.string().trim().min(10).max(500),
      })
      .strict(),
    requiresApproval: true,
    readOnly: false,
    handler: async () => {
      throw new Error(
        'propose_reshipment requires human approval and is never executed by the tool loop',
      );
    },
  },
];

export function getToolDefinitions(
  tools: BusinessToolDefinition[] = BUSINESS_TOOLS,
): ToolDefinition[] {
  return tools.map((tool) => toolDefinitionFromZod(tool.name, tool.description, tool.schema));
}

export interface ToolRecordInput {
  organizationId: string;
  runId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  idempotencyKey: string;
  startedAt: Date;
}

export interface StoredToolRecord {
  id: string;
  status: 'PROPOSED' | 'EXECUTED' | 'FAILED';
  result: unknown;
}

export interface ToolRecordStore {
  findByIdempotencyKey(organizationId: string, key: string): Promise<StoredToolRecord | null>;
  create(input: ToolRecordInput): Promise<{ id: string }>;
  update(
    id: string,
    data: {
      status: 'PROPOSED' | 'EXECUTED' | 'FAILED';
      result?: unknown;
      error?: string | null;
      completedAt?: Date;
    },
  ): Promise<void>;
}

export const prismaToolRecordStore: ToolRecordStore = {
  async findByIdempotencyKey(organizationId, key) {
    const record = await prisma.toolExecution.findFirst({
      where: { organizationId, idempotencyKey: key },
      select: { id: true, status: true, result: true },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) return null;
    return {
      id: record.id,
      status:
        record.status === 'APPROVED' || record.status === 'PROPOSED'
          ? 'PROPOSED'
          : record.status === 'EXECUTED'
            ? 'EXECUTED'
            : 'FAILED',
      result: record.result,
    };
  },
  async create(input) {
    return prisma.toolExecution.create({
      data: {
        organizationId: input.organizationId,
        runId: input.runId,
        toolName: input.toolName,
        arguments: input.arguments as Prisma.InputJsonValue,
        status: 'PROPOSED',
        idempotencyKey: input.idempotencyKey,
        startedAt: input.startedAt,
      },
      select: { id: true },
    });
  },
  async update(id, data) {
    await prisma.toolExecution.update({
      where: { id },
      data: {
        status: data.status,
        result: data.result === undefined ? undefined : (data.result as Prisma.InputJsonValue),
        error: data.error ?? null,
        completedAt: data.completedAt ?? null,
      },
    });
  },
};

export interface ToolExecutionOutcome {
  toolName: string;
  callId: string;
  ok: boolean;
  status: 'EXECUTED' | 'PROPOSED' | 'FAILED';
  approvalRequired: boolean;
  result?: unknown;
  error?: string;
  latencyMs: number;
  executionId?: string;
  cached?: boolean;
}

export interface ToolExecutorOptions {
  tools?: BusinessToolDefinition[];
  store?: ToolRecordStore;
  timeoutMs?: number;
  /** Additional attempts for read-only tools after the first failure. */
  maxReadRetries?: number;
}

function idempotencyKeyFor(runId: string, name: string, args: unknown): string {
  const hash = createHash('sha256')
    .update(stableStringify({ name, args }))
    .digest('hex')
    .slice(0, 32);
  return `tool:${runId}:${hash}`;
}

function asArgumentsRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return { value: String(value ?? '') };
}

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
    .join('; ')
    .slice(0, 500);
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  toolName: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Tool ${toolName} timed out after ${timeoutMs}ms`)),
      timeoutMs,
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createToolExecutor(options: ToolExecutorOptions = {}) {
  const tools = options.tools ?? BUSINESS_TOOLS;
  const store = options.store ?? prismaToolRecordStore;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxReadRetries = options.maxReadRetries ?? 1;
  const byName = new Map(tools.map((tool) => [tool.name, tool]));

  async function persistFailure(
    ctx: BusinessToolContext,
    call: ToolCall,
    key: string,
    argsRecord: Record<string, unknown>,
    message: string,
    startedAt: Date,
  ): Promise<ToolExecutionOutcome> {
    let executionId: string | undefined;
    try {
      const created = await store.create({
        organizationId: ctx.organizationId,
        runId: ctx.runId,
        toolName: call.name,
        arguments: argsRecord,
        idempotencyKey: key,
        startedAt,
      });
      executionId = created.id;
      await store.update(created.id, {
        status: 'FAILED',
        error: message.slice(0, 1_000),
        result: { ok: false, error: message.slice(0, 1_000) },
        completedAt: new Date(),
      });
    } catch (error) {
      logger.warn(
        { err: error, runId: ctx.runId, toolName: call.name },
        'failed to persist tool failure',
      );
    }
    return {
      toolName: call.name,
      callId: call.id,
      ok: false,
      status: 'FAILED',
      approvalRequired: false,
      error: message,
      latencyMs: Math.max(0, Date.now() - startedAt.getTime()),
      executionId,
    };
  }

  const executeOnce = async function executeToolCall(
    ctx: BusinessToolContext,
    call: ToolCall,
  ): Promise<ToolExecutionOutcome> {
    const startedAt = new Date();
    const definition = byName.get(call.name);
    if (!definition) {
      const message = `Unknown tool "${call.name}". Registered tools: ${[...byName.keys()].join(', ')}.`;
      return persistFailure(
        ctx,
        call,
        idempotencyKeyFor(ctx.runId, call.name, call.arguments),
        asArgumentsRecord(call.arguments),
        message,
        startedAt,
      );
    }

    if (call.parseError) {
      const message = `Invalid arguments for ${call.name}: ${call.parseError}`;
      return persistFailure(
        ctx,
        call,
        idempotencyKeyFor(ctx.runId, call.name, call.arguments),
        {},
        message,
        startedAt,
      );
    }

    const parsed = definition.schema.safeParse(call.arguments ?? {});
    if (!parsed.success) {
      const message = `Invalid arguments for ${call.name}: ${formatZodIssues(parsed.error)}`;
      return persistFailure(
        ctx,
        call,
        idempotencyKeyFor(ctx.runId, call.name, call.arguments),
        asArgumentsRecord(call.arguments),
        message,
        startedAt,
      );
    }
    const args = parsed.data as Record<string, unknown>;
    const key = idempotencyKeyFor(ctx.runId, call.name, args);

    const existing = await store.findByIdempotencyKey(ctx.organizationId, key).catch(() => null);
    if (existing && (existing.status === 'EXECUTED' || existing.status === 'PROPOSED')) {
      return {
        toolName: call.name,
        callId: call.id,
        ok: true,
        status: existing.status,
        approvalRequired: definition.requiresApproval,
        result: existing.result ?? undefined,
        latencyMs: 0,
        executionId: existing.id,
        cached: true,
      };
    }

    let executionId: string | undefined;
    try {
      const created = await store.create({
        organizationId: ctx.organizationId,
        runId: ctx.runId,
        toolName: call.name,
        arguments: args,
        idempotencyKey: key,
        startedAt,
      });
      executionId = created.id;
    } catch (error) {
      logger.warn(
        { err: error, runId: ctx.runId, toolName: call.name },
        'failed to create tool execution record',
      );
    }

    if (definition.requiresApproval) {
      const result = {
        status: 'approval_required',
        requiresApproval: true,
        message:
          'This action needs human approval and was not executed. Record the proposal in the final recommendation with approvalRequired=true.',
        tool: call.name,
        arguments: args,
      };
      if (executionId) {
        await store
          .update(executionId, { status: 'PROPOSED', result, completedAt: new Date() })
          .catch(() => undefined);
      }
      return {
        toolName: call.name,
        callId: call.id,
        ok: true,
        status: 'PROPOSED',
        approvalRequired: true,
        result,
        latencyMs: Date.now() - startedAt.getTime(),
        executionId,
      };
    }

    const attempts = definition.readOnly ? maxReadRetries + 1 : 1;
    let lastError: unknown;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const result = await withSpan(
          'tool.execute',
          async () => withTimeout(definition.handler(ctx, args as never), timeoutMs, call.name),
          {
            'tool.name': call.name,
            'tool.read_only': definition.readOnly,
            'ai.run_id': ctx.runId,
          },
        );
        if (executionId) {
          await store
            .update(executionId, { status: 'EXECUTED', result, completedAt: new Date() })
            .catch(() => undefined);
        }
        return {
          toolName: call.name,
          callId: call.id,
          ok: true,
          status: 'EXECUTED',
          approvalRequired: false,
          result,
          latencyMs: Date.now() - startedAt.getTime(),
          executionId,
        };
      } catch (error) {
        lastError = error;
        if (attempt < attempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
        }
      }
    }

    const message = lastError instanceof Error ? lastError.message : String(lastError);
    if (executionId) {
      await store
        .update(executionId, {
          status: 'FAILED',
          error: message.slice(0, 1_000),
          result: { ok: false, error: message.slice(0, 1_000) },
          completedAt: new Date(),
        })
        .catch(() => undefined);
    }
    logger.warn(
      { runId: ctx.runId, organizationId: ctx.organizationId, toolName: call.name, error: message },
      'business tool execution failed',
    );
    return {
      toolName: call.name,
      callId: call.id,
      ok: false,
      status: 'FAILED',
      approvalRequired: false,
      error: message.slice(0, 1_000),
      latencyMs: Date.now() - startedAt.getTime(),
      executionId,
    };
  };

  return async function executeToolCallWithObservability(
    ctx: BusinessToolContext,
    call: ToolCall,
  ): Promise<ToolExecutionOutcome> {
    const outcome = await executeOnce(ctx, call);
    recordToolCall({
      toolName: outcome.toolName,
      status: outcome.status,
      approvalRequired: outcome.approvalRequired,
      durationMs: outcome.latencyMs,
    });
    return outcome;
  };
}

export const executeToolCall = createToolExecutor();
