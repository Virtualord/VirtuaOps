import { formatCurrency } from '@virtuaops/shared';
import {
  TRIAGE_SYSTEM_PROMPT,
  type TriageContext,
  type TriageResult,
  triageResultSchema,
} from '../triage';
import type {
  AIProvider,
  ChatWithToolsRequest,
  ChatWithToolsResult,
  GenerateObjectRequest,
  GenerateObjectResult,
  GenerateTextRequest,
  GenerateTextResult,
  ToolCall,
} from '../types';
import { ProviderError } from '../types';

const SENTIMENT_ANGRY = /unacceptable|furious|angry|never again|chargeback|lawyer|terrible/i;
const SENTIMENT_FRUSTRATED =
  /frustrat|disappoint|again|delay|still|hasn't|has not|missed|wrong|late|failed/i;
const SENTIMENT_POSITIVE = /thank|love|great|appreciate|lovely/i;
const URGENT = /urgent|asap|immediately|second time|twice|furious|leaving|deadline/i;

function firstName(name: string): string {
  return name.split(/\s+/)[0] ?? 'there';
}

function isTriageContext(value: unknown): value is TriageContext {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<TriageContext>;
  return (
    typeof candidate.organization === 'object' &&
    typeof candidate.ticket === 'object' &&
    typeof candidate.customer === 'object' &&
    Array.isArray(candidate.knowledge)
  );
}

function buildTriageResult(context: TriageContext): TriageResult {
  const text = [
    context.ticket.subject,
    context.ticket.description,
    ...context.ticket.messages.slice(-4).map((message) => message.body),
  ].join(' ');

  const sentiment = SENTIMENT_ANGRY.test(text)
    ? 'ANGRY'
    : SENTIMENT_FRUSTRATED.test(text)
      ? 'FRUSTRATED'
      : SENTIMENT_POSITIVE.test(text)
        ? 'POSITIVE'
        : 'NEUTRAL';

  const order = context.order;
  const shipment = context.shipment;
  const firstNameValue = firstName(context.customer.name);
  const orderLabel = order?.orderNumber ?? 'this request';
  const approvalThreshold = context.organization.approvalThreshold;

  let action: TriageResult['recommendation']['action'] = 'SEND_RESPONSE';
  let approvalRequired = false;
  let amount: string | null = null;
  let customerMessage: string;
  let rationale: string;

  const refundCue =
    context.ticket.category === 'REFUND_REQUEST' ||
    (/\brefund\b/i.test(text) && context.ticket.category !== 'RETURN_REQUEST');
  const deliveryCue =
    context.ticket.category === 'DELIVERY_ISSUE' ||
    /not arrived|hasn't arrived|has not arrived|missing|not received|delivery|tracking/i.test(text);

  const estimatedDelivery = shipment?.estimatedDeliveryAt
    ? new Date(shipment.estimatedDeliveryAt)
    : null;
  const isLate = estimatedDelivery ? estimatedDelivery.getTime() < Date.now() : false;
  const deliveryFailed = shipment?.status === 'FAILED' || shipment?.status === 'RETURNED';
  const deliveredButMissing =
    shipment?.status === 'DELIVERED' &&
    /not received|not arrived|nothing was received|missing/i.test(text);

  if (refundCue && order) {
    action = 'REFUND';
    approvalRequired = true;
    amount = order.total;
    customerMessage = `Hi ${firstNameValue} — I've confirmed that your return for ${orderLabel} passed inspection. I'm completing the refund review for ${formatCurrency(order.total, order.currency)} now, and I'll confirm as soon as the refund is issued to your original payment method.`;
    rationale = `The linked order ${orderLabel} totals ${formatCurrency(order.total, order.currency)}. Company policy requires manager approval for refunds above ${formatCurrency(approvalThreshold, order.currency)} before execution.`;
  } else if (deliveryCue && order && (deliveryFailed || isLate || deliveredButMissing)) {
    action = 'RESHIPMENT';
    approvalRequired = true;
    const cause = deliveryFailed
      ? 'a carrier delivery exception'
      : deliveredButMissing
        ? 'a delivery that was marked complete but not received'
        : 'a carrier delay past the promised delivery date';
    customerMessage = `Hi ${firstNameValue} — I've confirmed ${orderLabel} is affected by ${cause}. I'm arranging a priority replacement at no cost and will send you tracking as soon as it's created.`;
    rationale = `${cause[0]?.toUpperCase() ?? ''}${cause.slice(1)} on ${orderLabel}. Policy permits a priority reshipment for a delayed or failed delivery, subject to manager approval before dispatch.`;
  } else if (context.ticket.category === 'RETURN_REQUEST') {
    const policy = context.knowledge[0]?.excerpt;
    customerMessage = `Hi ${firstNameValue} — unused products can be returned within 30 days of delivery in their original packaging. ${
      policy
        ? 'Return shipping is free for defective or incorrectly shipped items; otherwise the customer covers return shipping.'
        : ''
    } I've shared your request with the team and will confirm the best next step for ${orderLabel} shortly.`;
    rationale =
      'The customer is asking about return eligibility. The retrieved returns policy provides the applicable window and shipping rules; no consequential action is required.';
  } else if (context.ticket.category === 'BILLING') {
    customerMessage = `Hi ${firstNameValue} — I've passed your billing request for ${orderLabel} to our finance team and asked them to reissue the document. I'll confirm as soon as the updated copy is ready.`;
    rationale =
      'The request concerns a billing document rather than a refund or shipment action. Finance review is required before confirming a reissue.';
  } else {
    customerMessage = `Hi ${firstNameValue} — thanks for the detail. I've confirmed the current status of ${orderLabel} and shared your note with the team. I'll follow up with the exact next step as soon as it is confirmed.`;
    rationale =
      'No consequential action is supported by the current evidence. Acknowledging the request and escalating internally is the safe resolution.';
  }

  const priority: TriageResult['classification']['priority'] = URGENT.test(text)
    ? 'URGENT'
    : action === 'REFUND' || action === 'RESHIPMENT' || context.customer.status === 'VIP'
      ? 'HIGH'
      : context.ticket.priority;

  const findings = [
    `${context.customer.name} is a ${context.customer.status.toLowerCase()} customer.`,
    order
      ? `Order ${order.orderNumber} is ${order.status.toLowerCase()} for ${formatCurrency(order.total, order.currency)}.`
      : 'No order is linked to this ticket.',
    shipment
      ? `Shipment via ${shipment.carrier} is ${shipment.status.toLowerCase()}${
          shipment.lastLocation ? `; latest location: ${shipment.lastLocation}` : ''
        }.`
      : 'No shipment is linked to this order.',
    context.knowledge.length > 0
      ? `${context.knowledge.length} policy excerpt(s) matched the investigation query.`
      : 'No policy excerpts matched the investigation query.',
  ];

  const risks: string[] = [];
  if (action === 'REFUND') {
    risks.push('Refund requires a manager decision before the payment record is changed.');
    risks.push('Duplicate submissions must be prevented by the approval idempotency key.');
  }
  if (action === 'RESHIPMENT') {
    risks.push('Do not dispatch a second shipment before the approval is recorded.');
    risks.push('Confirm the delivery address before creating a replacement shipment.');
  }
  if (deliveredButMissing) {
    risks.push('The carrier proof of delivery may conflict with the customer statement.');
  }
  if (risks.length === 0) {
    risks.push('No high-risk side effect identified; a human should still review the response.');
  }

  return triageResultSchema.parse({
    classification: {
      category: context.ticket.category,
      priority,
      sentiment,
      confidence: context.knowledge.length > 0 ? 0.93 : 0.82,
      summary: `${context.customer.name} reports ${context.ticket.subject.toLowerCase()}. ${
        order ? `Order ${order.orderNumber} is ${order.status.toLowerCase()}.` : ''
      }${shipment ? ` Shipment is ${shipment.status.toLowerCase()}.` : ''}`.trim(),
    },
    analysis: { findings, risks },
    recommendation: { action, approvalRequired, amount, rationale, customerMessage },
    citations: context.knowledge.slice(0, 3).map((item) => ({
      title: item.title,
      chunkIndex: item.chunkIndex,
      excerpt: item.excerpt.slice(0, 500),
    })),
  });
}

export interface MockToolScriptStep {
  name: string;
  arguments: Record<string, unknown>;
}

/**
 * Deterministic provider for development, CI and demos. It exercises the full
 * provider contract but never claims semantic model quality. Output is derived
 * from the supplied evidence through explicit rules, not a language model.
 */
export class MockAIProvider implements AIProvider {
  readonly name = 'mock' as const;
  readonly model: string;
  private readonly toolScript: MockToolScriptStep[];

  constructor(model = 'mock/nemotron-deterministic-v1', toolScript: MockToolScriptStep[] = []) {
    this.model = model;
    this.toolScript = toolScript;
  }

  /**
   * Deterministic tool selection for the triage workflow. The mock requests
   * each offered read tool at most once, in a fixed order, then answers with
   * the same JSON triage contract built from the structured tool results in
   * the conversation. An explicit constructor script overrides this order.
   */
  async chatWithTools(request: ChatWithToolsRequest): Promise<ChatWithToolsResult> {
    const startedAt = performance.now();
    const serialized = request.messages.map((message) =>
      message.role === 'assistant' ? (message.toolCalls ?? []) : [],
    );
    const priorCalls = serialized.flat();
    const toolResults = new Map<string, unknown>();
    for (const message of request.messages) {
      if (message.role !== 'tool') continue;
      try {
        toolResults.set(message.name, JSON.parse(message.content) as unknown);
      } catch {
        toolResults.set(message.name, message.content);
      }
    }
    const offered = new Set(request.tools.map((tool) => tool.name));
    const calledNames = new Set(priorCalls.map((call) => call.name));
    const nextCall = (name: string, args: Record<string, unknown>): ChatWithToolsResult => ({
      content: null,
      toolCalls: [
        { id: `mock-call-${priorCalls.length + 1}`, name, arguments: args } satisfies ToolCall,
      ],
      usage: estimateUsage('system', 'prompt', name),
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
      finishReason: 'tool_calls',
    });

    const scripted = this.toolScript[priorCalls.length];
    if (scripted && offered.has(scripted.name) && !calledNames.has(scripted.name)) {
      return nextCall(scripted.name, scripted.arguments);
    }

    const context = request.context;
    if (!isTriageContext(context)) {
      throw new ProviderError(
        'AI_NOT_CONFIGURED',
        'The mock tool provider requires structured ticket context or an explicit tool script',
      );
    }

    if (
      offered.has('get_order_details') &&
      context.order &&
      !calledNames.has('get_order_details')
    ) {
      return nextCall('get_order_details', { orderNumber: context.order.orderNumber });
    }
    if (
      offered.has('get_shipment_status') &&
      context.shipment &&
      !calledNames.has('get_shipment_status')
    ) {
      return nextCall(
        'get_shipment_status',
        context.order ? { orderNumber: context.order.orderNumber } : {},
      );
    }
    if (offered.has('search_knowledge') && !calledNames.has('search_knowledge')) {
      return nextCall('search_knowledge', {
        query: `${context.ticket.subject} ${context.ticket.category.replaceAll('_', ' ')}`,
        limit: 5,
      });
    }

    const knowledgeResult = toolResults.get('search_knowledge') as
      { results?: TriageContext['knowledge'] } | undefined;
    const enriched: TriageContext = {
      ...context,
      knowledge: knowledgeResult?.results ?? context.knowledge,
    };
    const result = buildTriageResult(enriched);
    return {
      content: JSON.stringify(result),
      toolCalls: [],
      usage: estimateUsage('system', 'prompt', JSON.stringify(result)),
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
      finishReason: 'stop',
    };
  }

  async generateObject<T>(request: GenerateObjectRequest<T>): Promise<GenerateObjectResult<T>> {
    if (request.task !== 'ticket_triage') {
      throw new ProviderError(
        'AI_NOT_CONFIGURED',
        `The mock provider has no deterministic script for task "${request.task}"`,
      );
    }
    if (!isTriageContext(request.context)) {
      throw new ProviderError(
        'AI_OUTPUT_INVALID',
        'The mock triage task requires structured ticket context',
      );
    }

    const result = buildTriageResult(request.context);
    const data = request.schema.parse(result);
    return {
      data,
      usage: estimateUsage(request.system, request.prompt, JSON.stringify(result)),
      latencyMs: 1,
    };
  }

  async generateText(request: GenerateTextRequest): Promise<GenerateTextResult> {
    if (request.task !== 'ticket_summary') {
      throw new ProviderError(
        'AI_NOT_CONFIGURED',
        `The mock provider has no deterministic script for task "${request.task}"`,
      );
    }
    if (!isTriageContext(request.context)) {
      throw new ProviderError('AI_OUTPUT_INVALID', 'Missing structured context');
    }
    const text = `${request.context.customer.name}: ${request.context.ticket.subject}. ${
      request.context.order
        ? `Order ${request.context.order.orderNumber} is ${request.context.order.status.toLowerCase()}.`
        : 'No order linked.'
    }`;
    return {
      text,
      usage: estimateUsage(request.system, request.prompt, text),
      latencyMs: 1,
    };
  }
}

function estimateUsage(system: string, prompt: string, output: string) {
  const promptTokens = Math.ceil((system.length + prompt.length) / 4);
  const completionTokens = Math.ceil(output.length / 4);
  return { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens };
}

export { TRIAGE_SYSTEM_PROMPT };
