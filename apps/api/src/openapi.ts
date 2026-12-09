const errorResponse = {
  description: 'Normalized error',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
    },
  },
};

function operation(
  tag: string,
  summary: string,
  options: { parameters?: unknown[]; body?: unknown; response?: unknown; status?: string } = {},
) {
  const responseSchema = options.response ?? {
    type: 'object',
    properties: { data: { type: 'object' } },
  };
  return {
    tags: [tag],
    summary,
    parameters: [
      ...(tag === 'Authentication' ? [] : [{ $ref: '#/components/parameters/organizationId' }]),
      ...((options.parameters as unknown[]) ?? []),
    ],
    ...(options.body
      ? {
          requestBody: {
            required: true,
            content: { 'application/json': { schema: options.body } },
          },
        }
      : {}),
    responses: {
      [options.status ?? '200']: {
        description: 'Successful response',
        content: { 'application/json': { schema: responseSchema } },
      },
      422: errorResponse,
      500: errorResponse,
    },
  };
}

const ticketSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    number: { type: 'integer' },
    subject: { type: 'string' },
    description: { type: 'string' },
    status: {
      type: 'string',
      enum: [
        'OPEN',
        'IN_PROGRESS',
        'WAITING_FOR_CUSTOMER',
        'WAITING_FOR_APPROVAL',
        'RESOLVED',
        'CLOSED',
      ],
    },
    priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] },
    category: { type: 'string' },
    version: { type: 'integer' },
    customer: { type: 'object' },
    assignee: { type: ['object', 'null'] },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'VirtuaOps API',
    version: '0.1.0',
    description:
      'Multi-tenant operations API for customers, orders, tickets, AI investigations and human approvals. All tenant routes require an active membership; the organization id is never trusted as authorization by itself.',
    contact: { name: 'VirtuaOps', url: 'https://github.com/virtuaops' },
    license: { name: 'MIT' },
  },
  servers: [{ url: '/api/v1', description: 'Current server' }],
  tags: [
    { name: 'Authentication' },
    { name: 'Organizations' },
    { name: 'Tickets' },
    { name: 'Customers' },
    { name: 'Orders' },
    { name: 'Approvals' },
    { name: 'AI runs' },
    { name: 'Knowledge' },
    { name: 'Analytics' },
    { name: 'Notifications' },
    { name: 'Integrations' },
    { name: 'Audit' },
  ],
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  paths: {
    '/auth/csrf': {
      get: {
        tags: ['Authentication'],
        summary: 'Issue the double-submit CSRF token',
        responses: { '200': { description: 'CSRF token issued' } },
      },
    },
    '/auth/register': {
      post: operation('Authentication', 'Create a user, organization and owner session', {
        status: '201',
        body: {
          type: 'object',
          required: ['name', 'email', 'password', 'organizationName'],
          properties: {
            name: { type: 'string' },
            email: { type: 'string', format: 'email' },
            password: { type: 'string', minLength: 10 },
            organizationName: { type: 'string' },
            organizationSlug: { type: 'string' },
          },
        },
      }),
    },
    '/auth/login': {
      post: operation('Authentication', 'Sign in with email and password', {
        body: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email' },
            password: { type: 'string' },
          },
        },
      }),
    },
    '/auth/refresh': {
      post: operation('Authentication', 'Rotate the refresh token and cookies'),
    },
    '/auth/logout': {
      post: operation('Authentication', 'Revoke the session and clear cookies', { status: '204' }),
    },
    '/auth/me': {
      get: operation('Authentication', 'Current user and organization memberships'),
    },
    '/auth/invitations/{token}/accept': {
      post: operation('Authentication', 'Accept an invitation for the signed-in user', {
        parameters: [{ name: 'token', in: 'path', required: true, schema: { type: 'string' } }],
      }),
    },
    '/organizations': {
      get: operation('Organizations', 'List the current user’s organizations'),
      post: operation('Organizations', 'Create an organization', {
        status: '201',
        body: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string' },
            slug: { type: 'string' },
            timezone: { type: 'string' },
          },
        },
      }),
    },
    '/organizations/{organizationId}': {
      get: operation('Organizations', 'Organization detail and role permissions'),
      patch: operation('Organizations', 'Update organization settings'),
    },
    '/organizations/{organizationId}/members': {
      get: operation('Organizations', 'List members'),
    },
    '/organizations/{organizationId}/members/{membershipId}': {
      patch: operation('Organizations', 'Change a member role or status', {
        parameters: [
          { name: 'membershipId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
    },
    '/organizations/{organizationId}/invitations': {
      get: operation('Organizations', 'List pending invitations'),
      post: operation('Organizations', 'Create an invitation link', {
        status: '201',
        body: {
          type: 'object',
          required: ['email', 'role'],
          properties: {
            email: { type: 'string', format: 'email' },
            role: { type: 'string', enum: ['ADMIN', 'MANAGER', 'AGENT', 'VIEWER'] },
          },
        },
      }),
    },
    '/organizations/{organizationId}/invitations/{invitationId}': {
      delete: operation('Organizations', 'Revoke a pending invitation', {
        status: '204',
        parameters: [
          { name: 'invitationId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
    },
    '/organizations/{organizationId}/tickets': {
      get: operation('Tickets', 'List and search tickets', {
        response: {
          type: 'object',
          properties: {
            data: { type: 'array', items: ticketSchema },
            meta: { $ref: '#/components/schemas/PaginationMeta' },
          },
        },
      }),
      post: operation('Tickets', 'Create a ticket and its first message', {
        status: '201',
        response: { $ref: '#/components/schemas/Ticket' },
      }),
    },
    '/organizations/{organizationId}/tickets/{ticketId}': {
      get: operation('Tickets', 'Ticket detail with conversation and AI context', {
        parameters: [{ name: 'ticketId', in: 'path', required: true, schema: { type: 'string' } }],
        response: { $ref: '#/components/schemas/Ticket' },
      }),
      patch: operation('Tickets', 'Update ticket fields with optimistic concurrency', {
        parameters: [{ name: 'ticketId', in: 'path', required: true, schema: { type: 'string' } }],
      }),
    },
    '/organizations/{organizationId}/tickets/{ticketId}/messages': {
      get: operation('Tickets', 'Conversation timeline', {
        parameters: [{ name: 'ticketId', in: 'path', required: true, schema: { type: 'string' } }],
      }),
      post: operation('Tickets', 'Add a public reply or internal note', {
        status: '201',
        parameters: [{ name: 'ticketId', in: 'path', required: true, schema: { type: 'string' } }],
      }),
    },
    '/organizations/{organizationId}/tickets/{ticketId}/assign': {
      post: operation('Tickets', 'Assign or unassign a ticket', {
        parameters: [{ name: 'ticketId', in: 'path', required: true, schema: { type: 'string' } }],
      }),
    },
    '/organizations/{organizationId}/tickets/{ticketId}/status': {
      post: operation('Tickets', 'Apply a validated status transition', {
        parameters: [{ name: 'ticketId', in: 'path', required: true, schema: { type: 'string' } }],
      }),
    },
    '/organizations/{organizationId}/tickets/{ticketId}/investigate': {
      post: operation('Tickets', 'Queue an AI investigation for the ticket', {
        status: '201',
        parameters: [{ name: 'ticketId', in: 'path', required: true, schema: { type: 'string' } }],
      }),
    },
    '/organizations/{organizationId}/customers': {
      get: operation('Customers', 'Search and list customers'),
      post: operation('Customers', 'Create a customer', { status: '201' }),
    },
    '/organizations/{organizationId}/customers/{customerId}': {
      get: operation('Customers', 'Customer profile with orders and tickets', {
        parameters: [
          { name: 'customerId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
      patch: operation('Customers', 'Update a customer', {
        parameters: [
          { name: 'customerId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
    },
    '/organizations/{organizationId}/products': {
      get: operation('Orders', 'List products'),
      post: operation('Orders', 'Create a product', { status: '201' }),
    },
    '/organizations/{organizationId}/orders': {
      get: operation('Orders', 'List orders'),
      post: operation('Orders', 'Create an order', { status: '201' }),
    },
    '/organizations/{organizationId}/orders/{orderId}': {
      get: operation('Orders', 'Order detail with items and shipments', {
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }],
      }),
    },
    '/organizations/{organizationId}/shipments': {
      get: operation('Orders', 'List shipments'),
    },
    '/organizations/{organizationId}/shipments/{shipmentId}': {
      get: operation('Orders', 'Shipment tracking timeline', {
        parameters: [
          { name: 'shipmentId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
    },
    '/organizations/{organizationId}/approvals': {
      get: operation('Approvals', 'List approvals'),
    },
    '/organizations/{organizationId}/approvals/{approvalId}': {
      get: operation('Approvals', 'Approval evidence and execution history', {
        parameters: [
          { name: 'approvalId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
    },
    '/organizations/{organizationId}/approvals/{approvalId}/approve': {
      post: operation('Approvals', 'Approve once with a conditional transition', {
        parameters: [
          { name: 'approvalId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        body: { type: 'object', properties: { note: { type: 'string', maxLength: 500 } } },
      }),
    },
    '/organizations/{organizationId}/approvals/{approvalId}/reject': {
      post: operation('Approvals', 'Reject with a required reason', {
        parameters: [
          { name: 'approvalId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        body: {
          type: 'object',
          required: ['note'],
          properties: { note: { type: 'string', minLength: 3, maxLength: 500 } },
        },
      }),
    },
    '/organizations/{organizationId}/ai-runs': {
      get: operation('AI runs', 'List investigations'),
    },
    '/organizations/{organizationId}/ai-runs/{runId}': {
      get: operation('AI runs', 'Investigation steps, tool executions and approvals', {
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
      }),
    },
    '/organizations/{organizationId}/knowledge': {
      get: operation('Knowledge', 'List policy documents and ingestion state'),
      post: operation('Knowledge', 'Upload a PDF, Markdown or text document', { status: '201' }),
    },
    '/organizations/{organizationId}/knowledge/search': {
      get: operation('Knowledge', 'Tenant-filtered semantic search', {
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' }, required: true },
          { name: 'limit', in: 'query', schema: { type: 'integer', maximum: 12 } },
        ],
      }),
    },
    '/organizations/{organizationId}/knowledge/{documentId}': {
      get: operation('Knowledge', 'Document metadata and chunks', {
        parameters: [
          { name: 'documentId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
      delete: operation('Knowledge', 'Delete a document and its chunks', {
        status: '204',
        parameters: [
          { name: 'documentId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
    },
    '/organizations/{organizationId}/knowledge/{documentId}/retry': {
      post: operation('Knowledge', 'Retry failed ingestion', {
        parameters: [
          { name: 'documentId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
    },
    '/organizations/{organizationId}/analytics/overview': {
      get: operation('Analytics', 'Operational overview with real counts'),
    },
    '/organizations/{organizationId}/analytics/trends': {
      get: operation('Analytics', 'Daily ticket and AI volume series'),
    },
    '/organizations/{organizationId}/audit': {
      get: operation('Audit', 'Filterable audit trail'),
    },
    '/organizations/{organizationId}/notifications': {
      get: operation('Notifications', 'Current user notifications'),
    },
    '/organizations/{organizationId}/notifications/read-all': {
      post: operation('Notifications', 'Mark all notifications read'),
    },
    '/organizations/{organizationId}/notifications/{notificationId}/read': {
      post: operation('Notifications', 'Mark one notification read', {
        status: '204',
        parameters: [
          { name: 'notificationId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
    },
    '/organizations/{organizationId}/integrations': {
      get: operation('Integrations', 'List integrations'),
    },
    '/organizations/{organizationId}/integrations/{integrationId}': {
      patch: operation('Integrations', 'Update non-secret integration metadata', {
        parameters: [
          { name: 'integrationId', in: 'path', required: true, schema: { type: 'string' } },
        ],
      }),
    },
  },
  components: {
    securitySchemes: {
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'vo_access' },
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    parameters: {
      organizationId: {
        name: 'organizationId',
        in: 'path',
        required: true,
        schema: { type: 'string' },
        description: 'Organization id whose active membership is verified on every request.',
      },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message', 'requestId'],
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              details: {},
              requestId: { type: 'string' },
            },
          },
        },
      },
      PaginationMeta: {
        type: 'object',
        properties: {
          page: { type: 'integer' },
          pageSize: { type: 'integer' },
          total: { type: 'integer' },
          totalPages: { type: 'integer' },
        },
      },
      Ticket: ticketSchema,
    },
  },
} as const;
