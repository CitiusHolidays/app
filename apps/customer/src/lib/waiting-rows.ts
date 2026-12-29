/** A row saved on the phone until Citius has answered for it: a tick on the checklist, a consent choice. */
export interface WaitingRow {
  /** How many times in a row no answer came. */
  attempts: number;
  nextAttemptAt: number;
}

const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 30 * 60_000;

/** The wait before asking again: 30 s, doubling each time, at most 30 min. */
export const backoff = (attempts: number) => Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1));

/**
 * The same row, to be asked about again after a wait that grows each time. After a try made because the connection came
 * back (`hurry`) the waits start afresh: those before it were for another connection.
 */
export function later<Row extends WaitingRow>(row: Row, now: number, hurry = false): Row {
  const attempts = hurry ? 1 : row.attempts + 1;
  return { ...row, attempts, nextAttemptAt: now + backoff(attempts) };
}

export interface WaitingDeps<Row> {
  /** The rows as they are now; the same object for a row nobody changed. */
  current: (key: string) => Row | null;
  /** False once the phone was wiped: nothing may be written after that. */
  isCurrent: () => boolean;
  /** The connection is back: nothing waits out its delay. */
  hurry?: boolean;
  log: (event: string, error?: unknown) => void;
  now: () => number;
  remove: (key: string) => Promise<void>;
  save: (key: string, row: Row) => Promise<void>;
}

export const isDue = (row: WaitingRow, { hurry, now }: Pick<WaitingDeps<unknown>, 'hurry' | 'now'>) => hurry === true || row.nextAttemptAt <= now();
