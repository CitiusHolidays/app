import { type ChecklistItem, type ChecklistState, CUSTOMER_ERRORS } from '@citius/backend/customer';

import { serverCode } from '@/features/trips/errors';

import type { ChecklistRow } from './model';

/**
 * Ticks made on this phone, one saved row for each item. The row is the record until the trip saved
 * on the phone says the same: it is sent when there is a connection, the trip is read
 * again, and only then does the row go. It is in the app's encrypted store, so it survives a restart
 * and goes with everything else at sign-out.
 *
 * A row is sent again only when no answer came for it. The server keeps one state for each item,
 * so the same tick twice changes nothing.
 */
export interface Tick {
  /** What Citius said, once it has: the state it now holds, or that this row is not ours to tick. */
  answer?: { state: ChecklistState } | 'refused';
  /** How many times in a row no answer came: to the tick, then to reading the trip again. */
  attempts: number;
  done: boolean;
  itemId: string;
  nextAttemptAt: number;
  travellerId: string;
  tripId: string;
}

export const TICKS_PREFIX = 'checklist:tick:';
export const tickKey = (tick: Pick<Tick, 'itemId' | 'travellerId' | 'tripId'>) => `${TICKS_PREFIX}${tick.tripId}:${tick.travellerId}:${tick.itemId}`;

/** A new tick replaces whatever was waiting for the same row: only the latest is sent. */
export function newTick(tripId: string, row: Pick<ChecklistItem, 'id' | 'travellerId'>, done: boolean, now: number): Tick {
  return { attempts: 0, done, itemId: row.id, nextAttemptAt: now, travellerId: row.travellerId, tripId };
}

/** The server's rows with this phone's ticks laid over them. A refused tick changes nothing. */
export function withTicks(tripId: string, items: readonly ChecklistItem[], ticks: ReadonlyMap<string, Tick>): ChecklistRow[] {
  return items.map((item) => {
    const tick = ticks.get(tickKey({ itemId: item.id, travellerId: item.travellerId, tripId }));
    // Citius made it its own row, or not needed, since the tick: what Citius says stands.
    if (!tick || tick.answer === 'refused' || item.kind !== 'traveller' || item.state === 'not_needed') return { ...item, tried: false, waiting: false };
    return { ...item, state: tick.answer?.state ?? (tick.done ? 'done' : 'todo'), tried: !tick.answer && tick.attempts > 0, waiting: !tick.answer };
  });
}

const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 30 * 60_000;

/** The wait before asking again: 30 s, doubling each time, at most 30 min. */
export const backoff = (attempts: number) => Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1));

/** The example trips of the specimen page: their ticks never leave the phone. */
const isExample = (tick: Tick) => tick.tripId.startsWith('seed-');

export interface TickDeps {
  /** The rows as they are now; the same object for a row nobody changed. */
  current: (key: string) => Tick | null;
  /** False once the phone was wiped: nothing may be written after that. */
  isCurrent: () => boolean;
  /** The connection is back: nothing waits out its delay. */
  hurry?: boolean;
  log: (event: string, error?: unknown) => void;
  now: () => number;
  /** Reads the trip from the server and saves it on the phone. */
  refresh: (tripId: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
  save: (key: string, tick: Tick) => Promise<void>;
  send: (tick: Tick) => Promise<{ state: ChecklistState }>;
}

/** Asks Citius about one tick; what it answered, or null when no answer came. */
async function ask(tick: Tick, deps: TickDeps): Promise<Tick['answer'] | null> {
  try {
    const { state } = await deps.send(tick);
    return { state };
  } catch (error) {
    if (serverCode(error) === CUSTOMER_ERRORS.checklistNotYours) {
      deps.log('checklist.tick-refused');
      return 'refused';
    }
    deps.log('checklist.tick-not-sent', error);
    return null;
  }
}

/** The same tick, to be asked about again after a wait that grows each time. */
function later(tick: Tick, now: number): Tick {
  const attempts = tick.attempts + 1;
  return { ...tick, attempts, nextAttemptAt: now + backoff(attempts) };
}

/** Sends one tick. A tick changed while it was on its way stays as it is now, to be sent next. */
async function settle(key: string, tick: Tick, deps: TickDeps) {
  const answer = await ask(tick, deps);
  if (!deps.isCurrent() || deps.current(key) !== tick) return;
  const now = deps.now();
  await deps.save(key, answer ? { ...tick, answer, attempts: 0, nextAttemptAt: now } : later(tick, now));
}

/** Reads an answered trip again, then lets its ticks go. One ticked again meanwhile is a new row, still to be sent. */
async function finish(tripId: string, rows: readonly [string, Tick][], deps: TickDeps) {
  const read = await deps.refresh(tripId).then(
    () => true,
    (error: unknown) => {
      deps.log('checklist.refresh-failed', error);
      return false;
    }
  );
  if (!deps.isCurrent()) return;
  const unchanged = rows.filter(([key, tick]) => deps.current(key) === tick);
  await Promise.all(unchanged.map(([key, tick]) => (read ? deps.remove(key) : deps.save(key, later(tick, deps.now())))));
}

/**
 * One run over the waiting ticks: they are sent, each its own row, then every trip that was answered for is read
 * again and saved, and its answered ticks go. Until that read succeeds they stay, drawn as
 * Citius answered, so an offline screen never steps back to the older saved copy.
 */
export async function sendTicks(keys: readonly string[], deps: TickDeps) {
  const due = (tick: Tick) => deps.hurry === true || tick.nextAttemptAt <= deps.now();
  await Promise.all(
    keys.map(async (key) => {
      const tick = deps.current(key);
      if (tick && !tick.answer && !isExample(tick) && due(tick)) await settle(key, tick, deps);
    })
  );
  if (!deps.isCurrent()) return;
  const answered = new Map<string, [string, Tick][]>();
  for (const key of keys) {
    const tick = deps.current(key);
    if (tick?.answer) answered.set(tick.tripId, [...(answered.get(tick.tripId) ?? []), [key, tick]]);
  }
  // One read answers for every tick of its trip.
  const ready = [...answered].filter(([, rows]) => rows.some(([, tick]) => due(tick)));
  await Promise.all(ready.map(([tripId, rows]) => finish(tripId, rows, deps)));
}
