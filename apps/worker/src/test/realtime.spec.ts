import { describe, expect, it } from 'vitest';
import { isRealtimeType } from '../realtime';

describe('realtime event type guard', () => {
  it('accepts known organization events', () => {
    expect(isRealtimeType('ticket.updated')).toBe(true);
    expect(isRealtimeType('ai.run.completed')).toBe(true);
    expect(isRealtimeType('approval.pending')).toBe(true);
  });

  it('rejects outbox-only and unknown events', () => {
    expect(isRealtimeType('ai.investigation.requested')).toBe(false);
    expect(isRealtimeType('document.ingestion.requested')).toBe(false);
    expect(isRealtimeType('something.else')).toBe(false);
  });
});
