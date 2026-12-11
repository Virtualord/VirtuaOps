import { expect, test, type Page } from '@playwright/test';

const DEMO_EMAIL = process.env.E2E_EMAIL ?? 'demo@virtuaops.ai';
const DEMO_PASSWORD = process.env.E2E_PASSWORD ?? 'VirtuaOps!2026';
/** API origin for direct test requests; set to the page origin for same-origin (Caddy) deployments. */
const E2E_API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';

async function login(page: Page): Promise<void> {
  // Reuses the setup project's storageState when present; falls back to a
  // full UI login when run without it.
  await page.goto('/');
  const redirectedToLogin = await page
    .waitForURL(/\/login$/, { timeout: 3_000 })
    .then(() => true)
    .catch(() => false);
  if (redirectedToLogin) {
    await page.getByLabel('Work email', { exact: true }).fill(DEMO_EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
  }
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
}

async function csrfToken(page: Page): Promise<string> {
  const cookies = await page.context().cookies();
  const cookie = cookies.find((entry) => entry.name === 'vo_csrf');
  if (!cookie) throw new Error('CSRF cookie not present after login');
  return cookie.value;
}

async function apiJson<T>(
  page: Page,
  path: string,
  init: { method?: string; body?: string } = {},
): Promise<T> {
  const token = await csrfToken(page);
  const response = await page.request.fetch(`${E2E_API_URL}${path}`, {
    method: init.method ?? 'GET',
    data: init.body,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'x-csrf-token': token,
    },
  });
  if (!response.ok()) {
    throw new Error(`${init.method ?? 'GET'} ${path} failed with ${response.status()}`);
  }
  return (await response.json()) as T;
}

interface SessionData {
  organizations: Array<{ id: string; name: string }>;
}

interface TicketData {
  id: string;
  number: number;
}

test.describe.configure({ mode: 'serial' });

test.describe('unauthenticated login', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('login rejects wrong credentials and accepts the demo account', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Work email', { exact: true }).fill(DEMO_EMAIL);
    await page.getByLabel('Password', { exact: true }).fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('div[role="alert"]').first()).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    await login(page);
    await expect(page.getByRole('heading', { name: /queue is/i }).first()).toBeVisible();
  });
});

test('organization switching changes the active workspace', async ({ page }) => {
  await login(page);
  const switcher = page.getByRole('button', { name: 'Switch organization' });
  await expect(switcher).toBeVisible();
  await switcher.click();
  const otherName =
    (await page.getByRole('menuitem', { name: /Deccan Pantry/ }).count()) > 0
      ? 'Deccan Pantry'
      : 'Kaveri Organics';
  const other = page.getByRole('menuitem', { name: new RegExp(otherName) }).first();
  await expect(other).toBeVisible();
  await other.click();
  await expect(switcher).toContainText(otherName);

  // Switch back to the seeded primary workspace for later tests.
  await switcher.click();
  await page
    .getByRole('menuitem', { name: /Narmada Home & Living/ })
    .first()
    .click();
  await expect(switcher).toContainText('Narmada Home & Living');
});

let createdTicketId = '';
let createdSubject = '';

test('ticket creation opens a ticket and starts an AI investigation', async ({ page }) => {
  await login(page);
  await page.goto('/tickets');
  await page.getByRole('button', { name: 'New ticket' }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  const customerSelect = page.getByLabel('Customer', { exact: true });
  await expect(customerSelect).toBeVisible();
  // First real option after the placeholder.
  const values = await customerSelect
    .locator('option')
    .evaluateAll((options) =>
      options.map((option) => (option as HTMLOptionElement).value).filter(Boolean),
    );
  expect(values.length).toBeGreaterThan(0);
  await customerSelect.selectOption(values[0]!);

  createdSubject = `E2E delivery question ${Date.now()}`;
  await page.getByLabel('Subject').fill(createdSubject);
  await page
    .getByLabel('Conversation')
    .fill('My order has not arrived yet and tracking has not moved for two days. Please help.');
  await page.getByRole('button', { name: 'Open and investigate' }).click();

  await expect(page).toHaveURL(/\/tickets\/[A-Za-z0-9_-]+$/, { timeout: 30_000 });
  createdTicketId = page.url().split('/tickets/')[1] ?? '';
  expect(createdTicketId).not.toBe('');
  await expect(page.getByRole('heading', { name: createdSubject })).toBeVisible();

  // The worker (mock provider in test stacks) should complete the run and
  // post its investigation message into the conversation.
  await expect
    .poll(
      async () => {
        const body = await page.locator('body').innerText();
        return body.includes('AI investigation complete');
      },
      { timeout: 120_000 },
    )
    .toBe(true);
});

test('Investigate button queues a fresh investigation on an existing ticket', async ({ page }) => {
  test.skip(!createdTicketId, 'requires the ticket created by the previous test');
  await login(page);
  await page.goto(`/tickets/${createdTicketId}`);
  const button = page.getByRole('button', { name: /Investigate|Investigating/ }).first();
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await button.click();
  await expect
    .poll(async () => page.getByText('AI investigation complete').count(), {
      timeout: 120_000,
    })
    .toBeGreaterThan(1);
});

test('approval flow: API-created refund waits, then a human approves it in the UI', async ({
  page,
}) => {
  await login(page);
  const session = await apiJson<{ data: SessionData }>(page, '/api/v1/auth/me');
  const org = session.data.organizations[0];
  expect(org).toBeDefined();

  const orders = await apiJson<{
    data: Array<{ id: string; orderNumber: string; customerId: string }>;
  }>(page, `/api/v1/organizations/${org!.id}/orders?limit=20`);
  const order = orders.data[0];
  expect(order).toBeDefined();
  // The API requires the ticket order to belong to the ticket customer.
  const customerId = order!.customerId;
  expect(customerId).toBeDefined();

  const ticket = await apiJson<{ data: TicketData }>(
    page,
    `/api/v1/organizations/${org!.id}/tickets`,
    {
      method: 'POST',
      body: JSON.stringify({
        customerId,
        orderId: order!.id,
        subject: `E2E refund request ${Date.now()}`,
        description: `I returned order ${order!.orderNumber} and inspection passed. Where is my refund?`,
        priority: 'HIGH',
        category: 'REFUND_REQUEST',
        channel: 'EMAIL',
      }),
    },
  );

  let approvalId = '';
  await expect
    .poll(
      async () => {
        const approvals = await apiJson<{
          data: Array<{ id: string; status: string; runId: string | null }>;
        }>(page, `/api/v1/organizations/${org!.id}/approvals?ticketId=${ticket.data.id}&limit=5`);
        const pending = approvals.data.find(
          (approval) => approval.status === 'PENDING' && approval.runId,
        );
        approvalId = pending?.id ?? '';
        return Boolean(pending);
      },
      { timeout: 120_000 },
    )
    .toBe(true);

  await page.goto('/approvals');
  // Desktop table: the proposed-action button carries the order number. The
  // mobile list renders the same approval in a `md:hidden` subtree, so
  // text locators can resolve to the hidden copy first.
  await page
    .getByRole('button', { name: new RegExp(order!.orderNumber) })
    .first()
    .click();
  await expect(page.getByText('A person must decide')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Approve action' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Confirm approval' }).click();

  expect(approvalId).not.toBe('');
  await expect
    .poll(
      async () => {
        const approval = await apiJson<{ data: { status: string } }>(
          page,
          `/api/v1/organizations/${org!.id}/approvals/${approvalId}`,
        );
        return approval.data.status;
      },
      { timeout: 90_000 },
    )
    .toBe('EXECUTED');
});

test('knowledge upload by pasting policy text makes the document visible', async ({ page }) => {
  await login(page);
  await page.goto('/knowledge');
  await page.getByRole('button', { name: 'Add document' }).first().click();
  const title = `E2E policy ${Date.now()}`;
  await page.getByLabel('Title').fill(title);
  await page.getByRole('button', { name: 'Paste text' }).click();
  await page
    .getByLabel('Policy content')
    .fill(
      'Refunds for returned items are reviewed within five business days. Dormant orders above the approval threshold require a manager decision before execution.',
    );
  await page.getByRole('button', { name: 'Add and index' }).click();
  await expect(page.getByText(title)).toBeVisible({ timeout: 30_000 });
});

test('ticket resolution via the status control', async ({ page }) => {
  test.skip(!createdTicketId, 'requires the ticket created earlier in this file');
  await login(page);
  await page.goto(`/tickets/${createdTicketId}`);
  await page.getByLabel('Change ticket status').selectOption('RESOLVED');
  await expect(page.getByLabel('Change ticket status')).toHaveValue('RESOLVED', {
    timeout: 30_000,
  });
});

test('Indian currency is displayed on the orders page', async ({ page }) => {
  await login(page);
  await page.goto('/orders');
  await expect(page.locator('body')).toContainText('₹', { timeout: 30_000 });
});
