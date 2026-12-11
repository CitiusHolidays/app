import { type RefObject, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, type HostInstance } from 'react-native';

export type ExpenseField = 'receipt' | 'amount' | 'category';

const MISSING_WORDS: Record<ExpenseField, string> = { amount: 'an amount', category: 'a category', receipt: 'a receipt photo' };

/** The sentence under each missing field: what to do about it. */
export const FIELD_ERRORS: Record<ExpenseField, string> = { amount: 'Add an amount.', category: 'Choose a category.', receipt: 'Add a receipt photo.' };

/** "a, b and c": the missing items as a list, with no comma before the last. */
function listed(items: string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** The fields still to fill, in the form's order. */
export function missingFields({ category, receipt, value }: { category: unknown; receipt: unknown; value: unknown }): ExpenseField[] {
  const missing: ExpenseField[] = [];
  if (!receipt) missing.push('receipt');
  if (!value) missing.push('amount');
  if (!category) missing.push('category');
  return missing;
}

type BringIntoView = (block: HostInstance | null, then: (wait: number) => void) => void;

/** One field's handles: the block to bring into view, its shake, and its sentence for a screen reader. */
export interface FieldMark {
  errorRef: RefObject<HostInstance | null>;
  ref: RefObject<HostInstance | null>;
  shake: (options?: { delay?: number; haptic?: boolean }) => void;
}

/**
 * The New expense form's answer to a save refused for missing fields. From the first refusal on,
 * each field still missing is marked (`marked`) until filled, and `summary` lists them for the
 * line by Save. On each refusal the first field at fault comes into view and shakes, and a screen
 * reader moves to its sentence (which says what to do) once the scroll has settled. The field's
 * block is always drawn, so it is measured at once; its sentence is drawn by the time the focus
 * moves, which waits for the measuring and the scroll.
 */
export function useMissingMarks(missing: readonly ExpenseField[], bringIntoView: BringIntoView, fields: Record<ExpenseField, FieldMark>) {
  const [refused, setRefused] = useState(false);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(focusTimer.current), []);

  const refuse = () => {
    setRefused(true);
    const field = fields[missing[0] ?? 'receipt'];
    bringIntoView(field.ref.current, (wait) => {
      field.shake({ delay: wait, haptic: false });
      clearTimeout(focusTimer.current);
      focusTimer.current = setTimeout(() => {
        const target = field.errorRef.current;
        if (target) AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
      }, wait);
    });
  };

  const marked = new Set(refused ? missing : []);
  return {
    /** The sentence under a field while it is marked, or null. */
    errorFor: (field: ExpenseField) => (marked.has(field) ? FIELD_ERRORS[field] : null),
    marked,
    /** Refuses a save: marks what is missing and points to the first of it. */
    refuse,
    summary: marked.size > 0 ? `Add ${listed(missing.map((field) => MISSING_WORDS[field]))}.` : null,
  };
}
