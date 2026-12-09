import { describe, expect, it } from 'vitest';
import {
  DEMO_GSTIN_PREFIX,
  DEMO_TRACKING_REFERENCE_PREFIX,
  isValidIndianPhone,
  isValidIndianPinCode,
  isValidMoney,
  SIMULATED_CARRIERS,
  SUPPORTED_PAYMENT_METHODS,
} from '@virtuaops/shared';
import { CUSTOMERS } from './customers';
import { PRODUCTS } from './products';
import { ORDERS } from './orders';
import { TICKETS } from './tickets';
import { knowledgeDocuments } from './knowledge';
import { APPROVALS, AI_RUNS, AUDIT_LOGS, INTEGRATIONS, NOTIFICATIONS } from './ai';
import { DEMO_EMAIL, EMPLOYEES, ORGANIZATIONS } from './organizations';
import { DEMO_ORG_SLUGS, LEGACY_DEMO_ORG_SLUGS, type DemoOrgSlug } from './types';

const slugs = [...DEMO_ORG_SLUGS] as DemoOrgSlug[];

describe('India-first demo data', () => {
  it('defines exactly three Indian demo organizations', () => {
    expect(ORGANIZATIONS).toHaveLength(3);
    expect(ORGANIZATIONS.map((org) => org.slug)).toEqual(slugs);
    for (const org of ORGANIZATIONS) {
      expect(org.locale).toBe('en-IN');
      expect(org.currency).toBe('INR');
      expect(org.country).toBe('IN');
      expect(org.timezone).toBe('Asia/Kolkata');
      expect(org.gstin.startsWith(DEMO_GSTIN_PREFIX)).toBe(true);
      expect(isValidMoney(org.approvalThreshold)).toBe(true);
    }
    expect(LEGACY_DEMO_ORG_SLUGS).toContain('northstar-supply');
  });

  it('seeds eight employees and gives the demo login ownership of every workspace', () => {
    expect(EMPLOYEES).toHaveLength(8);
    const demo = EMPLOYEES.find((employee) => employee.email === DEMO_EMAIL);
    expect(demo?.name).toBe('Aditya Patkar');
    expect(demo?.memberships.map((membership) => membership.slug).sort()).toEqual(
      [...slugs].sort(),
    );
    expect(demo?.memberships.every((membership) => membership.role === 'OWNER')).toBe(true);
    expect(new Set(EMPLOYEES.map((employee) => employee.email)).size).toBe(8);
  });

  it('has 45 to 54 tickets, with consistent cross-references per workspace', () => {
    const totalTickets = slugs.reduce((total, slug) => total + TICKETS[slug].length, 0);
    expect(totalTickets).toBeGreaterThanOrEqual(45);
    expect(totalTickets).toBeLessThanOrEqual(54);

    for (const slug of slugs) {
      const customerKeys = new Set(CUSTOMERS[slug].map((customer) => customer.key));
      const orderNumbers = new Set(ORDERS[slug].map((order) => order.orderNumber));
      const skus = new Set(PRODUCTS[slug].map((product) => product.sku));
      const ticketNumbers = new Set<number>();

      for (const order of ORDERS[slug]) {
        expect(customerKeys.has(order.customerKey)).toBe(true);
        expect(order.items.length).toBeGreaterThan(0);
        for (const item of order.items) {
          expect(skus.has(item.sku)).toBe(true);
          expect(item.quantity).toBeGreaterThan(0);
        }
      }

      for (const ticket of TICKETS[slug]) {
        expect(ticketNumbers.has(ticket.number)).toBe(false);
        ticketNumbers.add(ticket.number);
        expect(customerKeys.has(ticket.customerKey)).toBe(true);
        if (ticket.orderNumber) expect(orderNumbers.has(ticket.orderNumber)).toBe(true);
        if (ticket.assigneeEmail) {
          expect(EMPLOYEES.some((employee) => employee.email === ticket.assigneeEmail)).toBe(true);
        }
        expect(ticket.messages.length).toBeGreaterThan(0);
        expect(ticket.slaDueAt.getTime()).toBeGreaterThanOrEqual(ticket.createdAt.getTime());
      }
    }
  });

  it('covers the required Indian cities with fictional addresses', () => {
    const requiredCities = [
      'Bhopal',
      'Indore',
      'Mumbai',
      'Pune',
      'Bengaluru',
      'Hyderabad',
      'Chennai',
      'New Delhi',
      'Jaipur',
      'Lucknow',
      'Ahmedabad',
      'Kochi',
      'Mysuru',
      'Guwahati',
      'Chandigarh',
      'Kolkata',
    ];
    const cities = new Set(
      slugs.flatMap((slug) => CUSTOMERS[slug].map((customer) => customer.address.city)),
    );
    for (const city of requiredCities) {
      expect(cities.has(city), `missing demo customer in ${city}`).toBe(true);
    }
  });

  it('uses Indian phones, six-digit PIN codes and demo-only GSTINs', () => {
    for (const slug of slugs) {
      for (const customer of CUSTOMERS[slug]) {
        expect(isValidIndianPhone(customer.phone)).toBe(true);
        expect(isValidIndianPinCode(customer.address.pinCode)).toBe(true);
        expect(customer.address.state.length).toBeGreaterThan(0);
        expect(customer.address.country).toBe('IN');
        if (customer.gstin) expect(customer.gstin.startsWith(DEMO_GSTIN_PREFIX)).toBe(true);
      }
    }
  });

  it('prices products as GST-inclusive INR decimal strings with HSN codes', () => {
    for (const slug of slugs) {
      for (const product of PRODUCTS[slug]) {
        expect(isValidMoney(product.price)).toBe(true);
        expect(product.hsnCode).toMatch(/^\d{4,8}$/);
        expect(Number(product.gstRate)).toBeGreaterThanOrEqual(5);
        expect(Number(product.gstRate)).toBeLessThanOrEqual(28);
      }
      expect(new Set(PRODUCTS[slug].map((product) => product.sku)).size).toBe(
        PRODUCTS[slug].length,
      );
    }
  });

  it('keeps payment, tracking and order references unique and fictional', () => {
    const paymentReferences = new Set<string>();
    const trackingReferences = new Set<string>();
    const orderNumbers = new Set<string>();

    for (const slug of slugs) {
      for (const order of ORDERS[slug]) {
        expect(orderNumbers.has(`${slug}:${order.orderNumber}`)).toBe(false);
        orderNumbers.add(`${slug}:${order.orderNumber}`);
        const references = [
          order.payment.reference,
          ...(order.failedPaymentAttempt ? [order.failedPaymentAttempt.reference] : []),
        ];
        for (const reference of references) {
          expect(paymentReferences.has(reference)).toBe(false);
          paymentReferences.add(reference);
          expect(reference).toMatch(/^DEMO-/);
        }
        if (order.shipment?.trackingNumber) {
          expect(trackingReferences.has(order.shipment.trackingNumber)).toBe(false);
          trackingReferences.add(order.shipment.trackingNumber);
          expect(order.shipment.trackingNumber.startsWith(DEMO_TRACKING_REFERENCE_PREFIX)).toBe(
            true,
          );
        }
      }
    }
  });

  it('covers Indian payment methods and demo payment scenarios', () => {
    const payments = slugs.flatMap((slug) =>
      ORDERS[slug].flatMap((order) => [
        { order, payment: order.payment },
        ...(order.failedPaymentAttempt ? [{ order, payment: order.failedPaymentAttempt }] : []),
      ]),
    );
    const methods = new Set(payments.map((entry) => entry.payment.method));
    expect([...methods].sort()).toEqual([...SUPPORTED_PAYMENT_METHODS].sort());

    const statuses = new Set(payments.map((entry) => entry.payment.status));
    expect(statuses.has('SUCCESS')).toBe(true);
    expect(statuses.has('PENDING')).toBe(true);
    expect(statuses.has('FAILED')).toBe(true);
    expect(statuses.has('PARTIALLY_REFUNDED')).toBe(true);
    expect(statuses.has('REFUNDED')).toBe(true);

    expect(
      payments.some(
        (entry) => entry.payment.method === 'UPI' && entry.payment.status === 'PENDING',
      ),
    ).toBe(true);
    expect(
      payments.some(
        (entry) => entry.payment.status === 'PARTIALLY_REFUNDED' && entry.payment.refundedAmount,
      ),
    ).toBe(true);
    expect(
      payments.some(
        (entry) =>
          entry.payment.method === 'CASH_ON_DELIVERY' && entry.payment.status === 'SUCCESS',
      ),
    ).toBe(true);

    const carriers = new Set(
      slugs.flatMap((slug) =>
        ORDERS[slug].flatMap((order) => (order.shipment ? [order.shipment.carrier] : [])),
      ),
    );
    expect([...carriers].sort()).toEqual([...SIMULATED_CARRIERS].sort());
  });

  it('keeps knowledge documents, AI runs, approvals and notifications coherent', () => {
    for (const slug of slugs) {
      const documents = knowledgeDocuments(slug);
      expect(new Set(documents.map((document) => document.title)).size).toBe(documents.length);
      for (const document of documents) {
        if (document.status === 'READY') expect(document.chunks.length).toBeGreaterThan(0);
      }

      const ticketNumbers = new Set(TICKETS[slug].map((ticket) => ticket.number));
      const runNumbers = new Set(AI_RUNS[slug].map((run) => run.ticketNumber));
      for (const run of AI_RUNS[slug]) {
        expect(ticketNumbers.has(run.ticketNumber)).toBe(true);
        expect(run.checkpoints.length).toBeLessThanOrEqual(6);
      }

      const approvalKeys = new Set(APPROVALS[slug].map((approval) => approval.key));
      for (const approval of APPROVALS[slug]) {
        expect(ticketNumbers.has(approval.ticketNumber)).toBe(true);
        if (approval.runTicketNumber) expect(runNumbers.has(approval.runTicketNumber)).toBe(true);
        expect(approval.proposedAction.currency).toBe('INR');
      }

      for (const notification of NOTIFICATIONS[slug]) {
        if (notification.ticketNumber)
          expect(ticketNumbers.has(notification.ticketNumber)).toBe(true);
        if (notification.runTicketNumber)
          expect(runNumbers.has(notification.runTicketNumber)).toBe(true);
        if (notification.approvalKey) expect(approvalKeys.has(notification.approvalKey)).toBe(true);
      }

      for (const log of AUDIT_LOGS[slug]) {
        if (log.ticketNumber) expect(ticketNumbers.has(log.ticketNumber)).toBe(true);
        if (log.runTicketNumber) expect(runNumbers.has(log.runTicketNumber)).toBe(true);
        if (log.approvalKey) expect(approvalKeys.has(log.approvalKey)).toBe(true);
      }

      const providers = INTEGRATIONS[slug].map((integration) => integration.provider);
      expect(new Set(providers).size).toBe(providers.length);
    }
  });

  it('does not contain stale US dollar or cent-based demo copy', () => {
    const serialized = JSON.stringify({
      ORGANIZATIONS,
      CUSTOMERS,
      PRODUCTS,
      ORDERS: ORDERS,
      TICKETS: TICKETS,
      APPROVALS: APPROVALS,
      AI_RUNS: AI_RUNS,
      NOTIFICATIONS: NOTIFICATIONS,
    });
    expect(serialized).not.toMatch(/amountCents|totalCents|priceCents|unitPriceCents/);
    expect(serialized).not.toContain('USD');
    expect(serialized).not.toContain('Northstar');
    expect(serialized).not.toContain('northstar.example');
    expect(serialized).not.toMatch(/CNY|RMB|¥|\+86|[\u4e00-\u9fff]/);
  });
});
