import { prisma } from '@virtuaops/database';
import { logger } from '../logger';
import { runInvestigation } from './investigation';

export const STALE_RUN_MS = 15 * 60 * 1_000;

export interface RecoverableRun {
  id: string;
  status: string;
  currentStep: string | null;
  updatedAt: Date;
}

export interface RecoverableApproval {
  id: string;
  runId: string | null;
  status: string;
  decidedAt: Date | null;
}

export type RecoveryAction =
  | { type: 'resume'; runId: string }
  | { type: 'restart'; runId: string }
  | { type: 'resetApproval'; approvalId: string };

function isTerminalApproval(status: string): boolean {
  return status === 'EXECUTED' || status === 'REJECTED';
}

/**
 * Pure recovery planning, kept separate from IO so the policy is unit
 * testable: resume runs whose database approval is already terminal,
 * restart runs abandoned mid-execution, and reset approvals abandoned
 * mid-execution back to APPROVED so the executor can claim them again.
 */
export function selectRecoveryActions(input: {
  runs: RecoverableRun[];
  approvals: RecoverableApproval[];
  now?: Date;
  staleMs?: number;
}): RecoveryAction[] {
  const now = input.now ?? new Date();
  const staleBefore = now.getTime() - (input.staleMs ?? STALE_RUN_MS);
  const approvalByRun = new Map<string, RecoverableApproval>();
  for (const approval of input.approvals) {
    if (approval.runId && !approvalByRun.has(approval.runId)) {
      approvalByRun.set(approval.runId, approval);
    }
  }

  const actions: RecoveryAction[] = [];
  for (const approval of input.approvals) {
    if (
      approval.status === 'EXECUTING' &&
      approval.decidedAt &&
      approval.decidedAt.getTime() <= staleBefore
    ) {
      actions.push({ type: 'resetApproval', approvalId: approval.id });
    }
  }

  for (const run of input.runs) {
    const approval = approvalByRun.get(run.id);
    const approvalTerminal = approval ? isTerminalApproval(approval.status) : false;
    if (run.status === 'QUEUED' && run.updatedAt.getTime() <= staleBefore) {
      // The queue job was lost (e.g. Redis flushed while the API kept
      // accepting work). Re-drive the investigation; claiming is idempotent.
      actions.push({ type: 'restart', runId: run.id });
      continue;
    }
    if (run.status === 'WAITING_FOR_APPROVAL' && approvalTerminal) {
      actions.push({ type: 'resume', runId: run.id });
    } else if (
      run.status === 'RUNNING' &&
      run.currentStep === 'resuming_after_approval' &&
      approvalTerminal &&
      run.updatedAt.getTime() <= staleBefore
    ) {
      actions.push({ type: 'resume', runId: run.id });
    } else if (
      run.status === 'RUNNING' &&
      run.currentStep !== 'resuming_after_approval' &&
      run.updatedAt.getTime() <= staleBefore
    ) {
      actions.push({ type: 'restart', runId: run.id });
    }
  }
  return actions;
}

export interface RecoverySummary {
  resumed: number;
  restarted: number;
  resetApprovals: number;
}

/**
 * Startup recovery for interrupted jobs. Runs sequentially and is safe to
 * call on every boot: every action it triggers is claimed/idempotent in
 * the investigation and approval processors.
 */
export async function recoverInterruptedWork(
  options: {
    now?: Date;
    staleMs?: number;
    resumeRun?: (runId: string) => Promise<unknown>;
  } = {},
): Promise<RecoverySummary> {
  const now = options.now ?? new Date();
  const staleMs = options.staleMs ?? STALE_RUN_MS;
  const staleBefore = new Date(now.getTime() - staleMs);
  const resumeRun = options.resumeRun ?? runInvestigation;

  const [staleApprovals, waitingRuns, staleRuns, staleQueuedRuns] = await Promise.all([
    prisma.approval.findMany({
      where: { status: 'EXECUTING', decidedAt: { lte: staleBefore } },
      select: { id: true, runId: true, status: true, decidedAt: true },
      take: 100,
    }),
    prisma.aIRun.findMany({
      where: { status: 'WAITING_FOR_APPROVAL' },
      select: { id: true, status: true, currentStep: true, updatedAt: true },
      take: 100,
    }),
    prisma.aIRun.findMany({
      where: { status: 'RUNNING', updatedAt: { lte: staleBefore } },
      select: { id: true, status: true, currentStep: true, updatedAt: true },
      take: 100,
    }),
    prisma.aIRun.findMany({
      where: { status: 'QUEUED', updatedAt: { lte: staleBefore } },
      select: { id: true, status: true, currentStep: true, updatedAt: true },
      take: 100,
    }),
  ]);

  const allRuns = [...waitingRuns, ...staleRuns, ...staleQueuedRuns];
  const runIds = [...new Set(allRuns.map((run) => run.id))];
  const approvals = await prisma.approval.findMany({
    where: {
      OR: [
        { id: { in: staleApprovals.map((approval) => approval.id) } },
        { runId: { in: runIds } },
      ],
    },
    select: { id: true, runId: true, status: true, decidedAt: true },
    take: 500,
  });

  const actions = selectRecoveryActions({
    runs: allRuns,
    approvals: [...staleApprovals, ...approvals],
    now,
    staleMs,
  });

  const summary: RecoverySummary = { resumed: 0, restarted: 0, resetApprovals: 0 };
  for (const action of actions) {
    try {
      if (action.type === 'resetApproval') {
        const updated = await prisma.approval.updateMany({
          where: { id: action.approvalId, status: 'EXECUTING' },
          data: { status: 'APPROVED' },
        });
        if (updated.count === 1) {
          summary.resetApprovals += 1;
          logger.warn(
            { approvalId: action.approvalId },
            'reset stale EXECUTING approval to APPROVED',
          );
        }
      } else if (action.type === 'resume') {
        await resumeRun(action.runId);
        summary.resumed += 1;
      } else {
        await resumeRun(action.runId);
        summary.restarted += 1;
      }
    } catch (error) {
      logger.warn(
        { err: error, action },
        'startup recovery action failed; will retry on next boot',
      );
    }
  }

  if (summary.resumed + summary.restarted + summary.resetApprovals > 0) {
    logger.info(summary, 'startup recovery completed');
  }
  return summary;
}
