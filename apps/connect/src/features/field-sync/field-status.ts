import type { OutboxItem } from '@/features/expenses/outbox';

import type { SyncItem } from './queue';
import { type Waiting, waitingLabel, waitingWork, type WaitingPlace } from './waiting';

/**
 * One trip's link to the office, for the status surfaces (board picks 05 and 06): whether the phone
 * can reach the office, what is waiting, what is on its way, and when the office last had it all.
 */
export interface FieldStatus {
  /** offline: no connection. connecting: a connection, but the office has not confirmed us yet. */
  connection: 'online' | 'offline' | 'connecting';
  /** When the newest change reached the office, or null when none has today. */
  syncedAt: number | null;
  /** A receipt on its way: how far through create → upload → attach → submit (0 to 4 of 4). */
  upload: { step: number; steps: 4 } | null;
  waiting: Waiting;
}

type SyncLike = Pick<SyncItem, 'kind' | 'status' | 'updatedAt'> & { args: { jobCardId: string }; landed?: { at: number } };
type ExpenseLike = Pick<OutboxItem, 'jobCardId' | 'stage' | 'status' | 'updatedAt'>;

const UPLOAD_STEP: Record<OutboxItem['stage'], number> = { attached: 3, created: 1, queued: 0, submitted: 4, uploaded: 2 };

export function fieldStatus(input: {
  expenses: readonly ExpenseLike[];
  jobCardId: string | null;
  online: boolean;
  reachable: boolean;
  sync: readonly SyncLike[];
}): FieldStatus {
  const { expenses, jobCardId, online, reachable, sync } = input;
  const waiting = waitingWork(sync, expenses, jobCardId);
  const mine = expenses.filter((item) => item.jobCardId === jobCardId);
  const sending = mine.find((item) => item.status === 'pending');
  const landed = [
    ...sync.filter((item) => item.args.jobCardId === jobCardId && item.status === 'synced').map((item) => item.landed?.at ?? item.updatedAt),
    ...mine.filter((item) => item.status === 'done').map((item) => item.updatedAt),
  ];
  return {
    connection: reachable ? 'online' : online ? 'connecting' : 'offline',
    syncedAt: landed.length > 0 ? Math.max(...landed) : null,
    upload: reachable && sending ? { step: UPLOAD_STEP[sending.stage], steps: 4 } : null,
    waiting,
  };
}

/** What the morphing island (pick 05) shows, from the most to the least urgent; null hides it. */
export type IslandState =
  | { kind: 'refused'; label: string; place: WaitingPlace | null }
  | { kind: 'upload'; label: string; step: number; steps: number }
  | { kind: 'sending'; label: string }
  | { kind: 'synced'; at: number };

export function islandState(status: FieldStatus): IslandState | null {
  const { connection, syncedAt, upload, waiting } = status;
  if (waiting.stuck > 0) return { kind: 'refused', label: waitingLabel(waiting) ?? 'Needs a look', place: waiting.place };
  // Offline or still connecting, nothing moves: the orb says so, not the island.
  if (connection !== 'online') return null;
  if (upload) return { kind: 'upload', label: 'Sending receipt', step: upload.step, steps: upload.steps };
  if (waiting.pending > 0) return { kind: 'sending', label: `Sending ${waiting.pending} to the office` };
  return syncedAt === null ? null : { at: syncedAt, kind: 'synced' };
}

/** What the orb pill (pick 06) says, or null while the office can be reached. */
export function orbState(status: FieldStatus): { kind: 'offline' | 'connecting'; label: string } | null {
  if (status.connection === 'online') return null;
  const pending = status.waiting.pending;
  const waiting = pending > 0 ? ` · ${pending} waiting` : '';
  return status.connection === 'offline'
    ? { kind: 'offline', label: `Offline${waiting}` }
    : { kind: 'connecting', label: `Connecting${waiting}` };
}
