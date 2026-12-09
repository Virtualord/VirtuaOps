import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '@virtuaops/database';
import { createApp } from '../app';
import { ApiClient, PASSWORD, cookieValue, register, uniqueSuffix } from './helpers';

const app = createApp();
const createdEmails: string[] = [];
const createdOrganizationSlugs: string[] = [];

beforeAll(async () => {
  await prisma.$queryRaw`SELECT 1`;
});

afterAll(async () => {
  if (createdOrganizationSlugs.length > 0) {
    await prisma.organization.deleteMany({
      where: { slug: { in: createdOrganizationSlugs } },
    });
  }
  if (createdEmails.length > 0) {
    await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  }
  await prisma.$disconnect();
});

describe('authentication lifecycle', () => {
  it('registers an owner, restores the session and rotates refresh tokens', async () => {
    const client = await ApiClient.create(app);
    const account = await register(client);
    createdEmails.push(account.email);
    createdOrganizationSlugs.push(account.organizationSlug);

    const me = await client.get('/api/v1/auth/me').expect(200);
    expect(me.body.data.user.email).toBe(account.email);
    expect(me.body.data.organizations[0].id).toBe(account.organizationId);
    expect(me.body.data.organizations[0].role).toBe('OWNER');

    const login = await client
      .post('/api/v1/auth/login', { email: account.email, password: PASSWORD })
      .expect(200);
    const oldRefresh = cookieValue(login.headers['set-cookie'], 'vo_refresh');
    expect(oldRefresh).toBeTruthy();

    const rotated = await client.post('/api/v1/auth/refresh').expect(200);
    const newRefresh = cookieValue(rotated.headers['set-cookie'], 'vo_refresh');
    expect(newRefresh).toBeTruthy();
    expect(newRefresh).not.toBe(oldRefresh);
    expect(rotated.body.data.user.email).toBe(account.email);

    // Replaying a consumed refresh token must revoke the whole token family.
    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `vo_refresh=${oldRefresh}; vo_csrf=${client.csrfToken}`)
      .set('x-csrf-token', client.csrfToken)
      .expect(401);
    expect(replay.body.error.code).toBe('TOKEN_REUSED');

    const afterReuse = await client.post('/api/v1/auth/refresh').expect(401);
    expect(afterReuse.body.error.code).toBe('TOKEN_REUSED');
  });

  it('rejects invalid credentials and requires CSRF on mutations', async () => {
    const client = await ApiClient.create(app);
    const suffix = uniqueSuffix();
    const email = `auth-${suffix}@example.test`;
    createdEmails.push(email);

    await client
      .post('/api/v1/auth/register', {
        name: 'CSRF Tester',
        email,
        password: PASSWORD,
        organizationName: `CSRF Org ${suffix}`,
        organizationSlug: `csrf-org-${suffix}`,
      })
      .expect(201);
    createdOrganizationSlugs.push(`csrf-org-${suffix}`);

    const login = await client
      .post('/api/v1/auth/login', { email, password: 'not-the-password' })
      .expect(401);
    expect(login.body.error.code).toBe('INVALID_CREDENTIALS');

    const withoutCsrf = await client.agent
      .post('/api/v1/auth/logout')
      .set('Cookie', `vo_csrf=${client.csrfToken}`)
      .expect(403);
    expect(withoutCsrf.body.error.code).toBe('CSRF_INVALID');
  });

  it('logs out and clears session cookies', async () => {
    const client = await ApiClient.create(app);
    const account = await register(client);
    createdEmails.push(account.email);
    createdOrganizationSlugs.push(account.organizationSlug);

    const logout = await client.post('/api/v1/auth/logout').expect(204);
    const cookies = logout.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((cookie) => cookie.startsWith('vo_access=;'))).toBe(true);
    await client.get('/api/v1/auth/me').expect(401);
  });
});

void randomUUID;
