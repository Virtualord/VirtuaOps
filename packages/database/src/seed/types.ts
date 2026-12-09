import type {
  AuditActorType,
  CustomerStatus,
  MessageAuthorType,
  MessageVisibility,
  NotificationType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Plan,
  Role,
  ShipmentStatus,
  TicketCategory,
  TicketChannel,
  TicketPriority,
  TicketStatus,
} from '@prisma/client';

export const DEMO_ORG_SLUGS = ['narmada-home-living', 'deccan-pantry', 'kaveri-organics'] as const;
export type DemoOrgSlug = (typeof DEMO_ORG_SLUGS)[number];

/** The legacy single-org demo. Removed only after explicit allow-listing. */
export const LEGACY_DEMO_ORG_SLUGS = ['northstar-supply'] as const;

export interface SeedOrganization {
  slug: DemoOrgSlug;
  name: string;
  legalName: string;
  plan: Plan;
  timezone: string;
  locale: string;
  currency: string;
  country: string;
  gstin: string;
  billingState: string;
  city: string;
  supportEmail: string;
  businessHours: string;
  approvalThreshold: string;
  description: string;
}

export interface SeedEmployee {
  email: string;
  name: string;
  title: string;
  memberships: Array<{ slug: DemoOrgSlug; role: Role }>;
}

export interface SeedProduct {
  sku: string;
  name: string;
  description: string;
  /** GST-inclusive retail price in INR, as a decimal string. */
  price: string;
  hsnCode: string;
  gstRate: string;
  active?: boolean;
}

export interface SeedCustomer {
  key: string;
  name: string;
  email: string;
  phone: string;
  company?: string | null;
  gstin?: string | null;
  status: CustomerStatus;
  tags: string[];
  notes?: string | null;
  address: {
    line1: string;
    line2?: string;
    landmark?: string;
    locality?: string;
    city: string;
    state: string;
    pinCode: string;
    country: 'IN';
  };
}

export interface SeedShippingEvent {
  at: Date;
  label: string;
  location: string;
  status: ShipmentStatus;
}

export interface SeedShipment {
  carrier: string;
  trackingNumber: string;
  status: ShipmentStatus;
  estimatedDeliveryAt: Date | null;
  deliveredAt?: Date | null;
  lastLocation: string;
  events: SeedShippingEvent[];
}

export interface SeedPayment {
  method: PaymentMethod;
  status: PaymentStatus;
  reference: string;
  paidAt?: Date | null;
  refundedAmount?: string | null;
  notes?: string | null;
}

export interface SeedOrder {
  orderNumber: string;
  customerKey: string;
  status: OrderStatus;
  placedAt: Date;
  /** Defaults to the customer's state when omitted. */
  placeOfSupply?: string;
  /** Defaults to the customer's saved address when omitted. */
  shippingAddress?: SeedCustomer['address'];
  notes?: string;
  items: Array<{ sku: string; quantity: number }>;
  shipment?: SeedShipment;
  payment: SeedPayment;
  /** A rejected online attempt kept alongside the successful payment. */
  failedPaymentAttempt?: SeedPayment;
}

export interface SeedTicketMessage {
  authorType: MessageAuthorType;
  authorEmail?: string;
  visibility: MessageVisibility;
  body: string;
  createdAt: Date;
}

export interface SeedTicket {
  number: number;
  customerKey: string;
  orderNumber?: string;
  assigneeEmail?: string;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: TicketCategory;
  channel: TicketChannel;
  sentiment: string;
  aiSummary?: string;
  createdAt: Date;
  firstResponseAt?: Date | null;
  resolvedAt?: Date | null;
  closedAt?: Date | null;
  slaDueAt: Date;
  messages: SeedTicketMessage[];
}

export interface SeedKnowledgeDocument {
  title: string;
  description: string;
  fileName: string;
  status: 'UPLOADED' | 'PROCESSING' | 'READY' | 'FAILED';
  chunks: string[];
}

export interface SeedAiRun {
  ticketNumber: number;
  status: 'QUEUED' | 'RUNNING' | 'WAITING_FOR_APPROVAL' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  currentStep?: string | null;
  model?: string | null;
  createdAt: Date;
  startedAt?: Date | null;
  completedAt?: Date | null;
  error?: string | null;
  classification: Record<string, unknown>;
  retrieval?: Record<string, unknown> | null;
  investigation?: Record<string, unknown> | null;
  proposal?: Record<string, unknown> | null;
  output?: Record<string, unknown> | null;
  checkpoints: Array<{ step: string; state: Record<string, unknown>; createdAt: Date }>;
  tools: Array<{
    toolName: string;
    arguments: Record<string, unknown>;
    result: Record<string, unknown> | null;
    status: 'PROPOSED' | 'APPROVED' | 'EXECUTED' | 'FAILED' | 'REJECTED';
    createdAt: Date;
  }>;
}

export interface SeedApproval {
  key: string;
  ticketNumber: number;
  runTicketNumber?: number;
  type: 'REFUND' | 'RESHIPMENT' | 'ADDRESS_CHANGE' | 'CANCEL_ORDER' | 'SEND_RESPONSE' | 'DISCOUNT';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXECUTING' | 'EXECUTED' | 'FAILED' | 'CANCELLED';
  risk: 'LOW' | 'MEDIUM' | 'HIGH';
  title: string;
  description: string;
  proposedAction: Record<string, unknown>;
  evidence: Array<Record<string, unknown>>;
  requestedAt: Date;
  decidedAt?: Date | null;
  executedAt?: Date | null;
  decisionNote?: string | null;
  requestedByEmail?: string | null;
  decidedByEmail?: string | null;
  executionResult?: Record<string, unknown> | null;
}

export interface SeedNotification {
  userEmail: string;
  type: NotificationType;
  title: string;
  body: string;
  ticketNumber?: number;
  approvalKey?: string;
  runTicketNumber?: number;
  readAt?: Date | null;
  createdAt: Date;
}

export interface SeedAuditLog {
  actorType: AuditActorType;
  actorEmail?: string;
  action: string;
  entityType: string;
  ticketNumber?: number;
  orderNumber?: string;
  runTicketNumber?: number;
  approvalKey?: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface SeedIntegration {
  provider: 'SLACK' | 'SHOPIFY' | 'ZENDESK' | 'WEBHOOK' | 'S3';
  name: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  config: Record<string, unknown>;
  scopes: string[];
  connectedByEmail?: string | null;
  lastSyncedAt?: Date | null;
}
