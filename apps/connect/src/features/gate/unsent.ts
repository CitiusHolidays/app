import type { StatusPillProps } from '@citius/ui';

import type { OutboxItem } from '@/features/expenses/outbox';
import type { SyncItem } from '@/features/field-sync/queue';

/** What this phone holds that the office does not have yet, by kind, and how much of it was refused. */
export interface Unsent {
  announcements: number;
  /** Of the expenses, those the tour manager must choose a receipt for: the office has another one. */
  asks: number;
  expenses: number;
  headcounts: number;
  /** Of the expenses, those no further try can send: the office approved or deleted them meanwhile. */
  over: number;
  /** Of those, refused by the office and waiting for the tour manager to look. */
  refused: { expenses: number; field: number };
}

export function unsentWork(field: readonly Pick<SyncItem, 'kind' | 'status'>[], expenses: readonly (Pick<OutboxItem, 'status'> & Partial<Pick<OutboxItem, 'final' | 'otherReceipt'>>)[]): Unsent {
  const fieldUnsent = field.filter((item) => item.status !== 'synced');
  const expensesUnsent = expenses.filter((item) => item.status !== 'done');
  const stopped = expensesUnsent.filter((item) => item.status === 'needsAttention');
  const asks = stopped.filter((item) => item.otherReceipt !== undefined).length;
  const over = stopped.filter((item) => item.final).length;
  return {
    asks,
    announcements: fieldUnsent.filter((item) => item.kind === 'announcement').length,
    expenses: expensesUnsent.length,
    headcounts: fieldUnsent.filter((item) => item.kind === 'headcountStop').length,
    over,
    refused: {
      expenses: stopped.length - asks - over,
      field: fieldUnsent.filter((item) => item.status === 'needsAttention').length,
    },
  };
}

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

/** "2 expenses, 1 headcount and 1 announcement": only the kinds there are. */
function listUnsent(unsent: Unsent) {
  const parts = [
    unsent.expenses ? count(unsent.expenses, 'expense', 'expenses') : null,
    unsent.headcounts ? count(unsent.headcounts, 'headcount', 'headcounts') : null,
    unsent.announcements ? count(unsent.announcements, 'announcement', 'announcements') : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '');
}

const total = (unsent: Unsent) => unsent.expenses + unsent.headcounts + unsent.announcements;

/** The sign-out confirmation: names everything that would be lost, not only expenses. */
export function signOutWarning(unsent: Unsent) {
  if (total(unsent) === 0) {
    return 'Signing out deletes the saved trip packs, headcounts and announcements from this phone.';
  }
  const receipts = unsent.expenses ? ', with the receipt photos,' : '';
  return `Not sent to the office yet: ${listUnsent(unsent)}. Signing out deletes ${total(unsent) === 1 ? 'it' : 'them'}${receipts} from this phone.`;
}

/** One status for everything this phone sends to the office: expenses, headcounts and announcements. */
export function syncStatus(unsent: Unsent): StatusPillProps & { text: string } {
  const { expenses, field } = unsent.refused;
  const asked = unsent.asks ? `${count(unsent.asks, 'expense', 'expenses')} on the Expenses tab already ${unsent.asks === 1 ? 'has' : 'have'} another receipt.` : null;
  const over = unsent.over ? `${count(unsent.over, 'expense', 'expenses')} on the Expenses tab can no longer be sent.` : null;
  if (expenses + field + unsent.asks + unsent.over > 0) {
    const where = [
      expenses ? `${count(expenses, 'expense', 'expenses')} on the Expenses tab` : null,
      field ? `${count(field, 'headcount or announcement', 'headcounts or announcements')}` : null,
    ].filter(Boolean);
    const refused = where.length > 0 ? `The office refused ${where.join(' and ')}.` : null;
    return { kind: 'attention', label: 'Needs attention', text: [refused, over, asked].filter(Boolean).join(' ') };
  }
  if (total(unsent) > 0) {
    return { kind: 'neutral', label: 'Waiting', text: `Waiting to send: ${listUnsent(unsent)}.` };
  }
  return { kind: 'good', label: 'All sent', text: 'Every expense, headcount and announcement on this phone has reached the office.' };
}
