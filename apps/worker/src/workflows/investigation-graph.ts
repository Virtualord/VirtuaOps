import { randomUUID } from 'node:crypto';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import {
  TRIAGE_SYSTEM_PROMPT,
  buildTriagePrompt,
  triageResultSchema,
  type TriageContext,
  type TriageResult,
} from '@virtuaops/ai';
import { prisma } from '@virtuaops/database';
import { ai } from '../clients';
import { logger } from '../logger';
import { publishRealtime } from '../realtime';
import { loadTicketContext, retrieveKnowledge } from './context';

const InvestigationState = Annotation.Root({
  organizationId: Annotation<string>,
  ticketId: Annotation<string>,
  runId: Annotation<string>,
  threadId: Annotation<string>,
  query: Annotation<string>,
  context: Annotation<TriageContext | null>,
  triage: Annotation<TriageResult | null>,
});

export type InvestigationStateValue = typeof InvestigationState.State;

export interface InvestigationGraphInput {
  organizationId: string;
  ticketId: string;
  runId: string;
  threadId: string;
}

export interface InvestigationGraphOutput {
  context: TriageContext;
  triage: TriageResult;
}

async function checkpoint(
  state: InvestigationStateValue,
  step: string,
  summary: Record<string, unknown>,
): Promise<void> {
  await prisma.$transaction([
    prisma.aIRun.updateMany({
      where: { id: state.runId, organizationId: state.organizationId },
      data: { currentStep: step },
    }),
    prisma.aICheckpoint.create({
      data: {
        organizationId: state.organizationId,
        runId: state.runId,
        threadId: state.threadId,
        checkpointId: randomUUID(),
        step,
        state: summary as never,
      },
    }),
  ]);

  await publishRealtime(state.organizationId, 'ai.run.progress', {
    runId: state.runId,
    ticketId: state.ticketId,
    step,
    status: 'RUNNING',
  }).catch((error: unknown) => {
    logger.warn({ err: error, runId: state.runId }, 'failed to publish progress');
  });
}

/**
 * LangGraph orchestration for ticket investigation. Every node persists a
 * durable checkpoint and the current step before the next node runs, so a
 * failed run can be audited and restarted without losing its evidence trail.
 */
export async function runInvestigationGraph(
  input: InvestigationGraphInput,
): Promise<InvestigationGraphOutput> {
  const graph = new StateGraph(InvestigationState)
    .addNode('load_ticket_context', async (state) => {
      const { context, query } = await loadTicketContext(state.organizationId, state.ticketId);
      const next = { ...state, context, query };
      await checkpoint(next, 'load_ticket_context', {
        ticketNumber: context.ticket.number,
        hasOrder: Boolean(context.order),
        hasShipment: Boolean(context.shipment),
        messageCount: context.ticket.messages.length,
      });
      return { context, query };
    })
    .addNode('retrieve_policy', async (state) => {
      if (!state.context) throw new Error('Ticket context is missing');
      const knowledge = await retrieveKnowledge(state.organizationId, state.query, 5);
      const context = { ...state.context, knowledge };
      const next = { ...state, context };
      await checkpoint(next, 'retrieve_policy', {
        query: state.query.slice(0, 300),
        matches: knowledge.map((item) => ({
          title: item.title,
          chunkIndex: item.chunkIndex,
          score: Number(item.score.toFixed(4)),
        })),
      });
      return { context };
    })
    .addNode('analyze_ticket', async (state) => {
      if (!state.context) throw new Error('Ticket context is missing');
      const result = await ai.generateObject({
        task: 'ticket_triage',
        system: TRIAGE_SYSTEM_PROMPT,
        prompt: buildTriagePrompt(state.context),
        schema: triageResultSchema,
        context: state.context,
      });
      const next = { ...state, triage: result.data };
      await checkpoint(next, 'analyze_ticket', {
        model: ai.model,
        provider: ai.name,
        usage: result.usage,
        latencyMs: result.latencyMs,
        classification: result.data.classification,
        recommendation: {
          action: result.data.recommendation.action,
          approvalRequired: result.data.recommendation.approvalRequired,
          amountCents: result.data.recommendation.amountCents,
        },
      });
      return { triage: result.data };
    })
    .addEdge(START, 'load_ticket_context')
    .addEdge('load_ticket_context', 'retrieve_policy')
    .addEdge('retrieve_policy', 'analyze_ticket')
    .addEdge('analyze_ticket', END)
    .compile();

  const result = await graph.invoke({
    organizationId: input.organizationId,
    ticketId: input.ticketId,
    runId: input.runId,
    threadId: input.threadId,
  });

  if (!result.context || !result.triage) {
    throw new Error('Investigation graph finished without a triage result');
  }

  return { context: result.context, triage: result.triage };
}
