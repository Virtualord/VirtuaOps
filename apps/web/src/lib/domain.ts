import type { Approval, TicketListItem } from './types';

export function approvalAmountCents(approval: Approval): number | null {
  const action = approval.proposedAction ?? {};
  const amount = action.amountCents;
  if (typeof amount === 'number' && Number.isFinite(amount)) return amount;
  const cost = action.costToBusinessCents;
  if (typeof cost === 'number' && Number.isFinite(cost)) return cost;
  return null;
}

export function approvalCustomerMessage(approval: Approval): string | null {
  const message = approval.proposedAction?.customerMessage;
  return typeof message === 'string' ? message : null;
}

export function approvalOrderNumber(approval: Approval): string | null {
  const value = approval.proposedAction?.orderNumber;
  return typeof value === 'string' ? value : null;
}

export function isOverdue(ticket: Pick<TicketListItem, 'slaDueAt' | 'status'>): boolean {
  if (!ticket.slaDueAt) return false;
  if (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') return false;
  return new Date(ticket.slaDueAt).getTime() < Date.now();
}

export function ticketPriorityScore(ticket: Pick<TicketListItem, 'priority'>): number {
  switch (ticket.priority) {
    case 'URGENT':
      return 4;
    case 'HIGH':
      return 3;
    case 'MEDIUM':
      return 2;
    default:
      return 1;
  }
}

export function timezoneLabel(timezone: string): string {
  return timezone.replaceAll('_', ' ');
}
