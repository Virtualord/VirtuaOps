import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

/**
 * Ticket API load smoke test (read-mostly). Authentication happens once in
 * setup() and the session cookies are replayed per VU — logging in per
 * iteration would (correctly) trip the API auth rate limiter.
 *
 * Run against a seeded local stack:
 *   BASE_URL=http://localhost:4000 \
 *   E2E_EMAIL=demo@virtuaops.ai E2E_PASSWORD=VirtuaOps!2026 \
 *   k6 run scripts/load/tickets.k6.js
 *
 * For a same-origin Caddy deployment set BASE_URL to that origin instead.
 * Optional: ORG_ID (defaults to the first membership from the login
 * response), VUS and DURATION for the ramping scenario. This is a
 * smoke/load sanity script, not a benchmark claim: thresholds below are
 * pass/fail gates for a local demo stack only.
 */
const BASE_URL = (__ENV.BASE_URL || 'http://localhost:4000').replace(/\/+$/, '');
const EMAIL = __ENV.E2E_EMAIL || 'demo@virtuaops.ai';
const PASSWORD = __ENV.E2E_PASSWORD || 'VirtuaOps!2026';
const VUS = Number(__ENV.VUS || 10);
const DURATION = __ENV.DURATION || '1m';

const ticketListDuration = new Trend('ticket_list_duration_ms', true);
const loginFailures = new Counter('login_failures');

export const options = {
  scenarios: {
    tickets: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '10s', target: VUS },
        { duration: DURATION, target: VUS },
        { duration: '10s', target: 0 },
      ],
      gracefulStop: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<800'],
    ticket_list_duration_ms: ['p(95)<500'],
    login_failures: ['count==0'],
  },
};

function json(response) {
  try {
    return JSON.parse(response.body);
  } catch {
    return null;
  }
}

/** Parses `name=value` pairs out of Set-Cookie headers without echoing values. */
function cookiePairs(response) {
  const header = response.headers['Set-Cookie'] || response.headers['Set-cookie'] || [];
  const lines = Array.isArray(header) ? header : [header];
  const pairs = {};
  for (const line of lines) {
    const first = String(line).split(';')[0] || '';
    const eq = first.indexOf('=');
    if (eq > 0) pairs[first.slice(0, eq).trim()] = first.slice(eq + 1).trim();
  }
  return pairs;
}

export function setup() {
  const jar = http.cookieJar();
  const csrfResponse = http.get(`${BASE_URL}/api/v1/auth/csrf`, {
    headers: { accept: 'application/json' },
    cookies: jar.jar,
  });
  const csrfBody = json(csrfResponse);
  const token = csrfBody && csrfBody.data ? csrfBody.data.token : '';

  const loginResponse = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    {
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...(token ? { 'x-csrf-token': token } : {}),
      },
      cookies: jar.jar,
    },
  );
  const ok = check(loginResponse, { 'setup login succeeded': (r) => r.status === 200 });
  if (!ok) {
    loginFailures.add(1);
    fail(`setup login failed with ${loginResponse.status}`);
  }

  const session = json(loginResponse);
  const organizations = session && session.data ? session.data.organizations : null;
  const orgId = __ENV.ORG_ID || (organizations && organizations[0] ? organizations[0].id : null);
  if (!orgId) fail('no organization available for the test user');

  const cookies = { ...cookiePairs(csrfResponse), ...cookiePairs(loginResponse) };
  return { orgId, cookies };
}

export default function (data) {
  const jar = http.cookieJar();
  for (const [name, value] of Object.entries(data.cookies)) {
    jar.set(BASE_URL, name, value);
  }
  const params = {
    headers: { accept: 'application/json' },
    cookies: jar.jar,
  };

  const health = http.get(`${BASE_URL}/health/ready`, params);
  check(health, { 'health ready': (r) => r.status === 200 });

  const started = Date.now();
  const tickets = http.get(
    `${BASE_URL}/api/v1/organizations/${data.orgId}/tickets?limit=20`,
    params,
  );
  ticketListDuration.add(Date.now() - started);
  check(tickets, {
    'ticket list ok': (r) => r.status === 200,
    'ticket list is paged': (r) => {
      const body = json(r);
      return body !== null && Array.isArray(body.data);
    },
  });

  sleep(0.5);
}
