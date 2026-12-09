export interface SessionUser {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  title?: string | null;
}

export interface SessionOrganization {
  id: string;
  name: string;
  slug: string;
  role: string;
  memberCount?: number;
}

export interface SessionPayload {
  user: SessionUser;
  organizations: SessionOrganization[];
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiList<T> {
  data: T[];
  meta: PaginationMeta;
}

export type QueryValue = string | number | boolean | undefined | null;
export type Query = Record<string, QueryValue>;

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
type FetchLike = typeof fetch;

export interface VirtuaOpsClientConfig {
  apiUrl: string;
  email: string;
  password: string;
  organizationId?: string;
  timeoutMs?: number;
}

export interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  query?: Query;
  /** Prefix the organization path. Defaults to true. */
  scoped?: boolean;
  /** Retry once after refreshing the session on a 401. Defaults to true. */
  retry?: boolean;
}

export class VirtuaOpsApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.name = 'VirtuaOpsApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function encodeQuery(query: Query | undefined): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

function cookieHeaderValue(pair: string): { name: string; value: string } | null {
  const equals = pair.indexOf('=');
  if (equals <= 0) return null;
  return {
    name: pair.slice(0, equals).trim(),
    value:
      pair
        .slice(equals + 1)
        .split(';')[0]
        ?.trim() ?? '',
  };
}

/**
 * Authenticated client that acts as a real VirtuaOps member over the public
 * HTTP API. It never touches the database or bypasses tenant authorization:
 * access and refresh cookies, the CSRF double-submit token and organization
 * scoping are all exercised exactly as they are by the web application.
 */
export class VirtuaOpsApiClient {
  private readonly cookies = new Map<string, string>();
  private readonly apiBase: string;
  private readonly timeoutMs: number;
  private csrfToken: string | null = null;
  private session: SessionPayload | null = null;
  private selectedOrganizationId: string | null;
  private loginInFlight: Promise<void> | null = null;
  private refreshInFlight: Promise<boolean> | null = null;

  constructor(
    private readonly config: VirtuaOpsClientConfig,
    private readonly fetchImpl: FetchLike = fetch,
  ) {
    this.apiBase = `${config.apiUrl.replace(/\/+$/, '')}/api/v1`;
    this.timeoutMs = config.timeoutMs ?? 30_000;
    this.selectedOrganizationId = config.organizationId ?? null;
  }

  get organizationName(): string | null {
    const organization = this.session?.organizations.find(
      (entry) => entry.id === this.selectedOrganizationId,
    );
    return organization?.name ?? null;
  }

  get sessionInfo(): SessionPayload | null {
    return this.session;
  }

  async ensureSession(): Promise<SessionPayload> {
    if (this.session && this.cookies.has('vo_access')) return this.session;
    if (!this.loginInFlight) {
      this.loginInFlight = this.login().finally(() => {
        this.loginInFlight = null;
      });
    }
    await this.loginInFlight;
    if (!this.session) throw new VirtuaOpsApiError(500, 'The workspace session could not start');
    return this.session;
  }

  async getWorkspace(): Promise<{
    user: SessionUser;
    organization: SessionOrganization;
    detail: Record<string, unknown>;
  }> {
    const session = await this.ensureSession();
    const organization = this.requireOrganization(session);
    const detail = await this.requestData<Record<string, unknown>>(
      `/organizations/${encodeURIComponent(organization.id)}`,
      { scoped: false },
    );
    return { user: session.user, organization, detail };
  }

  async requestData<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const payload = await this.request<{ data?: T }>(path, options);
    if (payload === undefined || payload === null || typeof payload !== 'object') {
      throw new VirtuaOpsApiError(500, 'The API returned an unexpected response');
    }
    if (!('data' in payload)) {
      throw new VirtuaOpsApiError(500, 'The API response did not include a data field');
    }
    return payload.data as T;
  }

  async requestList<T>(path: string, options: RequestOptions = {}): Promise<ApiList<T>> {
    const payload = await this.request<ApiList<T>>(path, options);
    if (!payload || !Array.isArray(payload.data) || !payload.meta) {
      throw new VirtuaOpsApiError(500, 'The API returned an unexpected list response');
    }
    return payload;
  }

  async postData<T>(path: string, body: unknown, options: RequestOptions = {}): Promise<T> {
    return this.requestData<T>(path, { ...options, method: 'POST', body });
  }

  async patchData<T>(path: string, body: unknown, options: RequestOptions = {}): Promise<T> {
    return this.requestData<T>(path, { ...options, method: 'PATCH', body });
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    await this.ensureSession();
    const retry = options.retry !== false;
    const method = options.method ?? 'GET';
    const scoped = options.scoped !== false;

    const execute = async (): Promise<Response> => {
      const organizationId = scoped ? this.requireOrganization(this.session!).id : null;
      const requestPath = organizationId
        ? `/organizations/${encodeURIComponent(organizationId)}${path}`
        : path;
      const headers = await this.headers(method);
      return this.fetchImpl(this.buildUrl(requestPath, options.query), {
        method,
        headers,
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    };

    let response = await execute();
    if (response.status === 401 && retry) {
      const recovered = await this.recoverSession();
      if (!recovered) {
        throw new VirtuaOpsApiError(401, 'The workspace session expired and could not be renewed');
      }
      response = await execute();
    }

    this.captureCookies(response);
    if (!response.ok) throw await this.toError(response);
    return (await this.readBody(response)) as T;
  }

  private async login(): Promise<void> {
    await this.ensureCsrf(true);
    const response = await this.fetchImpl(this.buildUrl('/auth/login'), {
      method: 'POST',
      headers: this.baseHeaders(true),
      body: JSON.stringify({ email: this.config.email, password: this.config.password }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    this.captureCookies(response);
    if (!response.ok) throw await this.toError(response);

    const payload = (await this.readBody(response)) as { data?: SessionPayload };
    if (!payload.data?.user || !Array.isArray(payload.data.organizations)) {
      throw new VirtuaOpsApiError(500, 'Login succeeded but the session payload was invalid');
    }
    this.session = payload.data;
    this.selectOrganization(this.session);
  }

  private async refresh(): Promise<boolean> {
    if (!this.cookies.has('vo_refresh')) return false;
    try {
      await this.ensureCsrf();
      const response = await this.fetchImpl(this.buildUrl('/auth/refresh'), {
        method: 'POST',
        headers: this.baseHeaders(true),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      this.captureCookies(response);
      if (!response.ok) return false;
      const payload = (await this.readBody(response)) as { data?: SessionPayload };
      if (!payload.data?.user) return false;
      this.session = payload.data;
      this.selectOrganization(this.session, false);
      return true;
    } catch {
      return false;
    }
  }

  private async recoverSession(): Promise<boolean> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.refresh().finally(() => {
        this.refreshInFlight = null;
      });
    }
    const refreshed = await this.refreshInFlight;
    if (refreshed) return true;

    // The refresh token was rejected. Fall back to a fresh credential login
    // once; this is what a long-running MCP process needs after a revocation.
    this.session = null;
    try {
      await this.ensureSession();
      return Boolean(this.session);
    } catch {
      return false;
    }
  }

  private selectOrganization(session: SessionPayload, strict = true): void {
    if (session.organizations.length === 0) {
      throw new VirtuaOpsApiError(403, 'This account does not belong to any organization');
    }
    if (this.selectedOrganizationId) {
      const configured = session.organizations.find(
        (organization) => organization.id === this.selectedOrganizationId,
      );
      if (configured) return;
      if (strict) {
        throw new VirtuaOpsApiError(
          403,
          'MCP_ORGANIZATION_ID does not match an organization available to this account',
        );
      }
    }
    this.selectedOrganizationId = session.organizations[0]?.id ?? null;
  }

  private requireOrganization(session: SessionPayload): SessionOrganization {
    const organization = session.organizations.find(
      (entry) => entry.id === this.selectedOrganizationId,
    );
    if (!organization) {
      throw new VirtuaOpsApiError(403, 'No organization is selected for this MCP session');
    }
    return organization;
  }

  private async ensureCsrf(force = false): Promise<string> {
    if (!force) {
      const cookie = this.cookies.get('vo_csrf');
      if (this.csrfToken && cookie) return this.csrfToken;
    }
    this.csrfToken = null;
    const response = await this.fetchImpl(this.buildUrl('/auth/csrf'), {
      method: 'GET',
      headers: this.baseHeaders(false),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    this.captureCookies(response);
    if (!response.ok) throw await this.toError(response);
    const payload = (await this.readBody(response)) as { data?: { token?: string } };
    const token = payload.data?.token ?? this.cookies.get('vo_csrf');
    if (!token) throw new VirtuaOpsApiError(500, 'The CSRF token was not issued');
    this.csrfToken = token;
    return token;
  }

  private async headers(method: HttpMethod): Promise<Record<string, string>> {
    const mutating = method !== 'GET';
    return this.baseHeaders(mutating);
  }

  private baseHeaders(withCsrf: boolean): Record<string, string> {
    const headers: Record<string, string> = {
      accept: 'application/json',
    };
    if (withCsrf) {
      headers['content-type'] = 'application/json';
      if (this.csrfToken) headers['x-csrf-token'] = this.csrfToken;
    }
    if (this.cookies.size > 0) {
      headers.cookie = [...this.cookies.entries()]
        .map(([name, value]) => `${name}=${value}`)
        .join('; ');
    }
    return headers;
  }

  private buildUrl(path: string, query?: Query): string {
    return `${this.apiBase}${path}${encodeQuery(query)}`;
  }

  private captureCookies(response: Response): void {
    const setCookies =
      typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const parsed = cookieHeaderValue(raw);
      if (!parsed) continue;
      if (parsed.value === '' || /max-age=0/i.test(raw)) this.cookies.delete(parsed.name);
      else this.cookies.set(parsed.name, parsed.value);
      if (parsed.name === 'vo_csrf' && parsed.value !== '') this.csrfToken = parsed.value;
    }
  }

  private async readBody(response: Response): Promise<unknown> {
    if (response.status === 204) return undefined;
    const text = await response.text();
    if (!text) return undefined;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }

  private async toError(response: Response): Promise<VirtuaOpsApiError> {
    const payload = await this.readBody(response).catch(() => undefined);
    const record =
      payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
    const error =
      record?.error && typeof record.error === 'object'
        ? (record.error as Record<string, unknown>)
        : null;
    const message =
      (typeof error?.message === 'string' && error.message) ||
      (response.status === 401
        ? 'The VirtuaOps session is not authorized'
        : `VirtuaOps API request failed with status ${response.status}`);
    return new VirtuaOpsApiError(
      response.status,
      message,
      typeof error?.code === 'string' ? error.code : undefined,
      error?.details,
    );
  }
}
