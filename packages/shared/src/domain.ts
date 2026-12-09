export const MEMBERSHIP_STATUSES = ['ACTIVE', 'INVITED', 'SUSPENDED'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const TICKET_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'WAITING_FOR_CUSTOMER',
  'WAITING_FOR_APPROVAL',
  'RESOLVED',
  'CLOSED',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_CATEGORIES = [
  'ORDER_STATUS',
  'PAYMENT',
  'DELIVERY_ISSUE',
  'REFUND_REQUEST',
  'RETURN_REQUEST',
  'PRODUCT_QUESTION',
  'PRODUCT_ISSUE',
  'BILLING',
  'ACCOUNT',
  'OTHER',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_CHANNELS = ['EMAIL', 'CHAT', 'PHONE', 'WEB'] as const;
export type TicketChannel = (typeof TICKET_CHANNELS)[number];

export const MESSAGE_AUTHOR_TYPES = ['USER', 'CUSTOMER', 'AI', 'SYSTEM'] as const;
export type MessageAuthorType = (typeof MESSAGE_AUTHOR_TYPES)[number];

export const MESSAGE_VISIBILITIES = ['PUBLIC', 'INTERNAL'] as const;
export type MessageVisibility = (typeof MESSAGE_VISIBILITIES)[number];

export const CUSTOMER_STATUSES = ['ACTIVE', 'VIP', 'AT_RISK', 'INACTIVE'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export const ORDER_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'REFUNDED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const SHIPMENT_STATUSES = [
  'PENDING',
  'LABEL_CREATED',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELAYED',
  'FAILED',
  'RETURN_TO_ORIGIN',
  'RETURNED',
  'LOST',
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const PAYMENT_METHODS = [
  'UPI',
  'CASH_ON_DELIVERY',
  'CREDIT_CARD',
  'DEBIT_CARD',
  'NET_BANKING',
  'WALLET',
  'NEFT',
  'IMPS',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = [
  'PENDING',
  'SUCCESS',
  'FAILED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const APPROVAL_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXECUTING',
  'EXECUTED',
  'FAILED',
  'CANCELLED',
] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const APPROVAL_TYPES = [
  'REFUND',
  'RESHIPMENT',
  'ADDRESS_CHANGE',
  'CANCEL_ORDER',
  'SEND_RESPONSE',
  'DISCOUNT',
] as const;
export type ApprovalType = (typeof APPROVAL_TYPES)[number];

export const AI_RUN_STATUSES = [
  'QUEUED',
  'RUNNING',
  'WAITING_FOR_APPROVAL',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
] as const;
export type AIRunStatus = (typeof AI_RUN_STATUSES)[number];

export const DOCUMENT_STATUSES = ['UPLOADED', 'PROCESSING', 'READY', 'FAILED'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const TOOL_EXECUTION_STATUSES = [
  'PROPOSED',
  'APPROVED',
  'EXECUTED',
  'FAILED',
  'REJECTED',
] as const;
export type ToolExecutionStatus = (typeof TOOL_EXECUTION_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  'TICKET_ASSIGNED',
  'TICKET_UPDATED',
  'MESSAGE_RECEIVED',
  'APPROVAL_REQUESTED',
  'APPROVAL_DECIDED',
  'AI_RUN_COMPLETED',
  'AI_RUN_FAILED',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const INTEGRATION_PROVIDERS = ['SLACK', 'SHOPIFY', 'ZENDESK', 'WEBHOOK', 'S3'] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export const INTEGRATION_STATUSES = ['CONNECTED', 'DISCONNECTED', 'ERROR'] as const;
export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number];

export const AUDIT_ACTOR_TYPES = ['USER', 'AI', 'SYSTEM'] as const;
export type AuditActorType = (typeof AUDIT_ACTOR_TYPES)[number];

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'signal';

export const TICKET_STATUS_META: Record<
  TicketStatus,
  { label: string; tone: Tone; description: string }
> = {
  OPEN: { label: 'Open', tone: 'info', description: 'Needs a first response' },
  IN_PROGRESS: { label: 'In progress', tone: 'signal', description: 'Being worked' },
  WAITING_FOR_CUSTOMER: {
    label: 'Waiting on customer',
    tone: 'warning',
    description: 'We replied and need a response',
  },
  WAITING_FOR_APPROVAL: {
    label: 'Awaiting approval',
    tone: 'warning',
    description: 'An AI action needs a human decision',
  },
  RESOLVED: { label: 'Resolved', tone: 'success', description: 'Resolution delivered' },
  CLOSED: { label: 'Closed', tone: 'neutral', description: 'No further work expected' },
};

export const TICKET_PRIORITY_META: Record<
  TicketPriority,
  { label: string; tone: Tone; rank: number }
> = {
  LOW: { label: 'Low', tone: 'neutral', rank: 1 },
  MEDIUM: { label: 'Medium', tone: 'info', rank: 2 },
  HIGH: { label: 'High', tone: 'warning', rank: 3 },
  URGENT: { label: 'Urgent', tone: 'danger', rank: 4 },
};

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  ORDER_STATUS: 'Order status',
  PAYMENT: 'Payment',
  DELIVERY_ISSUE: 'Delivery',
  REFUND_REQUEST: 'Refund',
  RETURN_REQUEST: 'Return',
  PRODUCT_QUESTION: 'Product question',
  PRODUCT_ISSUE: 'Product issue',
  BILLING: 'Billing / GST',
  ACCOUNT: 'Account',
  OTHER: 'Other',
};

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'neutral' },
  CONFIRMED: { label: 'Confirmed', tone: 'info' },
  PROCESSING: { label: 'Processing', tone: 'signal' },
  SHIPPED: { label: 'Shipped', tone: 'info' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'danger' },
  REFUNDED: { label: 'Refunded', tone: 'warning' },
};

export const SHIPMENT_STATUS_META: Record<ShipmentStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'neutral' },
  LABEL_CREATED: { label: 'Label created', tone: 'neutral' },
  PICKED_UP: { label: 'Picked up', tone: 'info' },
  IN_TRANSIT: { label: 'In transit', tone: 'info' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', tone: 'signal' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  DELAYED: { label: 'Delayed', tone: 'warning' },
  FAILED: { label: 'Delivery failed', tone: 'danger' },
  RETURN_TO_ORIGIN: { label: 'Return to origin', tone: 'warning' },
  RETURNED: { label: 'Returned', tone: 'warning' },
  LOST: { label: 'Lost in transit', tone: 'danger' },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  UPI: 'UPI',
  CASH_ON_DELIVERY: 'Cash on delivery',
  CREDIT_CARD: 'Credit card',
  DEBIT_CARD: 'Debit card',
  NET_BANKING: 'Net banking',
  WALLET: 'Wallet',
  NEFT: 'NEFT',
  IMPS: 'IMPS',
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'warning' },
  SUCCESS: { label: 'Paid', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  PARTIALLY_REFUNDED: { label: 'Partially refunded', tone: 'info' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
};

export const APPROVAL_STATUS_META: Record<ApprovalStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  EXECUTING: { label: 'Executing', tone: 'info' },
  EXECUTED: { label: 'Executed', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};

export const AI_RUN_STATUS_META: Record<AIRunStatus, { label: string; tone: Tone }> = {
  QUEUED: { label: 'Queued', tone: 'neutral' },
  RUNNING: { label: 'Investigating', tone: 'signal' },
  WAITING_FOR_APPROVAL: { label: 'Awaiting approval', tone: 'warning' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};

export const DOCUMENT_STATUS_META: Record<DocumentStatus, { label: string; tone: Tone }> = {
  UPLOADED: { label: 'Queued', tone: 'neutral' },
  PROCESSING: { label: 'Processing', tone: 'info' },
  READY: { label: 'Ready', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
};

export const APPROVAL_TYPE_META: Record<
  ApprovalType,
  { label: string; risk: 'LOW' | 'MEDIUM' | 'HIGH'; sensitive: boolean }
> = {
  REFUND: { label: 'Refund', risk: 'HIGH', sensitive: true },
  RESHIPMENT: { label: 'Reshipment', risk: 'HIGH', sensitive: true },
  ADDRESS_CHANGE: { label: 'Address change', risk: 'MEDIUM', sensitive: true },
  CANCEL_ORDER: { label: 'Cancel order', risk: 'HIGH', sensitive: true },
  SEND_RESPONSE: { label: 'Send response', risk: 'LOW', sensitive: false },
  DISCOUNT: { label: 'Apply discount', risk: 'MEDIUM', sensitive: true },
};

export function isTicketStatus(value: string): value is TicketStatus {
  return (TICKET_STATUSES as readonly string[]).includes(value);
}

export function isTerminalTicketStatus(status: TicketStatus): boolean {
  return status === 'RESOLVED' || status === 'CLOSED';
}

const STATUS_TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  OPEN: ['IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'WAITING_FOR_APPROVAL', 'RESOLVED', 'CLOSED'],
  IN_PROGRESS: ['OPEN', 'WAITING_FOR_CUSTOMER', 'WAITING_FOR_APPROVAL', 'RESOLVED', 'CLOSED'],
  WAITING_FOR_CUSTOMER: ['IN_PROGRESS', 'RESOLVED', 'CLOSED', 'OPEN'],
  WAITING_FOR_APPROVAL: ['IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['OPEN', 'CLOSED'],
  CLOSED: ['OPEN'],
};

export function canTransitionTicket(from: TicketStatus, to: TicketStatus): boolean {
  return STATUS_TRANSITIONS[from].includes(to);
}
