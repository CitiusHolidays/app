import { haptic } from '@citius/ui';
import { useCallback, useRef, useState } from 'react';

import { useToast } from './toast';
import type { Toast } from './toast-model';

export interface UndoOffer {
  /** What happened, as the toast says it: "Expense deleted". */
  text: string;
  /** A second, quieter line: what stays where. */
  detail?: string;
  tone?: Toast['tone'];
  /** Does the thing for real. Runs once, when the toast leaves without Undo pressed. */
  commit: () => void;
  /** Puts back anything the screen cleared when the step was offered (a typed name). */
  undo?: () => void;
}

const NONE: ReadonlySet<never> = new Set();

const add = <K,>(set: ReadonlySet<K>, key: K) => new Set(set).add(key);
const without = <K,>(set: ReadonlySet<K>, key: K): ReadonlySet<K> => {
  if (!set.has(key)) return set;
  const next = new Set(set);
  next.delete(key);
  return next;
};

/**
 * Undo instead of a confirm (F7, board pick 26), for a step that can wait five seconds to happen:
 * deleting an expense, giving up on an update, starting a new stop.
 *
 * `offer(key, …)` marks `key` pending at once, so the screen shows the step as done (a deleted row
 * leaves), and shows a toast with **Undo** for 5 s. Pressing Undo clears the mark (the row comes
 * back) with a `light` haptic, and nothing was ever done. Otherwise the step is committed as the
 * toast leaves: once its exit has played when its time is up or it is swiped away, and at once when
 * a newer toast replaces it. With a screen reader running, the toast waits until it is used or
 * dismissed.
 *
 * `settle(key)` commits a step still waiting for its toast at once, and the toast goes: for a screen
 * where the next thing done depends on that step (a mark lands on the stop just started). It does
 * nothing when `key` is not waiting.
 *
 * `restored` holds the keys brought back by Undo, so a row can tell a return (a quick fade in
 * place) from a first arrival.
 */
export function useUndoable<K>() {
  const toast = useToast();
  const [pending, setPending] = useState<ReadonlySet<K>>(NONE);
  const [restored, setRestored] = useState<ReadonlySet<K>>(NONE);
  /** Each step still waiting, with what sends its toast off (and so commits it) now. */
  const waiting = useRef(new Map<K, () => void>());

  const offer = useCallback(
    (key: K, { commit, detail, text, tone = 'removed', undo }: UndoOffer) => {
      setPending((current) => add(current, key));
      setRestored((current) => without(current, key));
      const leaveNow = toast(text, tone, {
        action: {
          label: 'Undo',
          onPress: () => {
            haptic('light');
            waiting.current.delete(key);
            setPending((current) => without(current, key));
            setRestored((current) => add(current, key));
            undo?.();
          },
        },
        detail,
        onExpire: () => {
          waiting.current.delete(key);
          commit();
          setPending((current) => without(current, key));
        },
      });
      waiting.current.set(key, leaveNow);
    },
    [toast]
  );

  const settle = useCallback((key: K) => waiting.current.get(key)?.(), []);

  return { offer, pending, restored, settle };
}
