import type { ChecklistItem, ChecklistState } from '@citius/backend/customer';
import { createMemoryStore, LiveStore } from '@citius/data';
import { ConvexError } from 'convex/values';

import { newTick, sendTicks, type Tick, type TickDeps, tickKey, TICKS_PREFIX, withTicks } from './ticks';

const item = (over: Partial<ChecklistItem> = {}): ChecklistItem => ({ dueDate: null, id: 'pack', kind: 'traveller', note: null, state: 'todo', title: 'Pack', travellerId: 'me', updatedAt: null, ...over });
const KEY = tickKey({ itemId: 'pack', travellerId: 'me', tripId: 't1' });

/** A phone with its store on disk; `restart` opens the same disk again. */
async function phone(disk = createMemoryStore()) {
  const live = new LiveStore(disk);
  live.ensureCollectionLoaded(TICKS_PREFIX);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const keys = () => [...(live.collectionSnapshot(TICKS_PREFIX)?.keys() ?? [])];
  const deps = (over: Partial<TickDeps>): TickDeps => ({
    current: (key) => (live.snapshot(key)?.value ?? null) as Tick | null,
    isCurrent: live.fence(),
    log: jest.fn(),
    now: () => 1_000,
    refresh: jest.fn(async () => undefined),
    remove: (key) => live.remove(key),
    save: (key, tick) => live.set(key, tick),
    send: jest.fn(async ({ done }) => ({ state: (done ? 'done' : 'todo') as ChecklistState })),
    ...over,
  });
  return { deps, disk, keys, live, restart: () => phone(disk), tick: (done = true) => live.set(KEY, newTick('t1', item(), done, 1_000)) };
}

describe('ticks made on the phone', () => {
  it('survive a restart, reach Citius once, and go only after the trip was read again', async () => {
    const before = await phone();
    await before.tick();
    const after = await before.restart();
    expect(after.keys()).toEqual([KEY]);
    const order: string[] = [];
    const deps = after.deps({
      refresh: jest.fn(async () => {
        // Still drawn as ticked until the saved trip says so itself.
        expect(after.keys()).toEqual([KEY]);
        order.push('read');
      }),
      send: jest.fn(async () => {
        order.push('sent');
        return { state: 'done' as const };
      }),
    });
    await sendTicks(after.keys(), deps);
    await sendTicks(after.keys(), deps);
    expect(order).toEqual(['sent', 'read']);
    expect((await after.restart()).keys()).toEqual([]);
  });

  it('are not sent a second time when only reading the trip again failed', async () => {
    const { deps, keys, tick } = await phone();
    await tick();
    const send = jest.fn(async () => ({ state: 'done' as const }));
    await sendTicks(keys(), deps({ refresh: jest.fn().mockRejectedValue(new Error('offline')), send }));
    expect(keys()).toEqual([KEY]);
    await sendTicks(keys(), deps({ now: () => 31_000, send }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(keys()).toEqual([]);
  });

  it('are dropped, and the trip read again, when the row is not theirs to tick', async () => {
    const { deps, keys, live, tick } = await phone();
    await tick();
    const refresh = jest.fn(async () => {
      // Already back to what Citius has.
      expect(withTicks('t1', [item()], live.collectionSnapshot(TICKS_PREFIX) as Map<string, Tick>)).toEqual([{ ...item(), tried: false, waiting: false }]);
    });
    await sendTicks(keys(), deps({ refresh, send: jest.fn().mockRejectedValue(new ConvexError('CHECKLIST_ITEM_NOT_YOURS')) }));
    expect(refresh).toHaveBeenCalledWith('t1');
    expect(keys()).toEqual([]);
  });

  it('wait and are asked again when no answer came', async () => {
    const { deps, keys, tick } = await phone();
    await tick();
    const send = jest.fn().mockRejectedValueOnce(new Error('server')).mockResolvedValue({ state: 'done' });
    await sendTicks(keys(), deps({ send }));
    await sendTicks(keys(), deps({ now: () => 30_000, send }));
    expect(send).toHaveBeenCalledTimes(1);
    await sendTicks(keys(), deps({ now: () => 31_000, send }));
    expect(send).toHaveBeenCalledTimes(2);
    expect(keys()).toEqual([]);
  });

  it('leave a growing time between reads of the trip when those keep failing', async () => {
    const { deps, keys, tick } = await phone();
    await tick();
    const refresh = jest.fn().mockRejectedValue(new Error('server'));
    const send = jest.fn(async () => ({ state: 'done' as const }));
    // Looked at every 30 s for an hour, as the app does.
    for (let at = 1_000; at <= 3_601_000; at += 30_000) await sendTicks(keys(), deps({ now: () => at, refresh, send }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(7);
  });

  it('do not wait out their delay once the connection is back', async () => {
    const { deps, keys, tick } = await phone();
    await tick();
    await sendTicks(keys(), deps({ send: jest.fn().mockRejectedValue(new Error('server')) }));
    const send = jest.fn(async () => ({ state: 'done' as const }));
    await sendTicks(keys(), deps({ hurry: true, send }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(keys()).toEqual([]);
  });

  it('do not wait ever longer because the connection keeps coming back', async () => {
    const { deps, keys, tick } = await phone();
    await tick();
    const lost = jest.fn().mockRejectedValue(new Error('server'));
    for (let back = 0; back < 10; back += 1) await sendTicks(keys(), deps({ hurry: true, send: lost }));
    expect(lost).toHaveBeenCalledTimes(10);
    const send = jest.fn(async () => ({ state: 'done' as const }));
    await sendTicks(keys(), deps({ now: () => 30_000, send }));
    expect(send).not.toHaveBeenCalled();
    await sendTicks(keys(), deps({ now: () => 31_000, send }));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('changed while on their way, are sent again as they are now', async () => {
    const { deps, keys, tick } = await phone();
    await tick();
    const sent: boolean[] = [];
    const send = jest.fn(async ({ done }: Tick) => {
      sent.push(done);
      if (sent.length === 1) await tick(false);
      return { state: (done ? 'done' : 'todo') as ChecklistState };
    });
    await sendTicks(keys(), deps({ send }));
    expect(keys()).toEqual([KEY]);
    await sendTicks(keys(), deps({ send }));
    expect(sent).toEqual([true, false]);
    expect(keys()).toEqual([]);
  });

  it('write nothing back to a phone that was signed out meanwhile', async () => {
    const { deps, disk, keys, live, tick } = await phone();
    await tick();
    await sendTicks(keys(), deps({
      send: async () => {
        await live.wipe();
        return { state: 'done' };
      },
    }));
    expect(await disk.keys('')).toEqual([]);
  });

  it('of an example trip never leave the phone', async () => {
    const { deps, keys, live } = await phone();
    const tick = newTick('seed-ready', item(), true, 0);
    await live.set(tickKey(tick), tick);
    const send = jest.fn();
    await sendTicks(keys(), deps({ send }));
    expect(send).not.toHaveBeenCalled();
  });
});

describe('ticks laid over the list', () => {
  const over = (row: ChecklistItem, tick: Partial<Tick> = {}) => withTicks('t1', [row], new Map([[KEY, { ...newTick('t1', row, true, 0), ...tick }]]))[0]!;

  it('show at once, and as Citius answered', () => {
    expect(over(item())).toMatchObject({ state: 'done', waiting: true });
    expect(over(item(), { answer: { state: 'not_needed' } })).toMatchObject({ state: 'not_needed', waiting: false });
  });

  it('never change a Citius row, one that is not needed, or the same item of another traveller', () => {
    expect(over(item({ kind: 'citius' }))).toMatchObject({ state: 'todo', waiting: false });
    expect(over(item({ state: 'not_needed' }))).toMatchObject({ state: 'not_needed', waiting: false });
    expect(over(item({ travellerId: 'mira' }))).toMatchObject({ state: 'todo', waiting: false });
  });
});
