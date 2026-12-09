import type {
  MessageAuthorType,
  MessageVisibility,
  TicketCategory,
  TicketChannel,
  TicketPriority,
  TicketStatus,
} from '@prisma/client';
import type { DemoOrgSlug, SeedTicket, SeedTicketMessage } from './types';

const SLA_HOURS: Record<TicketPriority, number> = {
  URGENT: 4,
  HIGH: 8,
  MEDIUM: 24,
  LOW: 48,
};

interface MessageInput {
  author: MessageAuthorType;
  email?: string;
  visibility?: MessageVisibility;
  body: string;
  /** Minutes after the ticket was created. */
  after: number;
}

function conversation(createdAt: Date, entries: MessageInput[]): SeedTicketMessage[] {
  return entries.map((entry) => ({
    authorType: entry.author,
    authorEmail: entry.email,
    visibility: entry.visibility ?? 'PUBLIC',
    body: entry.body,
    createdAt: new Date(createdAt.getTime() + entry.after * 60 * 1_000),
  }));
}

function slaDue(createdAt: Date, priority: TicketPriority): Date {
  return new Date(createdAt.getTime() + SLA_HOURS[priority] * 60 * 60 * 1_000);
}

interface TicketInput {
  number: number;
  customerKey: string;
  orderNumber?: string;
  assigneeEmail?: string;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: TicketCategory;
  channel?: TicketChannel;
  sentiment: string;
  aiSummary?: string;
  createdAt: Date;
  firstResponseAt?: Date | null;
  resolvedAt?: Date | null;
  closedAt?: Date | null;
  messages: SeedTicketMessage[];
}

function ticket(input: TicketInput): SeedTicket {
  return {
    ...input,
    channel: input.channel ?? 'EMAIL',
    slaDueAt: slaDue(input.createdAt, input.priority),
  };
}

const ADITI = 'aditi@narmadahome.example';
const ROHAN = 'rohan@narmadahome.example';
const AARAV = 'demo@virtuaops.ai';
const KAVYA = 'kavya@deccanpantry.example';
const ARJUN = 'arjun@deccanpantry.example';
const MEERA = 'meera@deccanpantry.example';
const SIDDHARTH = 'siddharth@kaveriorganics.example';
const LAKSHMI = 'lakshmi@kaveriorganics.example';

const narmadaTickets: SeedTicket[] = [
  (() => {
    const createdAt = daysAgoDate(26);
    return ticket({
      number: 1001,
      customerKey: 'meenal',
      orderNumber: 'NAR-1091',
      assigneeEmail: ADITI,
      subject: 'Dhurrie has a long pulled thread near the border',
      description:
        'The dhurrie from NAR-1091 has a loose thread running along one edge. I have sent a photo on WhatsApp. This is for a client handover on Friday, so I need a replacement or a repair suggestion quickly.',
      status: 'RESOLVED',
      priority: 'URGENT',
      category: 'PRODUCT_ISSUE',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Delivered dhurrie has a weaving defect near the border. Client deadline on Friday. Replacement within the 7-day window and within the ₹5,000 approval line.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 35 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 22 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'The dhurrie has a long pulled thread near the border. Photo attached. I need this sorted before Friday for a client handover.',
          after: 0,
        },
        {
          author: 'USER',
          email: ADITI,
          body: 'Thank you for the photo, Meenal. That is a weaving defect and not normal wear. I have raised a replacement dhurrie and reserved the same colourway. It will leave Bhopal tomorrow and reach you before Friday. Our pickup partner will collect the defective piece at the same time.',
          after: 35,
        },
        {
          author: 'CUSTOMER',
          body: 'That works. Please make sure the pickup happens after 11 am.',
          after: 160,
        },
        {
          author: 'USER',
          email: ADITI,
          visibility: 'INTERNAL',
          body: 'Replacement created under goodwill within the 7-day return window. Defective piece to be inspected for a weaving fault. No refund raised.',
          after: 210,
        },
        {
          author: 'USER',
          email: ADITI,
          body: 'The replacement was picked up today and should reach you tomorrow before 6 pm. I will share the tracking reference once it is scanned.',
          after: 1_200,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(33);
    return ticket({
      number: 1002,
      customerKey: 'rajat',
      orderNumber: 'NAR-1092',
      assigneeEmail: ROHAN,
      subject: 'Two bowls in the dinner set arrived chipped',
      description:
        'The terracotta dinner set arrived today. Two bowls are chipped on the rim. I have kept all the packaging. Can you replace just the bowls instead of the full set?',
      status: 'CLOSED',
      priority: 'HIGH',
      category: 'PRODUCT_ISSUE',
      sentiment: 'NEUTRAL',
      aiSummary:
        'Two bowls chipped on arrival. Packaging retained. Replacement parts requested instead of a full-set return.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 90 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 2 * 24 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 4 * 24 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Two bowls are chipped on the rim. Photos attached. I would prefer replacement bowls rather than returning the whole set.',
          after: 0,
        },
        {
          author: 'USER',
          email: ROHAN,
          body: 'Sorry about that, Rajat. We can replace the two bowls without a full return. I have arranged a pickup of the damaged bowls and a fresh pair will be dispatched from the same batch. Please keep the packaging for the pickup.',
          after: 90,
        },
        {
          author: 'CUSTOMER',
          body: 'The new bowls arrived safely. Thanks for sorting this without a full return.',
          after: 2_850,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(12);
    return ticket({
      number: 1003,
      customerKey: 'faiz',
      orderNumber: 'NAR-1096',
      assigneeEmail: ADITI,
      subject: 'COD order returned but nobody called me',
      description:
        'My planter order was sent back even though I was at home. I received no call from the courier. If it can be sent again, please call before delivery.',
      status: 'WAITING_FOR_CUSTOMER',
      priority: 'HIGH',
      category: 'PAYMENT',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Return-to-origin COD order. Customer says no delivery call was made. Needs a confirmed phone number and address before a reshipment can be considered.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 55 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'The courier sent my planter back. I was home the whole day and got no call. Please resend it and call me first.',
          after: 0,
        },
        {
          author: 'USER',
          email: ADITI,
          body: 'I am sorry the delivery attempt did not reach you, Faiz. The carrier recorded two failed attempts without a phone confirmation. Before we resend, could you confirm the best number and whether the Kohefiza address is still correct? We will add a delivery instruction to call before arrival.',
          after: 55,
        },
        {
          author: 'USER',
          email: ADITI,
          visibility: 'INTERNAL',
          body: 'RTO received and inspected. Planter is undamaged. Reshipment is possible but requires a confirmed address. COD reshipment should be quoted with a fresh tracking reference.',
          after: 120,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(21);
    return ticket({
      number: 1004,
      customerKey: 'vikram',
      orderNumber: 'NAR-1094',
      assigneeEmail: ROHAN,
      subject: 'Is the dhurrie suitable for a house with two Labradors?',
      description:
        'We have two Labradors and a lot of foot traffic in the haveli. Is the cotton dhurrie sturdy enough, and can it be dry-cleaned?',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'PRODUCT_QUESTION',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 5 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 24 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Is the cotton dhurrie suitable for a house with two Labradors? Can it be dry-cleaned?',
          after: 0,
        },
        {
          author: 'USER',
          email: ROHAN,
          body: 'The dhurrie is a flat-weave cotton rug and handles everyday traffic well. For pet hair, vacuum it weekly and spot-clean with a mild detergent. Professional dry cleaning is fine once or twice a year. We would suggest a rug pad to stop it sliding on polished floors.',
          after: 180,
        },
        {
          author: 'CUSTOMER',
          body: 'Very helpful, thank you. We will order two more for the guest wing.',
          after: 290,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(22);
    return ticket({
      number: 1005,
      customerKey: 'ananya',
      orderNumber: 'NAR-1095',
      assigneeEmail: ADITI,
      subject: 'Need a GST invoice for the candle gifting order',
      description:
        'Please share a proper invoice for NAR-1095 with our company name. The order was paid by UPI and the invoice in the app only shows my name.',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      category: 'BILLING',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 2 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 26 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Please share a GST invoice for NAR-1095 with our company name.',
          after: 0,
        },
        {
          author: 'USER',
          email: ADITI,
          body: 'I can update the billing name on the demo invoice, but this workspace issues demo invoices only, marked “Demo invoice — not a tax document”. A fictional DEMO-GSTIN can be added for the demo. If you need a real tax invoice, this demo cannot produce one.',
          after: 120,
        },
        {
          author: 'CUSTOMER',
          body: 'Understood. Please add the company name and the demo GSTIN we used for the trial.',
          after: 1_400,
        },
        {
          author: 'USER',
          email: ADITI,
          body: 'Done. The updated demo invoice for NAR-1095 is attached in the order drawer. It carries the demo notice and should not be used for filing.',
          after: 1_560,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(5);
    return ticket({
      number: 1006,
      customerKey: 'shreya',
      orderNumber: 'NAR-1093',
      assigneeEmail: ROHAN,
      subject: 'Side tables are stuck in Nashik for three days',
      description:
        'The tracking has not moved from Nashik since Monday. These are for a homestay room that opens this weekend. Can you find out what is happening or send another pair?',
      status: 'WAITING_FOR_APPROVAL',
      priority: 'HIGH',
      category: 'DELIVERY_ISSUE',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Blue Dart shipment stationary at Nashik for three days. Homestay opening deadline this weekend. Proposal: priority reshipment, manager approval required.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 40 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Tracking has not moved from Nashik since Monday. We open the room this weekend. Please check or send another pair.',
          after: 0,
        },
        {
          author: 'USER',
          email: ROHAN,
          body: 'I have raised a trace with Blue Dart and asked for a hub update today. The shipment is not marked lost yet. If there is no movement by tomorrow noon, I will propose a priority replacement so you are not left without tables for the opening.',
          after: 40,
        },
        {
          author: 'USER',
          email: AARAV,
          visibility: 'INTERNAL',
          body: 'Carrier trace open. Replacement value is ₹13,798, above the ₹5,000 approval threshold. AI proposal is ready for a manager decision. Do not dispatch until approved.',
          after: 100,
        },
        {
          author: 'USER',
          email: ROHAN,
          body: 'The carrier has not scanned the parcel since Monday. I have put a replacement proposal forward for approval. I will confirm the outcome today.',
          after: 320,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(9);
    return ticket({
      number: 1007,
      customerKey: 'shreya',
      orderNumber: 'NAR-1098',
      assigneeEmail: ADITI,
      subject: 'Can I return the two table runners?',
      description:
        'The runners are lovely but the colour is lighter than the photo. We have not used them. Can I return two of the four?',
      status: 'WAITING_FOR_CUSTOMER',
      priority: 'MEDIUM',
      category: 'RETURN_REQUEST',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 70 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'The runners are lighter than the photo. We have not used two of them. Can we return those two?',
          after: 0,
        },
        {
          author: 'USER',
          email: ADITI,
          body: 'Thank you for checking with us. The 7-day return window for NAR-1098 closed three days ago, so a standard return is not available. As a one-time option I can offer store credit for the two unused runners if they are in original packaging. Would you like me to arrange that?',
          after: 70,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(30);
    return ticket({
      number: 1008,
      customerKey: 'rajat',
      orderNumber: 'NAR-1092',
      assigneeEmail: ROHAN,
      subject: 'Why does the invoice show a demo GSTIN?',
      description:
        'I downloaded the invoice and it says demo invoice with a DEMO-GSTIN. I need a normal invoice for my accounts.',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      category: 'BILLING',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 4 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 20 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'The invoice has a demo notice and a DEMO-GSTIN. I need a normal invoice for my accounts.',
          after: 0,
        },
        {
          author: 'USER',
          email: ROHAN,
          body: 'This workspace is a product demonstration, so every invoice is labelled “Demo invoice — not a tax document” and uses a fictional DEMO-GSTIN. It is not valid for GST filing or accounting. The order total and CGST/SGST split are still shown so you can see how the workflow behaves.',
          after: 240,
        },
        {
          author: 'CUSTOMER',
          body: 'Got it, thanks for explaining.',
          after: 1_100,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(30);
    return ticket({
      number: 1009,
      customerKey: 'vikram',
      orderNumber: 'NAR-1099',
      assigneeEmail: ROHAN,
      subject: 'Please split the dinner set delivery across two dates',
      description:
        'Can the six dinner sets be split into two deliveries? We can receive three sets this week and the rest next week when the store room is ready.',
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      category: 'ORDER_STATUS',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 2 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Can you split the six dinner sets into two deliveries, three this week and three next week?',
          after: 0,
        },
        {
          author: 'USER',
          email: ROHAN,
          body: 'The order is still in the packing queue, so a split is possible. I have asked the warehouse to hold three sets and prepare the first three for dispatch tomorrow. I will send the first tracking reference once it is scanned.',
          after: 120,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(4);
    return ticket({
      number: 1010,
      customerKey: 'ananya',
      orderNumber: 'NAR-1100',
      assigneeEmail: ADITI,
      subject: 'When will the cancelled candle order be refunded?',
      description:
        'I cancelled NAR-1100 before it shipped. The app says refunded but my UPI does not show the money yet. Can you share the reference?',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      category: 'REFUND_REQUEST',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 1 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 6 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'The app says refunded but my UPI has not received the money. Can you share the reference?',
          after: 0,
        },
        {
          author: 'USER',
          email: ADITI,
          body: 'The cancellation was accepted before dispatch and the demo ledger shows a full refund of ₹4,990 against the original UPI reference. This is a simulated refund, so no bank transfer will appear. In a live workspace the reference and expected credit date would appear on the payment record.',
          after: 60,
        },
        {
          author: 'CUSTOMER',
          body: 'Ah, that explains it. Thanks for clarifying.',
          after: 300,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(18);
    return ticket({
      number: 1011,
      customerKey: 'faiz',
      assigneeEmail: ROHAN,
      subject: 'Brass planter has green spots after a week',
      description:
        'The replacement planter has green spots on the inside after one week. We only used normal tap water. Is this normal or is the coating faulty?',
      status: 'OPEN',
      priority: 'HIGH',
      category: 'PRODUCT_ISSUE',
      sentiment: 'FRUSTRATED',
      createdAt,
      firstResponseAt: null,
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Green spots appeared inside the brass planter after a week. We only used tap water. Is the coating faulty?',
          after: 0,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(9);
    return ticket({
      number: 1012,
      customerKey: 'meenal',
      orderNumber: 'NAR-1097',
      assigneeEmail: ADITI,
      subject: 'I think the UPI payment went through twice',
      description:
        'My bank sent two UPI debit messages for the side table. The order shows only one payment. Please check before I raise a complaint with my bank.',
      status: 'IN_PROGRESS',
      priority: 'URGENT',
      category: 'PAYMENT',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Customer reports two UPI debit SMS for NAR-1097 but one recorded payment. Needs finance verification before any refund.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 25 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Two UPI debit messages, one payment on the order. Please check before I complain to my bank.',
          after: 0,
        },
        {
          author: 'USER',
          email: ADITI,
          body: 'Please share the two UPI references or a screenshot of the bank messages. I have asked our finance team to check whether the second debit reached us or is still pending at your bank. We will not ask you to share a PIN or OTP.',
          after: 25,
        },
        {
          author: 'USER',
          email: AARAV,
          visibility: 'INTERNAL',
          body: 'Only one settlement reference is visible in the demo payment ledger. If the customer produces a second reference, escalate to finance before refunding.',
          after: 70,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(15);
    return ticket({
      number: 1013,
      customerKey: 'shreya',
      orderNumber: 'NAR-1093',
      assigneeEmail: ROHAN,
      subject: 'Can the mango wood table be used on a covered balcony?',
      description:
        'We want to use one table on a covered balcony in Kochi. Humidity is high. Will the finish hold up, or should we keep it indoors?',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'PRODUCT_QUESTION',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 5 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 8 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 30 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Will the mango wood table survive a covered balcony in Kochi?',
          after: 0,
        },
        {
          author: 'USER',
          email: ROHAN,
          body: 'A covered balcony is fine as long as the table is not exposed to direct rain or standing water. Kochi humidity can dull the hand-rubbed finish over time; wipe it dry weekly and re-oil every six months. If the balcony gets blown-in rain, we would keep it indoors.',
          after: 300,
        },
        {
          author: 'CUSTOMER',
          body: 'Perfect, we will keep it in the covered corner.',
          after: 480,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(45);
    return ticket({
      number: 1014,
      customerKey: 'vikram',
      assigneeEmail: ADITI,
      subject: 'Update the billing address for future orders',
      description:
        'Please change our billing address to the haveli address. The old address belongs to our former office.',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'ACCOUNT',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 6 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 8 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 26 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Please update our billing address to the haveli. The old one is our former office.',
          after: 0,
        },
        {
          author: 'USER',
          email: ADITI,
          body: 'Updated on the customer record. New orders will use the haveli address for both billing and delivery. Existing invoices keep the address they were issued with.',
          after: 360,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(2);
    return ticket({
      number: 1015,
      customerKey: 'rajat',
      assigneeEmail: ROHAN,
      subject: 'Bulk price for 20 cushion cover sets',
      description:
        'We are furnishing a guest house and need 20 cushion cover sets in indigo. Is there a bulk price, and can the sets ship in one consignment?',
      status: 'WAITING_FOR_CUSTOMER',
      priority: 'MEDIUM',
      category: 'PRODUCT_QUESTION',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 1 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'We need 20 cushion cover sets in indigo for a guest house. Is there a bulk price?',
          after: 0,
        },
        {
          author: 'USER',
          email: ROHAN,
          body: 'For 20 sets we can offer a 10% demo discount and ship them in two consignments to keep each carton under 10 kg. The indigo and madder colourway is in stock. If you confirm the delivery PIN code and whether you need a demo GSTIN on the invoice, I will prepare the quote.',
          after: 60,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(10);
    return ticket({
      number: 1016,
      customerKey: 'ananya',
      orderNumber: 'NAR-1095',
      assigneeEmail: ADITI,
      subject: 'Two candles arrived melted and bent',
      description:
        'Two of the 24 candles were soft and bent when they arrived. The rest are fine. Can you replace just those two before our event on Saturday?',
      status: 'RESOLVED',
      priority: 'URGENT',
      category: 'PRODUCT_ISSUE',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Two soy wax candles deformed in transit. Replacement value well below the approval threshold. Event deadline on Saturday.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 20 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 18 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Two candles are bent and soft. We need replacements before Saturday.',
          after: 0,
        },
        {
          author: 'USER',
          email: ADITI,
          body: 'Sorry about that. Soy wax softens in transit during hot weather. I have arranged two replacements by express courier today and added a cold-pack to the carton. No return is needed for the damaged pieces.',
          after: 20,
        },
        {
          author: 'CUSTOMER',
          body: 'The replacements arrived in time. Thank you.',
          after: 1_000,
        },
      ]),
    });
  })(),
];

const deccanTickets: SeedTicket[] = [
  (() => {
    const createdAt = daysAgoDate(18);
    return ticket({
      number: 2001,
      customerKey: 'sai',
      orderNumber: 'DEC-2041',
      assigneeEmail: ARJUN,
      subject: 'Is the filter coffee ground for a traditional filter?',
      description:
        'I use a stainless steel South Indian filter. Is the Chikmagalur coffee ground fine enough, or do I need to grind it again?',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'PRODUCT_QUESTION',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 2 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 4 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 20 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Is the coffee ground for a traditional South Indian filter?',
          after: 0,
        },
        {
          author: 'USER',
          email: ARJUN,
          body: 'Yes, it is ground for a traditional filter — slightly finer than French press but not as fine as espresso. Use about two tablespoons per 200 ml of water and let it drip for 15–20 minutes. If you prefer a stronger decoction, add a little more coffee rather than tamping the powder.',
          after: 120,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(13);
    return ticket({
      number: 2002,
      customerKey: 'neha',
      orderNumber: 'DEC-2042',
      assigneeEmail: MEERA,
      subject: 'GST invoice shows IGST for a Bengaluru delivery',
      description:
        'Our billing address is Bengaluru and the delivery is also Bengaluru, but the invoice shows IGST. Shouldn’t it be CGST and SGST?',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      category: 'BILLING',
      sentiment: 'NEUTRAL',
      aiSummary:
        'Customer expects CGST/SGST for an intra-state supply. Seller state is Telangana, place of supply is Karnataka, so IGST is correct.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 90 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Delivery and billing are both Bengaluru, but the invoice shows IGST. Please correct it.',
          after: 0,
        },
        {
          author: 'USER',
          email: MEERA,
          body: 'The tax split follows the seller’s state, not the billing address. Deccan Pantry is registered in Telangana, so a Karnataka delivery is an inter-state supply and attracts IGST. The invoice is correct for this demo; it is also marked as a demo document and should not be filed.',
          after: 90,
        },
        {
          author: 'CUSTOMER',
          body: 'Understood, that makes sense. Thank you.',
          after: 170,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(7);
    return ticket({
      number: 2003,
      customerKey: 'pooja',
      orderNumber: 'DEC-2046',
      assigneeEmail: KAVYA,
      subject: 'Mangaluru delivery is five days late',
      description:
        'The tracking has said “delayed due to heavy rain” for five days. I ordered this coffee for my father’s birthday. Can you send another parcel by a different courier?',
      status: 'WAITING_FOR_APPROVAL',
      priority: 'URGENT',
      category: 'DELIVERY_ISSUE',
      sentiment: 'ANGRY',
      aiSummary:
        'Shadowfax shipment delayed five days with no movement. Birthday deadline. Proposal: priority reshipment above the ₹3,000 threshold, manager approval required.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 15 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Five days delayed and no movement. This was a birthday gift. Please send another parcel by a different courier.',
          after: 0,
        },
        {
          author: 'USER',
          email: KAVYA,
          body: 'I am sorry, Pooja. The Shadowfax hub has not scanned the parcel since the rain delay. I have asked them for a location update and put a priority reshipment by Blue Dart forward for approval. I will confirm within the hour.',
          after: 15,
        },
        {
          author: 'USER',
          email: KAVYA,
          visibility: 'INTERNAL',
          body: 'Reshipment value ₹898 is below the ₹3,000 threshold, but the original shipment is not confirmed lost. Approval requested because this would create a second dispatch before the carrier closes the trace. Manager to decide.',
          after: 45,
        },
        {
          author: 'AI',
          body: 'Investigation: tracking scan last updated five days ago at Mangaluru. Carrier status DELAYED. Order DEC-2046 is paid and the customer has a time-bound gifting reason. Policy permits priority reshipment review after a two-working-day delay. Proposed action: RESHIPMENT with Blue Dart, no customer charge.',
          after: 50,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(11);
    return ticket({
      number: 2004,
      customerKey: 'kishore',
      orderNumber: 'DEC-2050',
      assigneeEmail: ARJUN,
      subject: 'Avakaya jar leaked in the parcel',
      description:
        'One of the two pickle jars leaked and the outer box is stained. The jar is still sealed but the label is damaged. I have photos.',
      status: 'RESOLVED',
      priority: 'HIGH',
      category: 'PRODUCT_ISSUE',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'One pickle jar leaked in transit. Photos received. Refund for the affected jar recorded after approval.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 50 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 30 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'One jar leaked and the box is stained. Photos attached.',
          after: 0,
        },
        {
          author: 'USER',
          email: ARJUN,
          body: 'That should not have happened with our double-seal packing. I have recorded a refund for the affected jar and shared a prepaid return label for the leaking one. The second jar is safe to keep. The refund will show as a demo ledger entry, not a bank credit.',
          after: 50,
        },
        {
          author: 'CUSTOMER',
          body: 'Refund shows in the app. Thanks.',
          after: 1_750,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(6);
    return ticket({
      number: 2005,
      customerKey: 'aisha',
      orderNumber: 'DEC-2044',
      assigneeEmail: ARJUN,
      subject: 'Out for delivery since this morning',
      description:
        'The honey and tea parcel has been out for delivery since 9 am. It is now 6 pm. Can you check with the courier?',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      category: 'ORDER_STATUS',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 20 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Out for delivery since 9 am and still not here. Can you check?',
          after: 0,
        },
        {
          author: 'USER',
          email: ARJUN,
          body: 'I have contacted the DTDC delivery centre at Tolichowki. The rider has marked the address as “near Shaikpet flyover” and is asking for the building gate number. Could you confirm the gate number and a contact number for the rider?',
          after: 20,
        },
        {
          author: 'CUSTOMER',
          body: 'Gate 2, call +91 97017 34886.',
          after: 55,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(20);
    return ticket({
      number: 2006,
      customerKey: 'ganesh',
      orderNumber: 'DEC-2045',
      assigneeEmail: MEERA,
      subject: 'Please confirm the NEFT reference for the catering order',
      description:
        'Our accounts team needs confirmation that the NEFT for DEC-2045 was received. The bank reference ends with 4471.',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'PAYMENT',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 5 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 28 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Please confirm the NEFT ending 4471 for DEC-2045.',
          after: 0,
        },
        {
          author: 'USER',
          email: MEERA,
          body: 'The payment reference ending 4471 is recorded against DEC-2045 for the full order amount. I have marked the order as paid in the demo ledger. No real bank settlement has occurred in this workspace.',
          after: 180,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(26);
    return ticket({
      number: 2007,
      customerKey: 'sai',
      orderNumber: 'DEC-2047',
      assigneeEmail: ARJUN,
      subject: 'Add two more coffee packs to my order',
      description:
        'I just placed DEC-2047 for three packs. Can I add two more before it ships? I can pay the difference by UPI.',
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      category: 'ORDER_STATUS',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 40 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Can I add two more coffee packs to DEC-2047?',
          after: 0,
        },
        {
          author: 'USER',
          email: ARJUN,
          body: 'The order is packed, so we cannot add items to the same consignment. I can cancel and re-place it, or create a second order for two packs that ships today. A second order keeps the existing payment intact. Which would you prefer?',
          after: 40,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(35);
    return ticket({
      number: 2008,
      customerKey: 'neha',
      orderNumber: 'DEC-2048',
      assigneeEmail: ARJUN,
      subject: 'Shelf life of the avakaya pickle',
      description:
        'We are planning a menu around the pickle. What is the shelf life before and after opening, and should it be refrigerated?',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'PRODUCT_QUESTION',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 4 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 6 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 24 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'What is the shelf life of the pickle, before and after opening?',
          after: 0,
        },
        {
          author: 'USER',
          email: ARJUN,
          body: 'The sealed jar keeps for nine months from packing. After opening, refrigerate it and use a dry spoon; it is best within three months. A little oil separation is normal. If the pickle smells off or has fuzzy growth, discard it and contact us.',
          after: 240,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(3);
    return ticket({
      number: 2009,
      customerKey: 'kishore',
      assigneeEmail: ARJUN,
      subject: 'Do you deliver pickle to a village near Vijayawada?',
      description:
        'Our family home is in a village about 40 km from Vijayawada. The PIN code is 521 XXX. Can India Post deliver there, and how long will it take?',
      status: 'WAITING_FOR_CUSTOMER',
      priority: 'MEDIUM',
      category: 'PRODUCT_QUESTION',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 2 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Can India Post deliver to our village near Vijayawada? PIN starts with 521.',
          after: 0,
        },
        {
          author: 'USER',
          email: ARJUN,
          body: 'India Post usually reaches village PIN codes in Andhra Pradesh, but pickup and delivery can take two extra working days. Please share the full six-digit PIN and a landmark so I can check serviceability before you order.',
          after: 120,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(4);
    return ticket({
      number: 2010,
      customerKey: 'pooja',
      orderNumber: 'DEC-2046',
      assigneeEmail: KAVYA,
      subject: 'I want a refund for the delayed coffee order',
      description:
        'The birthday has passed and the parcel still has not arrived. I would rather have a refund than a replacement now.',
      status: 'OPEN',
      priority: 'HIGH',
      category: 'REFUND_REQUEST',
      sentiment: 'ANGRY',
      aiSummary:
        'Customer requests a refund instead of reshipment for a five-day-delayed order. Refund needs manager approval and depends on the carrier trace outcome.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 30 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'The birthday has passed. I want a refund, not a replacement.',
          after: 0,
        },
        {
          author: 'USER',
          email: KAVYA,
          body: 'I understand. I have linked your refund request to the delayed shipment and the open carrier trace. Because the parcel is not confirmed lost, a refund needs a manager decision. I will update you today, and you will not need to return anything if the refund is approved.',
          after: 30,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(2);
    return ticket({
      number: 2011,
      customerKey: 'aisha',
      orderNumber: 'DEC-2049',
      assigneeEmail: ARJUN,
      subject: 'Please add a gift note to the tea order',
      description:
        'Please add a small note saying “Eid Mubarak, Ammi” to DEC-2049. There is no option for a gift note at checkout.',
      status: 'OPEN',
      priority: 'LOW',
      category: 'ORDER_STATUS',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: null,
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Please add a gift note: “Eid Mubarak, Ammi”.',
          after: 0,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(28);
    return ticket({
      number: 2012,
      customerKey: 'ganesh',
      assigneeEmail: KAVYA,
      subject: 'Change the phone number on our account',
      description:
        'Please change the contact number for Iyer Catering to +91 98408 61927. The old number belongs to our former manager.',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'ACCOUNT',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 5 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 6 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 30 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Please update the contact number on our account.',
          after: 0,
        },
        {
          author: 'USER',
          email: KAVYA,
          body: 'Updated. Future order updates will go to the new number. Please ask the former manager to stop using the old account for orders.',
          after: 300,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(14);
    return ticket({
      number: 2013,
      customerKey: 'pooja',
      assigneeEmail: MEERA,
      subject: 'Two card alerts but one order — was I charged twice?',
      description:
        'I received two SMS alerts for the same amount when I paid for DEC-2046. The order shows one payment. Please confirm I was not charged twice.',
      status: 'IN_PROGRESS',
      priority: 'URGENT',
      category: 'PAYMENT',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Customer saw two card alerts for one recorded payment. Finance to confirm whether the second alert is a temporary authorisation hold.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 15 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Two SMS alerts for one order. Was I charged twice?',
          after: 0,
        },
        {
          author: 'USER',
          email: MEERA,
          body: 'Only one capture is recorded against DEC-2046. The second alert is often a temporary authorisation hold that drops off in three to five working days. I have asked our finance team to verify the settlement file and will confirm in writing. Please do not share your card number or OTP with anyone.',
          after: 15,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(9);
    return ticket({
      number: 2014,
      customerKey: 'neha',
      orderNumber: 'DEC-2048',
      assigneeEmail: KAVYA,
      subject: 'Two unopened ghee jars — can we return them?',
      description:
        'We over-ordered ghee for an event. Two jars are unopened. I know the return window is short, but can we get store credit?',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      category: 'RETURN_REQUEST',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 1 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 24 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Two unopened ghee jars. Can we get store credit?',
          after: 0,
        },
        {
          author: 'USER',
          email: KAVYA,
          body: 'The 3-day return window has passed, but because the jars are unopened and you are a regular wholesale customer, I can offer store credit for the two jars after pickup. This is a one-time exception, and no cash refund will be issued.',
          after: 60,
        },
        {
          author: 'CUSTOMER',
          body: 'Store credit works. Please arrange the pickup.',
          after: 200,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(17);
    return ticket({
      number: 2015,
      customerKey: 'sai',
      orderNumber: 'DEC-2041',
      assigneeEmail: MEERA,
      subject: 'Invoice for the monthly coffee subscription',
      description:
        'Can you send one invoice covering this month’s two coffee packs? I need it for my office pantry reimbursement.',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      category: 'BILLING',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 2 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 6 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Can I get one invoice for this month’s two coffee packs?',
          after: 0,
        },
        {
          author: 'USER',
          email: MEERA,
          body: 'The invoice for DEC-2041 already covers both packs and is available in the order drawer. It is a demo invoice with a DEMO-GSTIN and the notice “Demo invoice — not a tax document”; your finance team may not accept it for reimbursement.',
          after: 120,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(24);
    return ticket({
      number: 2016,
      customerKey: 'ganesh',
      orderNumber: 'DEC-2045',
      assigneeEmail: ARJUN,
      subject: 'Does the millet mix contain nuts?',
      description:
        'We have a guest with a nut allergy. Does the five-millet breakfast mix contain nuts or share a production line with nuts?',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'PRODUCT_QUESTION',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 5 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 22 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Does the millet mix contain nuts or share a line with nuts?',
          after: 0,
        },
        {
          author: 'USER',
          email: ARJUN,
          body: 'The mix itself contains no nuts. It is packed in a facility that also handles peanuts and cashews, so we cannot guarantee an allergen-free line. For a severe allergy we would recommend against it. The ingredient and allergen details are printed on the pack.',
          after: 180,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(5);
    return ticket({
      number: 2017,
      customerKey: 'kishore',
      orderNumber: 'DEC-2043',
      assigneeEmail: MEERA,
      subject: 'UPI debited but DEC-2043 still shows payment pending',
      description:
        'The bank says the UPI payment for six pickle jars went through, but the order still shows payment pending. The money has left my account.',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      category: 'PAYMENT',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Customer reports a completed UPI debit for DEC-2043 while the demo ledger shows a pending payment. Finance must match the bank reference before dispatch.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 20 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'The UPI payment left my account but the order still says pending. Please check before you dispatch.',
          after: 0,
        },
        {
          author: 'USER',
          email: MEERA,
          body: 'Thank you for flagging this. Please send the UPI reference or the bank narration from the debit message; do not share a PIN or OTP. I have placed the order on payment review and will not dispatch it until the settlement is matched in the demo ledger.',
          after: 20,
        },
        {
          author: 'USER',
          email: KAVYA,
          visibility: 'INTERNAL',
          body: 'Demo ledger shows no settlement against DEMO-DEC-PAY-0003. If finance cannot match a reference by 5 pm, keep the order on hold and ask the customer to contact the bank. Do not mark it paid manually without a matching narration.',
          after: 40,
        },
      ]),
    });
  })(),
];

const kaveriTickets: SeedTicket[] = [
  (() => {
    const createdAt = daysAgoDate(14);
    return ticket({
      number: 3001,
      customerKey: 'deepa',
      orderNumber: 'KAV-3011',
      assigneeEmail: LAKSHMI,
      subject: 'Which soap is safest for very sensitive skin?',
      description:
        'I have reacted to commercial soaps before. Is the sandalwood soap suitable for sensitive skin, or should I try something else?',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'PRODUCT_QUESTION',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 90 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 4 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 22 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Is the sandalwood soap suitable for very sensitive skin?',
          after: 0,
        },
        {
          author: 'USER',
          email: LAKSHMI,
          body: 'The soap uses a short ingredient list with coconut and olive oil and no synthetic fragrance. Patch-test on the inner forearm for two days before using it in the shower. If you are sensitive to essential oils, the unscented soap is a safer first step.',
          after: 90,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(12);
    return ticket({
      number: 3002,
      customerKey: 'irfan',
      orderNumber: 'KAV-3016',
      assigneeEmail: LAKSHMI,
      subject: 'Face pack caused redness and burning',
      description:
        'I used the turmeric face pack last night and my cheeks are red and burning. I have stopped using it. The face mist was fine. I want a refund for the face pack.',
      status: 'WAITING_FOR_APPROVAL',
      priority: 'URGENT',
      category: 'PRODUCT_ISSUE',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Adverse skin reaction reported after using the turmeric face pack. Customer wants a refund. Medical escalation language avoided; refund proposed pending approval.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 12 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'My cheeks are red and burning after the face pack. I have stopped using it and want a refund.',
          after: 0,
        },
        {
          author: 'USER',
          email: LAKSHMI,
          body: 'I am sorry this happened. Please stop using the product, wash the area with cool water, and seek medical advice if the redness spreads or does not settle. Do not apply anything else to the area. I have recorded the batch details and put a refund for the face pack forward for approval.',
          after: 12,
        },
        {
          author: 'USER',
          email: LAKSHMI,
          visibility: 'INTERNAL',
          body: 'Batch KAV-FACE-04-B22. Customer reports redness and burning; face mist was fine. Refund value ₹349 is below the ₹2,500 threshold, but an adverse reaction requires a documented manager decision. Do not admit liability in writing.',
          after: 30,
        },
        {
          author: 'AI',
          body: 'Investigation: order KAV-3016 delivered 11 days ago. Product care guide advises discontinuing use on irritation. Refund eligible under the product issue policy; approval required for a reaction report. Proposed refund ₹658.72 for the full order or ₹349 for the face pack.',
          after: 35,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(20);
    return ticket({
      number: 3003,
      customerKey: 'ritu',
      orderNumber: 'KAV-3019',
      assigneeEmail: SIDDHARTH,
      subject: 'DTDC says the parcel is lost',
      description:
        'The tracking says LOST after the Salem hub scan. These were two shampoos and a hair oil. I need them replaced or refunded.',
      status: 'OPEN',
      priority: 'URGENT',
      category: 'DELIVERY_ISSUE',
      sentiment: 'ANGRY',
      aiSummary:
        'DTDC shipment marked lost after a Salem hub scan. Replacement or refund requires a decision; replacement stock is available.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 25 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'DTDC says the parcel is lost. I need a replacement or refund.',
          after: 0,
        },
        {
          author: 'USER',
          email: SIDDHARTH,
          body: 'I am sorry, Ritu. I have confirmed the lost status with DTDC and opened a claim. We can send a replacement by India Post or Blue Dart, or record a refund. A replacement usually reaches Thiruvananthapuram in three to four working days. Which would you prefer?',
          after: 25,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(20);
    return ticket({
      number: 3004,
      customerKey: 'ananth',
      orderNumber: 'KAV-3012',
      assigneeEmail: SIDDHARTH,
      subject: 'GST invoice for the twelve gift boxes',
      description:
        'Please email the GST invoice for KAV-3012. Our accounts team needs it for the monthly purchase register.',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      category: 'BILLING',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 45 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 2 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Please email the GST invoice for KAV-3012.',
          after: 0,
        },
        {
          author: 'USER',
          email: SIDDHARTH,
          body: 'The invoice is attached and also available in the order drawer. It is a demo invoice with a DEMO-GSTIN and the notice “Demo invoice — not a tax document”, so it cannot be used in your purchase register. The IGST breakdown is shown for the Karnataka-to-Karnataka supply.',
          after: 45,
        },
        {
          author: 'CUSTOMER',
          body: 'Understood. We will use it only for the demo review.',
          after: 100,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(3);
    return ticket({
      number: 3005,
      customerKey: 'sneha',
      orderNumber: 'KAV-3015',
      assigneeEmail: LAKSHMI,
      subject: 'Will the bridal boxes arrive before the wedding?',
      description:
        'The wedding is on Saturday. The tracking shows the parcel in Pune but no out-for-delivery scan yet. Can you confirm it will arrive by Friday?',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      category: 'ORDER_STATUS',
      sentiment: 'FRUSTRATED',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 18 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Wedding is Saturday. Will the boxes arrive by Friday?',
          after: 0,
        },
        {
          author: 'USER',
          email: LAKSHMI,
          body: 'The parcel reached the Pune facility this morning. I have asked Blue Dart to prioritise it for out-for-delivery tomorrow and will share the rider details once assigned. If there is no scan by tomorrow noon, I will arrange a local replacement from our Pune stock.',
          after: 18,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(10);
    return ticket({
      number: 3006,
      customerKey: 'chetan',
      assigneeEmail: LAKSHMI,
      subject: 'Are the soaps suitable for a co-working washroom?',
      description:
        'We want to place a monthly order for our co-working washrooms. Do the soaps hold up with frequent use, and can you supply a wall-mounted dish?',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'PRODUCT_QUESTION',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 2 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 26 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Do the soaps hold up in a co-working washroom? Can you supply a wall dish?',
          after: 0,
        },
        {
          author: 'USER',
          email: LAKSHMI,
          body: 'The soaps are cured for six weeks and last well with frequent use if they drain between washes. We do not sell wall-mounted dishes yet, but a draining tray works. For a monthly order of 20 soaps we can set up a recurring demo order.',
          after: 120,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(36);
    return ticket({
      number: 3007,
      customerKey: 'deepa',
      orderNumber: 'KAV-3017',
      assigneeEmail: LAKSHMI,
      subject: 'Shea butter has a grainy texture',
      description:
        'The shea butter feels grainy when I rub it between my fingers. Is that normal, or has it gone bad?',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'PRODUCT_QUESTION',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 5 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 24 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'The shea butter feels grainy. Is it still safe?',
          after: 0,
        },
        {
          author: 'USER',
          email: LAKSHMI,
          body: 'Graininess is normal in unrefined shea butter and comes from the natural fat crystals. Warm a small amount in your palms and it will smooth out. If it smells rancid or has dark spots, send a photo and we will replace it.',
          after: 180,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(28);
    return ticket({
      number: 3008,
      customerKey: 'ananth',
      orderNumber: 'KAV-3018',
      assigneeEmail: SIDDHARTH,
      subject: 'When will the six gift boxes ship?',
      description:
        'We placed KAV-3018 yesterday. The label is created but there is no pickup scan yet. Can you confirm the dispatch date?',
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      category: 'ORDER_STATUS',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 50 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'When will KAV-3018 ship? The label is created but not picked up.',
          after: 0,
        },
        {
          author: 'USER',
          email: SIDDHARTH,
          body: 'The boxes are packed and waiting for the Delhivery pickup window this evening. If the pickup is scanned before 6 pm, Bengaluru delivery will be the day after tomorrow. I will send the tracking update once the scan appears.',
          after: 50,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(2);
    return ticket({
      number: 3009,
      customerKey: 'ritu',
      assigneeEmail: LAKSHMI,
      subject: 'How often should I use the herbal hair oil?',
      description:
        'I have been using the hair oil twice a week. Should I increase it for hair fall, or will that make my scalp greasy?',
      status: 'WAITING_FOR_CUSTOMER',
      priority: 'MEDIUM',
      category: 'PRODUCT_QUESTION',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 4 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'How often should I use the hair oil for hair fall?',
          after: 0,
        },
        {
          author: 'USER',
          email: LAKSHMI,
          body: 'Twice a week is a good starting point. Apply to the scalp, leave it for an hour, and wash with a mild shampoo. Increasing the frequency will not speed up hair growth and may leave the scalp greasy. Please give it six to eight weeks, and see a dermatologist if hair fall continues. Could you share your hair type so I can be more specific?',
          after: 240,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(23);
    return ticket({
      number: 3010,
      customerKey: 'sneha',
      assigneeEmail: SIDDHARTH,
      subject: 'Bulk price for bridesmaid gift boxes',
      description:
        'I loved the bridal glow box. We need six more for the bridesmaids. Is there a bulk price if we order this week?',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'PRODUCT_QUESTION',
      sentiment: 'POSITIVE',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 1 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 20 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Bulk price for six bridesmaid gift boxes this week?',
          after: 0,
        },
        {
          author: 'USER',
          email: SIDDHARTH,
          body: 'For six boxes we can offer a 10% demo discount and wrap each box with a name tag. If you confirm the delivery PIN code by tomorrow, we can dispatch all six together and have them reach Pune before Friday.',
          after: 60,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(40);
    return ticket({
      number: 3011,
      customerKey: 'ananth',
      assigneeEmail: SIDDHARTH,
      subject: 'Change the delivery contact for our stores',
      description:
        'Please use our Jayanagar store manager as the delivery contact from now on. The current number is our accountant’s.',
      status: 'CLOSED',
      priority: 'LOW',
      category: 'ACCOUNT',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 5 * 60 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 6 * 60 * 60 * 1_000),
      closedAt: new Date(createdAt.getTime() + 25 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Please change the delivery contact to our Jayanagar store manager.',
          after: 0,
        },
        {
          author: 'USER',
          email: SIDDHARTH,
          body: 'Updated the contact name and phone number on the customer record. Please share the manager’s full name if you would like it to appear on future invoices too.',
          after: 300,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = hoursAgoDate(5);
    return ticket({
      number: 3012,
      customerKey: 'chetan',
      orderNumber: 'KAV-3020',
      assigneeEmail: LAKSHMI,
      subject: 'Please confirm my COD soap order',
      description:
        'I placed KAV-3020 with cash on delivery. I have not received a confirmation call. Is the order confirmed?',
      status: 'OPEN',
      priority: 'MEDIUM',
      category: 'ORDER_STATUS',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: null,
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Is the COD order KAV-3020 confirmed? I have not received a call.',
          after: 0,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(16);
    return ticket({
      number: 3013,
      customerKey: 'deepa',
      assigneeEmail: LAKSHMI,
      subject: 'Soap from my previous order crumbled after two weeks',
      description:
        'One of the soaps from my last order crumbled in the middle after two weeks. I kept it on a draining dish. Is that a curing problem?',
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      category: 'PRODUCT_ISSUE',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'One soap crumbled after two weeks on a draining dish. Is it a curing problem?',
          after: 0,
        },
        {
          author: 'USER',
          email: LAKSHMI,
          body: 'A soap can crumble if it stays damp between uses or if there was a small air pocket during curing. Please share a photo and the batch stamp so we can check the batch. If it is a curing fault, we will replace it at no cost.',
          after: 180,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(8);
    return ticket({
      number: 3014,
      customerKey: 'ritu',
      orderNumber: 'KAV-3019',
      assigneeEmail: SIDDHARTH,
      subject: 'I paid by net banking — can I get the refund now?',
      description:
        'The parcel is lost and I do not want a replacement. Please refund the net banking payment for KAV-3019 to my account.',
      status: 'WAITING_FOR_APPROVAL',
      priority: 'HIGH',
      category: 'REFUND_REQUEST',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Lost shipment confirmed by carrier. Customer requests a refund instead of replacement. Refund above ₹2,500 threshold requires manager approval.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 35 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'I do not want a replacement. Please refund the net banking payment for KAV-3019.',
          after: 0,
        },
        {
          author: 'USER',
          email: SIDDHARTH,
          body: 'Because the carrier has confirmed the parcel as lost, a refund is appropriate. The amount is below our ₹2,500 approval line, but because a carrier claim is open I am still sending it for a manager sign-off before I record it. I have submitted the request with the carrier confirmation and will update you today.',
          after: 35,
        },
        {
          author: 'USER',
          email: SIDDHARTH,
          visibility: 'INTERNAL',
          body: 'Net banking refund for ₹1,057.00. Carrier LOST confirmation attached. Approval pending; do not mark the payment refunded until the approval executes.',
          after: 70,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(11);
    return ticket({
      number: 3015,
      customerKey: 'chetan',
      orderNumber: 'KAV-3014',
      assigneeEmail: SIDDHARTH,
      subject: 'Invoice for the welcome-kit order',
      description:
        'Please send the invoice for KAV-3014 so we can close our petty-cash book. The order was paid by UPI.',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      category: 'BILLING',
      sentiment: 'NEUTRAL',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 80 * 60 * 1_000),
      resolvedAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'Please send the invoice for KAV-3014 for our petty-cash book.',
          after: 0,
        },
        {
          author: 'USER',
          email: SIDDHARTH,
          body: 'The demo invoice is attached. It shows the UPI payment reference, the inclusive GST split and the required “Demo invoice — not a tax document” notice. Please note that it cannot be used as a real tax invoice.',
          after: 80,
        },
      ]),
    });
  })(),
  (() => {
    const createdAt = daysAgoDate(6);
    return ticket({
      number: 3016,
      customerKey: 'deepa',
      orderNumber: 'KAV-3011',
      assigneeEmail: LAKSHMI,
      subject: 'Delivery confirmed but the parcel is not here',
      description:
        'India Post marked my parcel delivered yesterday, but nothing was handed to me. The security desk says they did not receive it either.',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      category: 'DELIVERY_ISSUE',
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Proof of delivery conflicts with customer statement. Request delivery photo and postman beat details before offering a replacement.',
      createdAt,
      firstResponseAt: new Date(createdAt.getTime() + 30 * 60 * 1_000),
      messages: conversation(createdAt, [
        {
          author: 'CUSTOMER',
          body: 'India Post says delivered but I have not received anything. The security desk does not have it either.',
          after: 0,
        },
        {
          author: 'USER',
          email: LAKSHMI,
          body: 'I have asked the Mysuru GPO for the delivery beat details and any proof-of-delivery photo. Please check with your neighbours and the security desk once more; if the parcel is not traced by tomorrow, we will send a replacement and raise a carrier claim.',
          after: 30,
        },
      ]),
    });
  })(),
];

function daysAgoDate(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1_000);
}

function hoursAgoDate(hours: number): Date {
  return new Date(Date.now() - hours * 60 * 60 * 1_000);
}

export const TICKETS: Record<DemoOrgSlug, SeedTicket[]> = {
  'narmada-home-living': narmadaTickets,
  'deccan-pantry': deccanTickets,
  'kaveri-organics': kaveriTickets,
};
