import { fieldStatus, islandState, orbState } from './field-status';

const TRIP = 'jc_1';
const stop = (status: 'pending' | 'synced' | 'needsAttention', jobCardId = TRIP, at = 100) => ({
  args: { jobCardId },
  kind: 'headcountStop' as const,
  landed: status === 'synced' ? { at } : undefined,
  status,
  updatedAt: at,
});
const expense = (status: 'pending' | 'done' | 'needsAttention', stage: 'queued' | 'created' | 'uploaded' | 'attached' | 'submitted', updatedAt = 50) => ({
  jobCardId: TRIP,
  stage,
  status,
  updatedAt,
});
const status = (over: Partial<Parameters<typeof fieldStatus>[0]>) =>
  fieldStatus({ expenses: [], jobCardId: TRIP, online: true, reachable: true, sync: [], ...over });

describe('fieldStatus', () => {
  it('tells offline from connecting', () => {
    expect(status({ online: false, reachable: false }).connection).toBe('offline');
    expect(status({ online: true, reachable: false }).connection).toBe('connecting');
    expect(status({}).connection).toBe('online');
  });

  it("counts this trip's waiting work and the newest landing", () => {
    const result = status({ sync: [stop('synced', TRIP, 300), stop('synced', 'other', 900), stop('pending')], expenses: [expense('done', 'submitted', 400)] });
    expect(result.waiting.pending).toBe(1);
    expect(result.syncedAt).toBe(400);
  });

  it('follows a receipt through its four steps while it can send', () => {
    expect(status({ expenses: [expense('pending', 'uploaded')] }).upload).toEqual({ step: 2, steps: 4 });
    expect(status({ expenses: [expense('pending', 'uploaded')], reachable: false }).upload).toBeNull();
  });
});

describe('islandState', () => {
  it('puts a refusal first, wherever the phone is', () => {
    const island = islandState(status({ online: false, reachable: false, sync: [stop('needsAttention')], expenses: [expense('pending', 'queued')] }));
    expect(island).toEqual({ kind: 'refused', label: '1 headcount needs a look', place: 'headcount' });
  });

  it('shows an upload, then sending, then the last sync, and nothing while offline', () => {
    expect(islandState(status({ expenses: [expense('pending', 'created')], sync: [stop('pending')] }))).toMatchObject({ kind: 'upload', step: 1 });
    expect(islandState(status({ sync: [stop('pending'), stop('pending')] }))).toEqual({ kind: 'sending', label: 'Sending 2 to the office' });
    expect(islandState(status({ sync: [stop('synced', TRIP, 700)] }))).toEqual({ at: 700, kind: 'synced' });
    expect(islandState(status({ online: false, reachable: false, sync: [stop('pending')] }))).toBeNull();
    expect(islandState(status({}))).toBeNull();
  });
});

describe('orbState', () => {
  it('says offline or connecting, with what is waiting', () => {
    expect(orbState(status({ online: false, reachable: false, sync: [stop('pending')] }))).toEqual({ kind: 'offline', label: 'Offline · 1 waiting' });
    expect(orbState(status({ reachable: false }))).toEqual({ kind: 'connecting', label: 'Connecting' });
    expect(orbState(status({}))).toBeNull();
  });
});
