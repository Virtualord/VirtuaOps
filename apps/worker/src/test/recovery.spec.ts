import { describe, expect, it } from 'vitest';
import { selectRecoveryActions } from '../workflows/recovery';

const now = new Date('2026-12-10T12:00:00Z');
const fresh = new Date('2026-12-10T11:59:00Z');
const stale = new Date('2026-12-10T11:00:00Z');

describe('selectRecoveryActions', () => {
  it('resumes waiting runs whose approval is already terminal', () => {
    const actions = selectRecoveryActions({
      now,
      runs: [
        {
          id: 'run-1',
          status: 'WAITING_FOR_APPROVAL',
          currentStep: 'waiting_for_approval',
          updatedAt: fresh,
        },
      ],
      approvals: [{ id: 'a1', runId: 'run-1', status: 'EXECUTED', decidedAt: fresh }],
    });
    expect(actions).toEqual([{ type: 'resume', runId: 'run-1' }]);
  });

  it('leaves runs with pending approvals alone', () => {
    const actions = selectRecoveryActions({
      now,
      runs: [
        {
          id: 'run-1',
          status: 'WAITING_FOR_APPROVAL',
          currentStep: 'waiting_for_approval',
          updatedAt: stale,
        },
      ],
      approvals: [{ id: 'a1', runId: 'run-1', status: 'PENDING', decidedAt: null }],
    });
    expect(actions).toEqual([]);
  });

  it('resumes stale mid-resume runs but not fresh ones', () => {
    const base = { id: 'run-1', status: 'RUNNING', currentStep: 'resuming_after_approval' };
    const approvals = [{ id: 'a1', runId: 'run-1', status: 'REJECTED', decidedAt: fresh }];
    expect(
      selectRecoveryActions({ now, runs: [{ ...base, updatedAt: stale }], approvals }),
    ).toEqual([{ type: 'resume', runId: 'run-1' }]);
    expect(
      selectRecoveryActions({ now, runs: [{ ...base, updatedAt: fresh }], approvals }),
    ).toEqual([]);
  });

  it('restarts stale running runs and resets stale EXECUTING approvals', () => {
    const actions = selectRecoveryActions({
      now,
      runs: [
        { id: 'run-2', status: 'RUNNING', currentStep: 'investigate_with_tools', updatedAt: stale },
      ],
      approvals: [{ id: 'a2', runId: 'run-2', status: 'EXECUTING', decidedAt: stale }],
    });
    expect(actions).toContainEqual({ type: 'restart', runId: 'run-2' });
    expect(actions).toContainEqual({ type: 'resetApproval', approvalId: 'a2' });
  });

  it('restarts stale QUEUED runs whose queue job was lost', () => {
    expect(
      selectRecoveryActions({
        now,
        runs: [{ id: 'run-q', status: 'QUEUED', currentStep: null, updatedAt: stale }],
        approvals: [],
      }),
    ).toEqual([{ type: 'restart', runId: 'run-q' }]);
    expect(
      selectRecoveryActions({
        now,
        runs: [{ id: 'run-q2', status: 'QUEUED', currentStep: null, updatedAt: fresh }],
        approvals: [],
      }),
    ).toEqual([]);
  });

  it('ignores fresh running runs and fresh EXECUTING approvals', () => {
    const actions = selectRecoveryActions({
      now,
      runs: [{ id: 'run-3', status: 'RUNNING', currentStep: 'starting', updatedAt: fresh }],
      approvals: [{ id: 'a3', runId: 'run-3', status: 'EXECUTING', decidedAt: fresh }],
    });
    expect(actions).toEqual([]);
  });
});
