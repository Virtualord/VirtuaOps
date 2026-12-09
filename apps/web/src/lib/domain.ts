import { isValidMoney, normalizeMoney } from '@virtuaops/shared';
import type { Approval, TicketListItem } from './types';

function moneyValue(value: unknown): string | null {
  if (typeof value === 'string' && isValidMoney(value)) return normalizeMoney(value);
  if (typeof value === 'number' && isValidMoney(value)) return normalizeMoney(value);
  return null;
}

export function approvalAmount(approval: Approval): string | null {
  const action = approval.proposedAction ?? {};
  return moneyValue(action.amount) ?? moneyValue(action.costToBusiness);
}

export function approvalCurrency(approval: Approval): string {
  const currency = approval.proposedAction?.currency;
  return typeof currency === 'string' ? currency : 'INR';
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
