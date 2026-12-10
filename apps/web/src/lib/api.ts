import { resolveServiceUrl } from './service-url';
import type { ApiData, ApiList, Session } from './types';

export const API_URL = resolveServiceUrl(
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1',
);

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

type QueryValue = string | number | boolean | string[] | undefined | null;
type Query = Record<string, QueryValue>;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Query;
  formData?: FormData;
  signal?: AbortSignal;
  skipRefresh?: boolean;
}

let unauthorizedHandler: (() => void) | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let csrfInFlight: Promise<string> | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Mints a fresh W3C traceparent per API call. Without a browser tracer
 * provider this cannot join a distributed trace, but it lets the API start
 * a properly parented server span per request instead of an unlinked one.
 */
export function newTraceparent(): string {
  return `00-${randomHex(16)}-${randomHex(8)}-01`;
}

function buildUrl(path: string, query?: Query): string {
  const url = `${API_URL}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, item);
    } else {
      params.set(key, String(value));
    }
  }
  const serialized = params.toString();
  return serialized ? `${url}?${serialized}` : url;
}

export async function ensureCsrfToken(force = false): Promise<string> {
  const existing = readCookie('vo_csrf');
  if (existing && !force) return existing;
  if (csrfInFlight) return csrfInFlight;

  csrfInFlight = (async () => {
    const response = await fetch(`${API_URL}/auth/csrf`, {
      credentials: 'include',
      headers: { accept: 'application/json', traceparent: newTraceparent() },
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new ApiError(response.status, 'CSRF_UNAVAILABLE', 'Could not prepare a secure request');
    }
    const payload = (await response.json()) as ApiData<{ token: string }>;
    return payload.data.token;
  })().finally(() => {
    csrfInFlight = null;
  });

  return csrfInFlight;
}

export async function attemptRefresh(): Promise<boolean> {
  return refreshSession();
}

async function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const token = await ensureCsrfToken();
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          accept: 'application/json',
          'x-csrf-token': token,
          traceparent: newTraceparent(),
        },
      });
      if (!response.ok) return false;
      await ensureCsrfToken(true);
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function parseResponse(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

async function perform<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    accept: 'application/json',
    traceparent: newTraceparent(),
  };
  const mutating = method !== 'GET';

  if (mutating) {
    headers['x-csrf-token'] = await ensureCsrfToken();
  }
  if (options.body !== undefined && !options.formData) {
    headers['content-type'] = 'application/json';
  }

  const response = await fetch(buildUrl(path, options.query), {
    method,
    credentials: 'include',
    headers,
    body:
      options.formData ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
    signal: options.signal,
  });

  if (response.status === 401 && !options.skipRefresh) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return perform<T>(path, { ...options, skipRefresh: true });
    }
    unauthorizedHandler?.();
  }

  const payload = await parseResponse(response);

  if (!response.ok) {
    const error =
      payload && typeof payload === 'object' && 'error' in payload
        ? (
            payload as {
              error: { code?: string; message?: string; details?: unknown; requestId?: string };
            }
          ).error
        : null;
    throw new ApiError(
      response.status,
      error?.code ?? 'REQUEST_FAILED',
      error?.message ?? `The request failed with status ${response.status}`,
      error?.details,
      error?.requestId,
    );
  }

  return payload as T;
}

export function organizationPath(organizationId: string, path = ''): string {
  return `/organizations/${encodeURIComponent(organizationId)}${path}`;
}

export const api = {
  get<T>(path: string, query?: Query, signal?: AbortSignal): Promise<T> {
    return perform<T>(path, { query, signal });
  },
  getList<T>(path: string, query?: Query, signal?: AbortSignal): Promise<ApiList<T>> {
    return perform<ApiList<T>>(path, { query, signal });
  },
  getData<T>(path: string, query?: Query, signal?: AbortSignal): Promise<T> {
    return perform<ApiData<T>>(path, { query, signal }).then((payload) => payload.data);
  },
  post<T>(path: string, body?: unknown): Promise<T> {
    return perform<T>(path, { method: 'POST', body });
  },
  postData<T>(path: string, body?: unknown): Promise<T> {
    return perform<ApiData<T>>(path, { method: 'POST', body }).then((payload) => payload.data);
  },
  patchData<T>(path: string, body?: unknown): Promise<T> {
    return perform<ApiData<T>>(path, { method: 'PATCH', body }).then((payload) => payload.data);
  },
  delete<T>(path: string): Promise<T> {
    return perform<T>(path, { method: 'DELETE' });
  },
  upload<T>(path: string, formData: FormData): Promise<T> {
    return perform<ApiData<T>>(path, { method: 'POST', formData }).then((payload) => payload.data);
  },
  session(): Promise<Session> {
    return perform<ApiData<Session>>('/auth/me', { skipRefresh: true }).then(
      (payload) => payload.data,
    );
  },
  login(input: { email: string; password: string }): Promise<Session> {
    return perform<ApiData<Session>>('/auth/login', {
      method: 'POST',
      body: input,
      skipRefresh: true,
    }).then((payload) => payload.data);
  },
  register(input: {
    name: string;
    email: string;
    password: string;
    organizationName: string;
    organizationSlug?: string;
  }): Promise<Session> {
    return perform<ApiData<Session>>('/auth/register', {
      method: 'POST',
      body: input,
      skipRefresh: true,
    }).then((payload) => payload.data);
  },
  async logout(): Promise<void> {
    await perform<null>('/auth/logout', { method: 'POST', skipRefresh: true });
  },
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong';
}
