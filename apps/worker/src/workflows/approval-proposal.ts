import type { TriageContext, TriageResult } from '@virtuaops/ai';
import { formatCurrency } from '@virtuaops/shared';
import { prisma, type ApprovalType, type Prisma } from '@virtuaops/database';

export function approvalTypeFor(action: string): ApprovalType | null {
  switch (action) {
    case 'REFUND':
      return 'REFUND';
    case 'RESHIPMENT':
      return 'RESHIPMENT';
    case 'SEND_RESPONSE':
      return 'SEND_RESPONSE';
    default:
      return null;
  }
}

export interface ApprovalRequirement {
  approvalType: ApprovalType | null;
  requiresApproval: boolean;
}

/**
 * The sensitive-action gate. Refunds and reshipments always require approval
 * regardless of what the model returned; SEND_RESPONSE requires it only when
 * the triage explicitly asks. Model output alone can never waive approval.
 */
export function approvalRequirementFor(triage: TriageResult): ApprovalRequirement {
  const action = triage.recommendation.action;
  const approvalType = approvalTypeFor(action);
  const requiresApproval =
    Boolean(approvalType) &&
    (triage.recommendation.approvalRequired || action === 'REFUND' || action === 'RESHIPMENT');
  return { approvalType, requiresApproval };
}

export function approvalTitle(input: {
  action: string;
  amount: string | null;
  currency: string;
  orderNumber: string | null;
  ticketNumber: number;
}): string {
  if (input.action === 'REFUND') {
    return `Refund ${formatCurrency(input.amount ?? '0', input.currency)} for ${
      input.orderNumber ?? `ticket #${input.ticketNumber}`
    }`;
  }
  if (input.action === 'RESHIPMENT') {
    return `Priority reshipment for ${input.orderNumber ?? `ticket #${input.ticketNumber}`}`;
  }
  return `Send response for ticket #${input.ticketNumber}`;
}

export interface ApprovalProposalTicket {
  id: string;
  number: number;
  customerId: string;
  orderId: string | null;
}

export interface EnsureApprovalResult {
  id: string;
  status: string;
  created: boolean;
}

/**
 * Creates the database approval for a run exactly once. The idempotency key
 * `ai-run:{runId}` makes replayed graph nodes (after interrupts or worker
 * restarts) return the existing approval instead of creating duplicates.
 * Database approvals remain the source of truth for the decision.
 */
export async function ensureApprovalForRun(input: {
  organizationId: string;
  runId: string;
  ticket: ApprovalProposalTicket;
  context: TriageContext;
  triage: TriageResult;
  db?: Prisma.TransactionClient;
}): Promise<EnsureApprovalResult> {
  const db = input.db ?? (prisma as unknown as Prisma.TransactionClient);
  const { approvalType } = approvalRequirementFor(input.triage);
  if (!approvalType) {
    throw new Error(`Action ${input.triage.recommendation.action} does not create an approval`);
  }

  const existing = await db.approval.findUnique({
    where: { idempotencyKey: `ai-run:${input.runId}` },
    select: { id: true, status: true },
  });
  if (existing) return { ...existing, created: false };

  const { context, triage } = input;
  const amount = triage.recommendation.amount ?? context.order?.total ?? null;
  const currency = context.order?.currency ?? context.organization.currency;
  const title = approvalTitle({
    action: triage.recommendation.action,
    amount,
    currency,
    orderNumber: context.order?.orderNumber ?? null,
    ticketNumber: input.ticket.number,
  });
  const evidence: Prisma.InputJsonValue = [
    ...context.knowledge.map((item) => ({
      type: 'policy',
      title: item.title,
      chunkIndex: item.chunkIndex,
      excerpt: item.excerpt,
      score: Number(item.score.toFixed(4)),
    })),
    ...triage.analysis.findings.map((finding) => ({
      type: 'finding',
      title: 'Investigation finding',
      text: finding,
    })),
  ];

  const created = await db.approval.create({
    data: {
      organizationId: input.organizationId,
      ticketId: input.ticket.id,
      runId: input.runId,
      type: approvalType,
      risk: approvalType === 'REFUND' || approvalType === 'RESHIPMENT' ? 'HIGH' : 'MEDIUM',
      title,
      description: triage.recommendation.rationale.slice(0, 500),
      proposedAction: {
        action: triage.recommendation.action,
        amount,
        currency,
        orderId: context.order ? (input.ticket.orderId ?? null) : null,
        orderNumber: context.order?.orderNumber ?? null,
        customerId: input.ticket.customerId,
        customerName: context.customer.name,
        customerEmail: context.customer.email,
        customerMessage: triage.recommendation.customerMessage,
        rationale: triage.recommendation.rationale,
        externalExecutionAvailable: false,
        citations: triage.citations,
      } as Prisma.InputJsonValue,
      evidence,
      expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1_000),
      idempotencyKey: `ai-run:${input.runId}`,
    },
    select: { id: true, status: true },
  });
  return { ...created, created: true };
}
