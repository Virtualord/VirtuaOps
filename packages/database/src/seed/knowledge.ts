import type { DemoOrgSlug, SeedKnowledgeDocument } from './types';

interface KnowledgeProfile {
  brand: string;
  city: string;
  state: string;
  supportEmail: string;
  carriers: string[];
  dispatchWindow: string;
  returnWindowDays: number;
  refundWindow: string;
  approvalThreshold: string;
  careNote: string;
}

const PROFILES: Record<DemoOrgSlug, KnowledgeProfile> = {
  'narmada-home-living': {
    brand: 'Narmada Home & Living',
    city: 'Bhopal',
    state: 'Madhya Pradesh',
    supportEmail: 'care@narmadahome.example',
    carriers: ['Delhivery', 'India Post', 'Blue Dart', 'DTDC', 'Ecom Express'],
    dispatchWindow: 'one to two working days',
    returnWindowDays: 7,
    refundWindow: 'five to seven working days after inspection',
    approvalThreshold: '₹5,000',
    careNote:
      'Terracotta and hand-thrown ceramics should be washed by hand with a mild detergent. Avoid sudden temperature changes and do not use them on a direct flame.',
  },
  'deccan-pantry': {
    brand: 'Deccan Pantry',
    city: 'Hyderabad',
    state: 'Telangana',
    supportEmail: 'hello@deccanpantry.example',
    carriers: ['Delhivery', 'India Post', 'DTDC', 'Ecom Express', 'Shadowfax', 'Blue Dart'],
    dispatchWindow: 'the same or the next working day',
    returnWindowDays: 3,
    refundWindow: 'three to five working days after the return is received',
    approvalThreshold: '₹3,000',
    careNote:
      'Store filter coffee and millet mixes in an airtight container away from sunlight. Pickles should use a dry spoon and remain refrigerated after opening. Honey may crystallise naturally and is safe to use.',
  },
  'kaveri-organics': {
    brand: 'Kaveri Organics',
    city: 'Mysuru',
    state: 'Karnataka',
    supportEmail: 'care@kaveriorganics.example',
    carriers: ['India Post', 'Delhivery', 'DTDC', 'Ecom Express', 'Shadowfax', 'Blue Dart'],
    dispatchWindow: 'two working days',
    returnWindowDays: 5,
    refundWindow: 'five working days after the product is received',
    approvalThreshold: '₹2,500',
    careNote:
      'Cold-process soaps last longer on a draining dish. Keep face packs and shea butter away from direct sunlight. Discontinue use if irritation persists and contact support with a photo of the product and batch code.',
  },
};

function shippingDoc(profile: KnowledgeProfile): SeedKnowledgeDocument {
  return {
    title: 'Shipping & Delivery Policy',
    description: `Dispatch timelines and carrier guidance for ${profile.brand}.`,
    fileName: 'shipping-delivery-policy.md',
    status: 'READY',
    chunks: [
      `${profile.brand} dispatches orders from ${profile.city}, ${profile.state} within ${profile.dispatchWindow}. Orders placed before 2 pm IST on a working day are usually packed the same day. Sunday and national holidays are not dispatch days.`,
      `We ship across India with ${profile.carriers.join(', ')}. Tracking references in this demo start with DEMO-TRACK and never point to a real carrier system. Delivery estimates are indicative and exclude the day of dispatch.`,
      `If a shipment is delayed by more than two working days beyond the promised date, support should check the latest carrier scan, confirm the customer is reachable, and offer a revised delivery window. For delayed orders above ${profile.approvalThreshold}, a replacement or refund requires manager approval.`,
      `If tracking marks a parcel delivered but the customer says it was not received, request proof of delivery and check the address with the customer before acting. Never promise a replacement before the carrier investigation is recorded.`,
      `Undeliverable parcels are returned to ${profile.city} after three delivery attempts. Return-to-origin parcels are inspected on arrival and any prepaid amount is refunded within ${profile.refundWindow}.`,
    ],
  };
}

function returnsDoc(profile: KnowledgeProfile): SeedKnowledgeDocument {
  return {
    title: 'Returns & Refunds Policy',
    description: 'Eligibility, inspection and approval rules for returns and refunds.',
    fileName: 'returns-refunds-policy.md',
    status: 'READY',
    chunks: [
      `Unused items in original packaging may be returned within ${profile.returnWindowDays} days of delivery. Damaged or defective items should be reported with photographs within 48 hours. Return shipping is free when the item arrived damaged or the wrong item was sent.`,
      `Returns are inspected at the ${profile.city} warehouse. Refunds to the original payment method are recorded within ${profile.refundWindow}. UPI and wallet refunds are faster than card refunds, which depend on the issuing bank. Refunds are simulated in this demo and no money moves.`,
      `Refunds above ${profile.approvalThreshold} require a manager decision before execution. Address changes after dispatch, cancellations after packing, and replacement shipments also require approval. Support must never state that a refund is complete before the approval has executed.`,
      `Perishable pantry items can only be returned if the seal is broken or the product is damaged on arrival. Taste preferences alone are not a return reason, but a first-time taste issue may be resolved with a one-time goodwill replacement where policy allows.`,
    ],
  };
}

function paymentsDoc(profile: KnowledgeProfile): SeedKnowledgeDocument {
  return {
    title: 'Payments, UPI & COD Policy',
    description: 'Accepted payment methods and how payment status is recorded.',
    fileName: 'payments-upi-cod-policy.md',
    status: 'READY',
    chunks: [
      `${profile.brand} accepts UPI, credit cards, debit cards, net banking, wallets, NEFT, IMPS and cash on delivery. All payments in this demo are simulated records; no payment gateway or bank account is connected.`,
      `UPI and card payments are recorded as SUCCESS once the demo checkout completes. NEFT and IMPS orders are held as PENDING until a finance user manually confirms the reference. Cash on delivery is marked SUCCESS only after the courier reports collection.`,
      `Failed or cancelled online payments should never be described as refunded. A payment is marked REFUNDED only after the refund approval has executed and the ledger has been updated. Partial refunds must record the refunded amount against the original payment.`,
      `If a customer reports a double debit, ask for the UPI reference or bank narration, check for two distinct payment records, and request finance review before initiating any refund. Do not ask the customer to share a PIN, OTP or full card number.`,
    ],
  };
}

function gstDoc(profile: KnowledgeProfile): SeedKnowledgeDocument {
  return {
    title: 'GST Invoicing Guide',
    description: 'How demo invoices calculate GST and why they are not tax documents.',
    fileName: 'gst-invoicing-guide.md',
    status: 'READY',
    chunks: [
      `Prices in the demo catalogue are GST-inclusive. Each invoice derives the taxable amount from the inclusive price and shows CGST and SGST when the delivery state matches ${profile.state}; otherwise it shows IGST. The place of supply is taken from the shipping address.`,
      `Every invoice generated by this demo carries the notice "Demo invoice — not a tax document" and a GSTIN beginning with DEMO-GSTIN. These identifiers are fictional and must never be used for a real tax filing.`,
      `To correct a billing address or GSTIN, edit the customer, then regenerate the invoice during order creation. Do not edit a closed invoice in place. A GSTIN that does not begin with DEMO-GSTIN is rejected by validation.`,
      `For B2B orders, confirm the business name, billing state and demo GSTIN before dispatch. If the customer needs a purchase-order number, add it to the order notes so it appears alongside the invoice in support conversations.`,
    ],
  };
}

function careDoc(profile: KnowledgeProfile): SeedKnowledgeDocument {
  return {
    title: 'Product Care & Warranty Guide',
    description: 'Care instructions and replacement criteria for the demo catalogue.',
    fileName: 'product-care-replacement-guide.md',
    status: 'READY',
    chunks: [
      profile.careNote,
      `Manufacturing defects are covered for 30 days from delivery. Damage caused by misuse, incorrect washing or normal wear is not covered. Ask for a clear photograph and the batch code before approving a replacement.`,
      `Small batch variation in colour, weave and fragrance is expected and is not a defect. For handloom and hand-thrown products, mention this expectation in the customer reply before offering a return.`,
    ],
  };
}

function styleGuide(): SeedKnowledgeDocument {
  return {
    title: 'Customer Communication Guidelines',
    description: 'Tone, structure and escalation rules for support replies.',
    fileName: 'customer-response-style-guide.md',
    status: 'PROCESSING',
    chunks: [],
  };
}

export function knowledgeDocuments(slug: DemoOrgSlug): SeedKnowledgeDocument[] {
  const profile = PROFILES[slug];
  return [
    shippingDoc(profile),
    returnsDoc(profile),
    paymentsDoc(profile),
    gstDoc(profile),
    careDoc(profile),
    styleGuide(),
  ];
}

export function knowledgeDocumentTitles(slug: DemoOrgSlug): string[] {
  return knowledgeDocuments(slug).map((document) => document.title);
}
