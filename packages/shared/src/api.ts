export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiErrorBody;

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  CSRF_INVALID: 'CSRF_INVALID',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  TOKEN_REUSED: 'TOKEN_REUSED',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  SLUG_TAKEN: 'SLUG_TAKEN',
  INVITATION_INVALID: 'INVITATION_INVALID',
  MEMBERSHIP_INACTIVE: 'MEMBERSHIP_INACTIVE',
  VERSION_CONFLICT: 'VERSION_CONFLICT',
  TICKET_TRANSITION_INVALID: 'TICKET_TRANSITION_INVALID',
  APPROVAL_ALREADY_DECIDED: 'APPROVAL_ALREADY_DECIDED',
  APPROVAL_SELF_DECISION: 'APPROVAL_SELF_DECISION',
  AI_RUN_ACTIVE: 'AI_RUN_ACTIVE',
  DOCUMENT_UNSUPPORTED: 'DOCUMENT_UNSUPPORTED',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  role: string;
  memberCount?: number;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  title?: string | null;
}

export interface SessionPayload {
  user: AuthUser;
  organizations: OrganizationSummary[];
}
