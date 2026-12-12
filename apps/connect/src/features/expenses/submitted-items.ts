import type { ExpenseRow } from '@citius/backend';

/** The day an expense is filed under: its own date, else the day it was sent. */
export const expenseDay = (row: Pick<ExpenseRow, 'createdAt' | 'expenseDate'>) => row.expenseDate || row.createdAt.slice(0, 10);

/** What the submitted list draws: its title, then each day's caption over the expenses of that day. */
export type SubmittedItem = { kind: 'title' } | { day: string; kind: 'day' } | { kind: 'expense'; last: boolean; row: ExpenseRow };
export const submittedKey = (item: SubmittedItem) => (item.kind === 'title' ? 'title' : item.kind === 'day' ? `day:${item.day}` : item.row.id);

/** The expenses under their days, in the order they come (newest first): a caption each time the day changes. */
export function submittedItems(rows: readonly ExpenseRow[]): SubmittedItem[] {
  const items: SubmittedItem[] = [{ kind: 'title' }];
  rows.forEach((row, index) => {
    const day = expenseDay(row);
    if (index === 0 || expenseDay(rows[index - 1]!) !== day) items.push({ day, kind: 'day' });
    const next = rows[index + 1];
    items.push({ kind: 'expense', last: !next || expenseDay(next) !== day, row });
  });
  return items;
}

export const submittedItemType = (item: SubmittedItem) => item.kind;

