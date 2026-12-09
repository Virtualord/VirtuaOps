import { randomBytes } from 'node:crypto';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../app';

export const PASSWORD = 'VirtuaOps!2026test';

type TestAgent = ReturnType<typeof request.agent>;

export function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
}

export class ApiClient {
  readonly agent: TestAgent;
  private csrf = '';

  constructor(app: Express) {
    this.agent = request.agent(app);
  }

  static async create(app: Express = createApp()): Promise<ApiClient> {
    const client = new ApiClient(app);
    await client.refreshCsrf();
    return client;
  }

  async refreshCsrf(): Promise<string> {
    const response = await this.agent.get('/api/v1/auth/csrf').expect(200);
    this.csrf = response.body.data.token as string;
    return this.csrf;
  }

  get(url: string) {
    return this.agent.get(url);
  }

  post(url: string, body?: unknown) {
    return this.agent
      .post(url)
      .set('x-csrf-token', this.csrf)
      .send((body ?? {}) as object);
  }

  patch(url: string, body?: unknown) {
    return this.agent
      .patch(url)
      .set('x-csrf-token', this.csrf)
      .send((body ?? {}) as object);
  }

  delete(url: string) {
    return this.agent.delete(url).set('x-csrf-token', this.csrf);
  }

  get csrfToken(): string {
    return this.csrf;
  }
}

export interface RegisteredAccount {
  userId: string;
  organizationId: string;
  organizationSlug: string;
  email: string;
  name: string;
}

export async function register(
  client: ApiClient,
  options: { name?: string; email?: string; organizationName?: string; slug?: string } = {},
): Promise<RegisteredAccount> {
  const suffix = uniqueSuffix();
  const email = options.email ?? `owner-${suffix}@example.test`;
  const name = options.name ?? 'Test Owner';
  const organizationName = options.organizationName ?? `Test Workspace ${suffix}`;
  const slug = options.slug ?? `test-workspace-${suffix}`;

  const response = await client
    .post('/api/v1/auth/register', {
      name,
      email,
      password: PASSWORD,
      organizationName,
      organizationSlug: slug,
    })
    .expect(201);

  const organization = response.body.data.organizations[0] as { id: string; slug: string };
  return {
    userId: response.body.data.user.id as string,
    organizationId: organization.id,
    organizationSlug: organization.slug,
    email,
    name,
  };
}

export function cookieValue(setCookie: string[] | string | undefined, name: string): string | null {
  if (!setCookie) return null;
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
  for (const cookie of cookies) {
    const [pair] = cookie.split(';');
    if (!pair) continue;
    const index = pair.indexOf('=');
    if (index <= 0) continue;
    if (pair.slice(0, index).trim() === name) {
      return decodeURIComponent(pair.slice(index + 1));
    }
  }
  return null;
}
