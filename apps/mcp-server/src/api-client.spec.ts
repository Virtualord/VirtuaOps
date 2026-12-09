import { describe, expect, it, vi } from 'vitest';
import { VirtuaOpsApiClient, VirtuaOpsApiError } from './api-client';

interface RecordedCall {
  url: string;
  method: string;
  headers: Headers;
  body?: string;
}

type Handler = (call: RecordedCall) => Response | Promise<Response>;

function jsonResponse(body: unknown, init: ResponseInit & { cookies?: string[] } = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json');
  for (const cookie of init.cookies ?? []) headers.append('set-cookie', cookie);
  return new Response(JSON.stringify(body), { status: init.status ?? 200, headers });
}

function session(organizationIds: string[] = ['org-1']) {
  return {
    user: { id: 'user-1', name: 'Aditya Patkar', email: 'demo@virtuaops.ai' },
    organizations: organizationIds.map((id) => ({
      id,
      name: `Workspace ${id}`,
      slug: id,
      role: 'ADMIN',
    })),
  };
}

const loginCookies = [
  'vo_access=access-1; Path=/; HttpOnly; SameSite=Lax',
  'vo_refresh=refresh-1; Path=/; HttpOnly; SameSite=Lax',
];

function createHarness(handler: Handler) {
  const calls: RecordedCall[] = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const call: RecordedCall = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? init.body : undefined,
    };
    calls.push(call);
    return handler(call);
  });

  const client = new VirtuaOpsApiClient(
    {
      apiUrl: 'http://api.test',
      email: 'demo@virtuaops.ai',
      password: 'correct-horse-battery',
      organizationId: 'org-1',
    },
    fetchImpl as unknown as typeof fetch,
  );
  return { client, calls, fetchImpl };
}

/** The three bootstrap calls every fresh client makes. */
function bootstrapHandler(): Handler {
  return (call) => {
    const path = new URL(call.url).pathname;
    if (path === '/api/v1/auth/csrf') {
      return jsonResponse(
        { data: { token: 'csrf-1' } },
        { cookies: ['vo_csrf=csrf-1; Path=/; SameSite=Lax'] },
      );
    }
    if (path === '/api/v1/auth/login') {
      expect(call.method).toBe('POST');
      expect(call.headers.get('x-csrf-token')).toBe('csrf-1');
      return jsonResponse({ data: session() }, { cookies: loginCookies });
    }
    if (path === '/api/v1/organizations/org-1') {
      return jsonResponse({ data: { id: 'org-1', role: 'ADMIN', permissions: ['tickets:read'] } });
    }
    if (path === '/api/v1/organizations/org-1/tickets') {
      return jsonResponse({
        data: [{ id: 'ticket-1', number: 1032 }],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });
    }
    return jsonResponse({ error: { message: `Unhandled ${path}` } }, { status: 404 });
  };
}

describe('VirtuaOpsApiClient', () => {
  it('bootstraps CSRF, signs in and scopes requests to the selected organization', async () => {
    const { client, calls } = createHarness(bootstrapHandler());

    const workspace = await client.getWorkspace();
    expect(workspace.user.email).toBe('demo@virtuaops.ai');
    expect(workspace.organization.id).toBe('org-1');
    expect(workspace.detail).toMatchObject({ id: 'org-1', role: 'ADMIN' });
    expect(client.organizationName).toBe('Workspace org-1');

    const page = await client.requestList<{ id: string }>('/tickets', {
      query: { status: 'OPEN', page: 2, empty: '' },
    });
    expect(page.meta.total).toBe(1);

    const listCall = calls.find((call) => call.url.includes('/tickets'))!;
    expect(new URL(listCall.url).searchParams.get('status')).toBe('OPEN');
    expect(new URL(listCall.url).searchParams.get('page')).toBe('2');
    expect(new URL(listCall.url).searchParams.has('empty')).toBe(false);
    expect(listCall.headers.get('cookie')).toContain('vo_access=access-1');
    expect(listCall.headers.get('cookie')).toContain('vo_refresh=refresh-1');
    expect(listCall.headers.get('x-csrf-token')).toBeNull();
  });

  it('sends the CSRF header on writes and never duplicates the organization prefix', async () => {
    const handler = bootstrapHandler();
    const { client, calls } = createHarness((call) => {
      if (call.url.endsWith('/customers') && call.method === 'POST') {
        expect(call.headers.get('x-csrf-token')).toBe('csrf-1');
        expect(JSON.parse(call.body!)).toEqual({ name: 'Meenal Bansal' });
        return jsonResponse({ data: { id: 'customer-9' } });
      }
      return handler(call);
    });

    await client.ensureSession();
    const created = await client.postData<{ id: string }>('/customers', { name: 'Meenal Bansal' });
    expect(created.id).toBe('customer-9');

    const write = calls.find((call) => call.method === 'POST' && call.url.endsWith('/customers'))!;
    expect(new URL(write.url).pathname).toBe('/api/v1/organizations/org-1/customers');
  });

  it('refreshes an expired access token once and retries the original request', async () => {
    let ticketAttempts = 0;
    let refreshes = 0;
    const handler: Handler = (call) => {
      const path = new URL(call.url).pathname;
      if (path === '/api/v1/auth/csrf') {
        return jsonResponse(
          { data: { token: 'csrf-1' } },
          { cookies: ['vo_csrf=csrf-1; Path=/; SameSite=Lax'] },
        );
      }
      if (path === '/api/v1/auth/login') {
        return jsonResponse({ data: session() }, { cookies: loginCookies });
      }
      if (path === '/api/v1/auth/refresh') {
        refreshes += 1;
        expect(call.headers.get('x-csrf-token')).toBe('csrf-1');
        return jsonResponse(
          { data: session() },
          {
            cookies: [
              'vo_access=access-2; Path=/; HttpOnly; SameSite=Lax',
              'vo_refresh=refresh-2; Path=/; HttpOnly; SameSite=Lax',
            ],
          },
        );
      }
      if (path === '/api/v1/organizations/org-1/tickets') {
        ticketAttempts += 1;
        if (ticketAttempts === 1) {
          expect(call.headers.get('cookie')).toContain('vo_access=access-1');
          return jsonResponse({ error: { code: 'AUTH_EXPIRED' } }, { status: 401 });
        }
        expect(call.headers.get('cookie')).toContain('vo_access=access-2');
        expect(call.headers.get('cookie')).toContain('vo_refresh=refresh-2');
        return jsonResponse({
          data: [],
          meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
        });
      }
      return jsonResponse({ error: { message: `Unhandled ${path}` } }, { status: 404 });
    };

    const { client } = createHarness(handler);
    const page = await client.requestList('/tickets');
    expect(page.data).toEqual([]);
    expect(refreshes).toBe(1);
    expect(ticketAttempts).toBe(2);
  });

  it('falls back to a fresh sign-in when the refresh token was revoked', async () => {
    let logins = 0;
    let ticketAttempts = 0;
    const handler: Handler = (call) => {
      const path = new URL(call.url).pathname;
      if (path === '/api/v1/auth/csrf') {
        return jsonResponse(
          { data: { token: `csrf-${logins + 1}` } },
          { cookies: [`vo_csrf=csrf-${logins + 1}; Path=/; SameSite=Lax`] },
        );
      }
      if (path === '/api/v1/auth/login') {
        logins += 1;
        return jsonResponse(
          { data: session() },
          {
            cookies: [
              `vo_access=access-${logins}; Path=/; HttpOnly; SameSite=Lax`,
              `vo_refresh=refresh-${logins}; Path=/; HttpOnly; SameSite=Lax`,
            ],
          },
        );
      }
      if (path === '/api/v1/auth/refresh') {
        return jsonResponse(
          { error: { code: 'REFRESH_REUSED' } },
          {
            status: 401,
            cookies: ['vo_refresh=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'],
          },
        );
      }
      if (path === '/api/v1/organizations/org-1/tickets') {
        ticketAttempts += 1;
        if (ticketAttempts === 1) {
          return jsonResponse({ error: { code: 'AUTH_EXPIRED' } }, { status: 401 });
        }
        expect(call.headers.get('cookie')).toContain('vo_access=access-2');
        return jsonResponse({
          data: [],
          meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
        });
      }
      return jsonResponse({ error: { message: `Unhandled ${path}` } }, { status: 404 });
    };

    const { client } = createHarness(handler);
    await client.requestList('/tickets');
    expect(logins).toBe(2);
    expect(ticketAttempts).toBe(2);
  });

  it('rejects an organization the signed-in account cannot access', async () => {
    const { client } = createHarness((call) => {
      const path = new URL(call.url).pathname;
      if (path === '/api/v1/auth/csrf') {
        return jsonResponse(
          { data: { token: 'csrf-1' } },
          { cookies: ['vo_csrf=csrf-1; Path=/; SameSite=Lax'] },
        );
      }
      if (path === '/api/v1/auth/login') {
        return jsonResponse({ data: session(['org-other']) }, { cookies: loginCookies });
      }
      return jsonResponse({ error: { message: 'unexpected' } }, { status: 404 });
    });

    await expect(client.ensureSession()).rejects.toMatchObject({
      status: 403,
      message: expect.stringContaining('MCP_ORGANIZATION_ID'),
    });
  });

  it('surfaces API error messages and codes', async () => {
    const { client } = createHarness((call) => {
      const path = new URL(call.url).pathname;
      if (path === '/api/v1/auth/csrf') {
        return jsonResponse(
          { data: { token: 'csrf-1' } },
          { cookies: ['vo_csrf=csrf-1; Path=/; SameSite=Lax'] },
        );
      }
      if (path === '/api/v1/auth/login') {
        return jsonResponse(
          {
            error: {
              code: 'AUTH_INVALID_CREDENTIALS',
              message: 'Email or password is incorrect',
            },
          },
          { status: 401 },
        );
      }
      return jsonResponse({ error: { message: 'unexpected' } }, { status: 404 });
    });

    const error = await client.ensureSession().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(VirtuaOpsApiError);
    expect(error).toMatchObject({
      status: 401,
      code: 'AUTH_INVALID_CREDENTIALS',
      message: 'Email or password is incorrect',
    });
  });
});
