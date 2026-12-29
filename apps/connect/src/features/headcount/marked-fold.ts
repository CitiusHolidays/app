import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';

/** How long marked rows stay after the last tap or scroll. */
export const FOLD_WAIT_MS = 1800;
/** How long the rows take to leave. Taps on the list are ignored meanwhile. */
export const FOLD_MS = 240;

/** The time, and a way to be called later. Passed in, so tests turn the clock by hand. */
export interface Clock {
  /** Calls `run` in `ms`; the returned function calls it off. */
  after: (ms: number, run: () => void) => () => void;
  now: () => number;
}

export const phoneClock: Clock = {
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  now: () => Date.now(),
};

/** Rows tapped since the last fold: the traveller's id, and whether they were here before that. */
export type HeldRows = ReadonlyMap<string, boolean>;

const NONE: HeldRows = new Map();

export interface FoldState {
  /** The rows are leaving now. */
  folding: boolean;
  held: HeldRows;
}

const AT_REST: FoldState = { folding: false, held: NONE };

/**
 * Which list is open: people still to mark, those already here, or a name search, which holds both
 * and puts people still to mark first.
 */
export type FoldList = 'left' | 'marked' | 'search';

/** Whether a row of a search is placed as here: a held row keeps the place it had before it was tapped. */
export const placedHere = (id: string, present: ReadonlySet<string>, held: HeldRows) => held.get(id) ?? present.has(id);

/**
 * The rows of a list, in the order given: everyone who belongs in it now, plus held rows until they
 * fold. Someone whose mark is taken back is in the "to mark" list at once, never missing from it.
 */
export function foldRows<T extends { id: string }>(people: readonly T[], present: ReadonlySet<string>, held: HeldRows, list: Exclude<FoldList, 'search'>): T[] {
  return people.filter((person) => present.has(person.id) === (list === 'marked') || held.has(person.id));
}

/** Whether a held row goes from its place at the fold: out of the list, or to its new place in a search. */
function goes(list: FoldList, was: boolean, here: boolean) {
  return list === 'search' ? was !== here : here === (list === 'left');
}

export interface MarkedFold {
  /** Sets what runs just before the rows leave, while they are still drawn: the moment to measure them. */
  beforeFold: (run: ((leaving: ReadonlySet<string>) => void) | undefined) => void;
  /** Lets every row go at once, without a fold: another coach or list was opened. */
  clear: () => void;
  /** The list scrolled: the wait starts again. Cheap enough for every scroll event. */
  scrolled: () => void;
  /** Which list is open; it decides which held rows leave. "To mark" until told otherwise. */
  setList: (list: FoldList) => void;
  state: () => FoldState;
  subscribe: (listener: () => void) => () => void;
  /**
   * A row was tapped, and was `wasHere` until now. False while rows are leaving: the tap was meant
   * for a row that has moved, so the caller must not mark anyone.
   */
  tap: (id: string, wasHere: boolean) => boolean;
}

/**
 * Marked rows stay where they are until `FOLD_WAIT_MS` after the last tap or scroll, then leave
 * together. One timer for all of them: with one each, names would slide under the thumb while the
 * next is being tapped.
 */
export function createMarkedFold(clock: Clock = phoneClock): MarkedFold {
  let measure: ((leaving: ReadonlySet<string>) => void) | undefined;
  let list: FoldList = 'left';
  let state = AT_REST;
  let due = 0;
  let stopTimer: (() => void) | null = null;
  /** What each held row says now, to tell a real change from one that was taken back. */
  const nowHere = new Map<string, boolean>();
  const listeners = new Set<() => void>();

  const set = (next: FoldState) => {
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener();
  };
  const wait = (ms: number, run: () => void) => {
    stopTimer = clock.after(ms, () => {
      stopTimer = null;
      run();
    });
  };
  const rest = () => {
    stopTimer?.();
    stopTimer = null;
    nowHere.clear();
    set(AT_REST);
  };
  const fold = () => {
    // Taps and scrolls only move `due`; the one timer catches up with it here.
    const early = due - clock.now();
    if (early > 0) {
      // Further off than a whole wait: the phone's clock was set back. Wait once more, from now.
      if (early > FOLD_WAIT_MS) due = clock.now() + FOLD_WAIT_MS;
      wait(Math.min(early, FOLD_WAIT_MS), fold);
      return;
    }
    const leaving = new Set([...state.held].filter(([id, was]) => goes(list, was, nowHere.get(id) ?? was)).map(([id]) => id));
    if (leaving.size === 0) {
      rest();
      return;
    }
    measure?.(leaving);
    nowHere.clear();
    set({ folding: true, held: NONE });
    wait(FOLD_MS, rest);
  };

  return {
    beforeFold: (run) => {
      measure = run;
    },
    clear: rest,
    scrolled: () => {
      if (state.held.size > 0) due = clock.now() + FOLD_WAIT_MS;
    },
    setList: (next) => {
      list = next;
    },
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    tap: (id, wasHere) => {
      if (state.folding) return false;
      due = clock.now() + FOLD_WAIT_MS;
      nowHere.set(id, !wasHere);
      if (!state.held.has(id)) set({ folding: false, held: new Map(state.held).set(id, wasHere) });
      if (!stopTimer) wait(FOLD_WAIT_MS, fold);
      return true;
    },
  };
}

/**
 * The fold for one screen. Its functions keep their identity, so rows need not draw again. `list` is
 * the list on screen; call `clear` when it changes.
 */
export function useMarkedFold({
  beforeFold,
  clock = phoneClock,
  list = 'left',
}: { beforeFold?: (leaving: ReadonlySet<string>) => void; clock?: Clock; list?: FoldList } = {}) {
  const [fold] = useState(() => createMarkedFold(clock));
  useLayoutEffect(() => fold.beforeFold(beforeFold), [beforeFold, fold]);
  useLayoutEffect(() => fold.setList(list), [fold, list]);
  useEffect(() => fold.clear, [fold]);
  const { folding, held } = useSyncExternalStore(fold.subscribe, fold.state, fold.state);
  return { clear: fold.clear, folding, held, scrolled: fold.scrolled, tap: fold.tap };
}

/** A row as laid out: its top and height in the scrolled content. */
export interface RowFrame {
  height: number;
  id: string;
  y: number;
}

/**
 * Where to scroll as rows leave, arrive or change places, so the first row in view that stays keeps
 * its place on the screen. When every row in view leaves, the next one that stays takes the top.
 * Kept inside what can be scrolled: near the top or the end of a list the rows close up instead.
 *
 * Rows arrive when a mark is taken back after its row had gone, and move in a search. Then pass
 * `after`, the list as it will be; without it, the rows are those that do not leave.
 */
export function offsetAfterFold({
  after,
  contentHeight,
  leaving,
  offset,
  rows,
  viewport,
}: {
  /** Top to bottom, with the height of each row, also of one not laid out yet. */
  after?: readonly Pick<RowFrame, 'height' | 'id'>[];
  contentHeight: number;
  /** Rows that go from their place; empty when rows only arrive. */
  leaving: ReadonlySet<string>;
  offset: number;
  /** Top to bottom, as laid out now. */
  rows: readonly RowFrame[];
  viewport: number;
}): number {
  const then = after ?? rows.filter((row) => !leaving.has(row.id));
  const ids = new Set(then.map((row) => row.id));
  const height = (list: readonly Pick<RowFrame, 'height'>[]) => list.reduce((sum, row) => sum + row.height, 0);
  /** The height of the rows over this one, or of the whole list when there is no such row. */
  const over = (list: readonly Pick<RowFrame, 'height' | 'id'>[], id?: string) => {
    const index = list.findIndex((row) => row.id === id);
    return height(index < 0 ? list : list.slice(0, index));
  };
  const anchor = rows.find((row) => !leaving.has(row.id) && ids.has(row.id) && row.y + row.height > offset);
  const inView = anchor !== undefined && anchor.y < offset + viewport;
  const wanted = (anchor && !inView ? anchor.y : offset) + over(then, anchor?.id) - over(rows, anchor?.id);
  const furthest = Math.max(0, contentHeight + height(then) - height(rows) - viewport);
  return Math.min(Math.max(0, wanted), furthest);
}
