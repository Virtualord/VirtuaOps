import type {
  AIRunStatus,
  ApprovalStatus,
  ApprovalType,
  CustomerStatus,
  DocumentStatus,
  OrderStatus,
  ShipmentStatus,
  TicketCategory,
  TicketChannel,
  TicketPriority,
  TicketStatus,
} from '@virtuaops/shared';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'signal';

export const toneClasses: Record<Tone, string> = {
  neutral: 'bg-surface-inset text-ink-secondary',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  signal: 'bg-signal text-signal-ink',
};

const dotClasses: Record<Tone, string> = {
  neutral: 'bg-ink-tertiary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  signal: 'bg-signal-ink',
};

export function toneDot(tone: Tone): string {
  return dotClasses[tone];
}

export const TICKET_STATUS_META: Record<TicketStatus, { label: string; tone: Tone }> = {
  OPEN: { label: 'Open', tone: 'info' },
  IN_PROGRESS: { label: 'In progress', tone: 'neutral' },
  WAITING_FOR_CUSTOMER: { label: 'Waiting on customer', tone: 'warning' },
  WAITING_FOR_APPROVAL: { label: 'Awaiting approval', tone: 'signal' },
  RESOLVED: { label: 'Resolved', tone: 'success' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
};

export const TICKET_PRIORITY_META: Record<TicketPriority, { label: string; tone: Tone }> = {
  LOW: { label: 'Low', tone: 'neutral' },
  MEDIUM: { label: 'Medium', tone: 'info' },
  HIGH: { label: 'High', tone: 'warning' },
  URGENT: { label: 'Urgent', tone: 'danger' },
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

export const TICKET_CHANNEL_LABELS: Record<TicketChannel, string> = {
  EMAIL: 'Email',
  CHAT: 'Chat',
  PHONE: 'Phone',
  WEB: 'Web',
};

export const APPROVAL_STATUS_META: Record<ApprovalStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending review', tone: 'signal' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  EXECUTING: { label: 'Recording', tone: 'warning' },
  EXECUTED: { label: 'Recorded', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};

export const APPROVAL_TYPE_LABELS: Record<ApprovalType, string> = {
  REFUND: 'Refund',
  RESHIPMENT: 'Reshipment',
  ADDRESS_CHANGE: 'Address change',
  CANCEL_ORDER: 'Cancel order',
  SEND_RESPONSE: 'Send response',
  DISCOUNT: 'Discount',
};

export const RISK_META: Record<'LOW' | 'MEDIUM' | 'HIGH', { label: string; tone: Tone }> = {
  LOW: { label: 'Low risk', tone: 'neutral' },
  MEDIUM: { label: 'Medium risk', tone: 'warning' },
  HIGH: { label: 'High risk', tone: 'danger' },
};

export const AI_RUN_STATUS_META: Record<AIRunStatus, { label: string; tone: Tone }> = {
  QUEUED: { label: 'Queued', tone: 'neutral' },
  RUNNING: { label: 'Investigating', tone: 'signal' },
  WAITING_FOR_APPROVAL: { label: 'Awaiting approval', tone: 'warning' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};

export const CUSTOMER_STATUS_META: Record<CustomerStatus, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Active', tone: 'success' },
  VIP: { label: 'VIP', tone: 'signal' },
  AT_RISK: { label: 'At risk', tone: 'warning' },
  INACTIVE: { label: 'Inactive', tone: 'neutral' },
};

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'neutral' },
  CONFIRMED: { label: 'Confirmed', tone: 'info' },
  PROCESSING: { label: 'Processing', tone: 'warning' },
  SHIPPED: { label: 'Shipped', tone: 'info' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'danger' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
};

export const SHIPMENT_STATUS_META: Record<ShipmentStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'neutral' },
  LABEL_CREATED: { label: 'Label created', tone: 'info' },
  PICKED_UP: { label: 'Picked up', tone: 'info' },
  IN_TRANSIT: { label: 'In transit', tone: 'info' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', tone: 'warning' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  DELAYED: { label: 'Delayed', tone: 'warning' },
  FAILED: { label: 'Failed', tone: 'danger' },
  RETURN_TO_ORIGIN: { label: 'Return to origin', tone: 'warning' },
  RETURNED: { label: 'Returned', tone: 'neutral' },
  LOST: { label: 'Lost in transit', tone: 'danger' },
};

export { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META } from '@virtuaops/shared';

export const DOCUMENT_STATUS_META: Record<DocumentStatus, { label: string; tone: Tone }> = {
  UPLOADED: { label: 'Queued', tone: 'neutral' },
  PROCESSING: { label: 'Indexing', tone: 'warning' },
  READY: { label: 'Ready', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
};

export const MEMBERSHIP_ROLE_LABELS: Record<string, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  AGENT: 'Agent',
  VIEWER: 'Viewer',
};

export const PRIORITY_ORDER: TicketPriority[] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];
export const TICKET_STATUS_ORDER: TicketStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'WAITING_FOR_CUSTOMER',
  'WAITING_FOR_APPROVAL',
  'RESOLVED',
  'CLOSED',
];
