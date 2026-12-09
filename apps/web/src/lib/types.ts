import type {
  AIRunStatus,
  ApprovalStatus,
  ApprovalType,
  CustomerStatus,
  DocumentStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ShipmentStatus,
  TicketCategory,
  TicketChannel,
  TicketPriority,
  TicketStatus,
} from '@virtuaops/shared';

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiList<T> {
  data: T[];
  meta: PaginationMeta & { unreadCount?: number };
}

export interface ApiData<T> {
  data: T;
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  title?: string | null;
}

export interface AuthUser extends UserSummary {
  title: string | null;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  role: string;
  memberCount: number;
}

export interface Session {
  user: AuthUser;
  organizations: OrganizationSummary[];
}

export interface OrganizationDetail {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  plan: string;
  timezone: string;
  locale: string;
  currency: string;
  country: string;
  gstin: string | null;
  billingState: string | null;
  isDemo: boolean;
  settings: {
    supportEmail?: string;
    businessHours?: string;
    aiInvestigationEnabled?: boolean;
    approvalThreshold?: string;
    [key: string]: unknown;
  };
  createdAt: string;
  role: string;
  permissions: string[];
  _count: {
    memberships: number;
    customers: number;
    orders: number;
    tickets: number;
  };
}

export interface IndianAddress {
  line1: string;
  line2?: string | null;
  landmark?: string | null;
  locality?: string | null;
  city: string;
  state?: string | null;
  pinCode?: string | null;
  /** Legacy fields kept so older records remain readable. */
  region?: string | null;
  postalCode?: string | null;
  country?: string | null;
}

export interface CustomerSummary {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  company?: string | null;
  gstin?: string | null;
  address?: IndianAddress | null;
  status: CustomerStatus;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  _count?: { orders: number; tickets: number };
}

export interface OrderSummary {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  total: string;
  currency: string;
  placeOfSupply?: string | null;
  placedAt: string;
  notes?: string | null;
  customer: Pick<CustomerSummary, 'id' | 'name' | 'email'>;
  _count?: { items: number; shipments: number; tickets: number };
}

export interface ShipmentEvent {
  at?: string;
  status?: string;
  description?: string;
  label?: string;
  location?: string;
}

export interface Shipment {
  id: string;
  carrier: string;
  trackingNumber: string;
  status: ShipmentStatus;
  estimatedDeliveryAt: string | null;
  lastLocation: string | null;
  events: ShipmentEvent[];
  createdAt: string;
}

export interface OrderItem {
  id: string;
  nameSnapshot: string;
  skuSnapshot: string;
  quantity: number;
  unitPrice: string;
  hsnCode?: string | null;
  gstRate?: string | number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  price: string;
  currency: string;
  hsnCode: string | null;
  gstRate: string | number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { orderItems: number };
}

export type PaymentMethodValue = PaymentMethod;
export type PaymentStatusValue = PaymentStatus;

export interface Payment {
  id: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: string;
  currency: string;
  reference: string;
  provider: string | null;
  notes: string | null;
  paidAt: string | null;
  refundedAmount: string | null;
  createdAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  placeOfSupply: string;
  gstin: string | null;
  taxableAmount: string;
  cgst: string;
  sgst: string;
  igst: string;
  totalTax: string;
  totalAmount: string;
  currency: string;
  billingAddress: IndianAddress;
  shippingAddress: IndianAddress;
  notice: string;
  isDemo: boolean;
}

export interface OrderDetail extends OrderSummary {
  shippingAddress: IndianAddress;
  customer: CustomerSummary;
  items: OrderItem[];
  payments: Payment[];
  invoice: Invoice | null;
  shipments: Shipment[];
  tickets: TicketListItem[];
}

export interface TicketListItem {
  id: string;
  number: number;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: TicketCategory;
  channel: TicketChannel;
  sentiment: string | null;
  aiSummary: string | null;
  assigneeId: string | null;
  customerId: string;
  orderId: string | null;
  createdAt: string;
  updatedAt: string;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  slaDueAt: string | null;
  version: number;
  tags: string[];
  customer: Pick<CustomerSummary, 'id' | 'name' | 'email' | 'status' | 'company'>;
  assignee: UserSummary | null;
  order: Pick<OrderSummary, 'id' | 'orderNumber' | 'status'> | null;
  _count?: { messages: number; approvals: number };
  aiRuns: Pick<AIRun, 'id' | 'status' | 'currentStep' | 'createdAt'>[];
}

export interface Message {
  id: string;
  ticketId: string;
  authorType: 'USER' | 'CUSTOMER' | 'AI' | 'SYSTEM';
  visibility: 'PUBLIC' | 'INTERNAL';
  body: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  author: Pick<UserSummary, 'id' | 'name' | 'avatarUrl'> | null;
}

export interface Approval {
  id: string;
  type: ApprovalType;
  status: ApprovalStatus;
  risk: 'LOW' | 'MEDIUM' | 'HIGH';
  title: string;
  description: string | null;
  proposedAction: Record<string, unknown>;
  evidence: unknown[];
  requestedAt: string;
  expiresAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  executionResult: Record<string, unknown> | null;
  executionError: string | null;
  ticket: {
    id: string;
    number: number;
    subject: string;
    status: TicketStatus;
    priority: TicketPriority;
    customer: Pick<CustomerSummary, 'id' | 'name' | 'email' | 'status'>;
    order?: OrderDetail | null;
    messages?: Message[];
    description?: string;
  };
  requestedBy: UserSummary | null;
  decidedBy: Pick<UserSummary, 'id' | 'name' | 'email'> | null;
  run: Pick<
    AIRun,
    | 'id'
    | 'status'
    | 'currentStep'
    | 'model'
    | 'startedAt'
    | 'completedAt'
    | 'error'
    | 'classification'
    | 'retrieval'
    | 'investigation'
    | 'proposal'
    | 'output'
    | 'toolExecutions'
  > | null;
}

export interface ToolExecution {
  id: string;
  toolName: string;
  arguments: Record<string, unknown>;
  result: Record<string, unknown> | null;
  status: string;
  error: string | null;
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
}

export interface Checkpoint {
  id: string;
  step: string;
  createdAt: string;
  state: Record<string, unknown>;
}

export interface AIRun {
  id: string;
  status: AIRunStatus;
  currentStep: string | null;
  model: string;
  workflowType?: string;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt?: string;
  error: string | null;
  classification: Record<string, unknown> | null;
  retrieval: Record<string, unknown> | null;
  investigation: Record<string, unknown> | null;
  proposal: Record<string, unknown> | null;
  output: Record<string, unknown> | null;
  ticket: Pick<TicketListItem, 'id' | 'number' | 'subject' | 'status' | 'priority'> & {
    customer: Pick<CustomerSummary, 'id' | 'name' | 'email'>;
  };
  approvals: Approval[];
  toolExecutions: ToolExecution[];
  checkpoints?: Checkpoint[];
}

export interface AIRunListItem {
  id: string;
  status: AIRunStatus;
  currentStep: string | null;
  model: string | null;
  workflowType?: string;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  error: string | null;
  ticket: Pick<TicketListItem, 'id' | 'number' | 'subject' | 'status' | 'priority'> & {
    customer: Pick<CustomerSummary, 'id' | 'name'>;
  };
  approvals: Array<Pick<Approval, 'id' | 'status' | 'type' | 'title'>>;
  _count?: { toolExecutions: number; checkpoints: number };
}

export interface TicketDetail extends TicketListItem {
  customer: CustomerSummary;
  createdBy: Pick<UserSummary, 'id' | 'name'> | null;
  order:
    | (Pick<OrderSummary, 'id' | 'orderNumber' | 'status' | 'total' | 'currency'> & {
        items?: OrderItem[];
        shipments?: Shipment[];
      })
    | null;
  messages: Message[];
  approvals: Approval[];
  aiRuns: AIRun[];
}

export interface CustomerDetail extends CustomerSummary {
  notes: string | null;
  orders: OrderSummary[];
  tickets: TicketListItem[];
  lifetimeValue: string;
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  description: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  version: number;
  chunkCount: number;
  error: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
  uploadedBy: Pick<UserSummary, 'id' | 'name'> | null;
}

export interface KnowledgeSearchResult {
  id: string;
  documentId: string;
  title: string;
  fileName: string;
  chunkIndex: number;
  excerpt: string;
  metadata: Record<string, unknown>;
  score: number;
}

export interface AnalyticsOverview {
  generatedAt: string;
  tickets: {
    total: number;
    open: number;
    urgent: number;
    overdue: number;
    resolved7d: number;
    averageFirstResponseMinutes: number | null;
    averageResolutionHours: number | null;
    byStatus: Array<{ status: TicketStatus; count: number }>;
    byCategory: Array<{ category: TicketCategory; count: number }>;
    byPriority: Array<{ priority: TicketPriority; count: number }>;
  };
  customers: { total: number; vip: number; atRisk: number };
  ai: {
    totalRuns: number;
    active: number;
    waitingForApproval: number;
    completed: number;
    failed: number;
    acceptanceRate: number | null;
    toolSuccessRate: number | null;
  };
  approvals: {
    pending: number;
    approved: number;
    rejected: number;
    executed: number;
    failed: number;
    pendingValue: string;
    highRiskPending: number;
  };
  recentTickets: TicketListItem[];
  slaRisk: TicketListItem[];
}

export interface TrendPoint {
  date: string;
  created: number;
  resolved: number;
  aiRuns: number;
  aiFailures: number;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorType: 'USER' | 'AI' | 'SYSTEM';
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
  actor: Pick<UserSummary, 'id' | 'name' | 'email'> | null;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Integration {
  id: string;
  provider: string;
  name: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  config: Record<string, unknown>;
  connectedBy: Pick<UserSummary, 'id' | 'name'> | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Membership {
  id: string;
  role: string;
  status: string;
  title: string | null;
  createdAt: string;
  user: UserSummary & { lastLoginAt: string | null };
}

export interface Invitation {
  id: string;
  email: string;
  role: string;
  status: string;
  expiresAt: string;
  createdAt: string;
  invitedBy: { name: string } | null;
  inviteUrl?: string;
}
