import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';

/**
 * How long marked rows stay after the last tap, scroll or lifted finger. Longer than the gap between
 * two names at a steady pace (about 2 s, 4 s when slow) with a hand's own spread, so rows do not leave
 * as the next name is tapped.
 */
export const FOLD_WAIT_MS = 5500;
/** The wait when nobody is left to mark: there is no next name to tap, and what comes next should show. */
export const DONE_WAIT_MS = 1800;
/** At a pace that never waits that long, rows marked this long ago leave as a tap ends: the next is furthest off then. */
export const HOLD_MS = 5000;
/** Not while any two taps of that time were closer together than this: then the next name is chosen before a tap ends, and would move. */
export const QUICK_MS = 900;
/** For this long after rows were last seen to move, a finger may still be aimed at where they were. */
export const AIM_MS = 400;
/** Until the screen says that they have stopped they count as moving, but never for longer than this. */
export const MOVING_MS = 1000;
/** The same after another list was opened. */
export const OPENED_MS = 240;
/** A press can come this long after its finger lifted, and is still that finger's. */
const LATE_MS = 400;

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

/** What a finger came down on: the row, whether it had only just moved there, and in which gesture (from the first finger down to the last one up). */
export interface Aim {
  gesture: number;
  id: string;
  refused: boolean;
}

/**
 * Rows about to leave, the rows still held after, and the row to keep in its place. Returns the rows
 * that move on the screen, and calls `settled` once they have been drawn where they stay.
 */
export type BeforeFold = (leaving: ReadonlySet<string>, held: HeldRows, keep: string | undefined, settled: () => void) => ReadonlySet<string>;

export interface MarkedFold {
  /**
   * What a press on the row `id` is for, given what its own finger came down on. A press with no
   * finger of its own in this gesture is a screen reader's, for the row it names. A refused one has
   * been told by now.
   */
  aim: (id: string, own: Aim | null) => Pick<Aim, 'id' | 'refused'>;
  /** Sets what runs just before the rows leave, while they are still drawn: the moment to measure them. */
  beforeFold: (run: BeforeFold | undefined) => void;
  /** Lets every row go at once, without a fold: another coach or list was opened. */
  clear: () => void;
  /** A scroll took the finger over: it was no tap, so nothing is told. */
  dragged: () => void;
  /** A finger came down on a row. `alone`: no other is on the screen. `own` is what that row's view was given last. */
  down: (id: string, alone: boolean, own: Aim | null) => Aim;
  /** Sets what tells of a refused finger: once, with its press, or as it lifts when no press came. */
  onRefused: (run: (() => void) | undefined) => void;
  /** Rows moved for another reason than a fold. */
  moved: (ids: ReadonlySet<string>) => void;
  /** The list scrolled: the wait starts again. Cheap enough for every scroll event. */
  scrolled: () => void;
  /** Which list is open; it decides which held rows leave. "To mark" until told otherwise. */
  setList: (list: FoldList) => void;
  /** The rows that moved last are drawn where they stay. */
  settled: () => void;
  state: () => HeldRows;
  subscribe: (listener: () => void) => () => void;
  /** A row was marked or unmarked, and was `wasHere` until now. `last`: nobody in the list is left to mark. */
  tap: (id: string, wasHere: boolean, by?: { finger: boolean; last: boolean }) => void;
  /** Whether any finger is on the screen, on a row or not. No row leaves until the last one lifts. */
  touch: (on: boolean) => void;
}

/**
 * Marked rows stay where they are, then leave together: `FOLD_WAIT_MS` after the last tap or scroll,
 * or at an easy steady pace as a tap ends. One timer for all of them: with one each, names would slide
 * under the thumb while the next is being tapped.
 */
export function createMarkedFold(clock: Clock = phoneClock): MarkedFold {
  let measure: BeforeFold | undefined;
  let tell: (() => void) | undefined;
  /** A finger was refused as it came down, and nobody was told yet. */
  let owed = false;
  let list: FoldList = 'left';
  let held = NONE;
  let due = 0;
  /** When the first of the held rows was tapped. */
  let since = 0;
  let stopTimer: (() => void) | null = null;
  /** The rows that moved last, until they are drawn where they stay. */
  let moving: ReadonlySet<string> = new Set();
  /** When each row last moved on the screen. */
  const movedAt = new Map<string, number>();
  /** When another list was opened: all of its rows are new there. */
  let openedAt = -Infinity;
  let lastTap = -Infinity;
  /** When a tap last came right after another. */
  let quickAt = -Infinity;
  /** The row tapped by a finger, at an easy pace, that has not lifted yet. */
  let tapped: string | null = null;
  let waitMs = FOLD_WAIT_MS;
  let touching = false;
  let gesture = 0;
  let liftedAt = -Infinity;
  /** What each held row says now, to tell a real change from one that was taken back. */
  const nowHere = new Map<string, boolean>();
  const listeners = new Set<() => void>();

  const set = (next: HeldRows) => {
    if (next === held) return;
    held = next;
    for (const listener of listeners) listener();
  };
  const wait = (ms: number) => {
    stopTimer = clock.after(ms, () => {
      stopTimer = null;
      fold();
    });
  };
  const waitAgain = () => {
    if (held.size > 0) due = clock.now() + waitMs;
  };
  const moved = (ids: ReadonlySet<string>) => {
    for (const id of ids) movedAt.set(id, clock.now());
    moving = ids;
  };
  const settled = () => {
    for (const id of moving) movedAt.set(id, clock.now());
    moving = new Set();
  };
  const tellOnce = () => {
    if (!owed) return;
    owed = false;
    tell?.();
  };
  /** Lets the held rows go, all but `keep`. */
  const leave = (keep?: string) => {
    const was = keep === undefined ? undefined : held.get(keep);
    const kept: HeldRows = keep === undefined || was === undefined ? NONE : new Map([[keep, was]]);
    const leaving = new Set([...held].filter(([id, before]) => !kept.has(id) && goes(list, before, nowHere.get(id) ?? before)).map(([id]) => id));
    // The rows that go count too, for as long as their old drawing can be touched.
    if (leaving.size > 0 && measure) moved(new Set([...measure(leaving, kept, keep, settled), ...leaving]));
    for (const id of nowHere.keys()) if (!kept.has(id)) nowHere.delete(id);
    since = clock.now();
    set(kept);
  };
  const fold = () => {
    if (touching) waitAgain();
    // Taps and scrolls only move `due`; the one timer catches up with it here.
    const early = due - clock.now();
    if (early > 0) {
      // Further off than a whole wait: the phone's clock was set back. Wait once more, from now.
      if (early > waitMs) waitAgain();
      wait(Math.min(early, waitMs));
      return;
    }
    leave();
  };
  /** A clock set back since then gives a negative time: long ago, for all we know. */
  const justMoved = (id: string) => {
    const within = (at: number, ms: number) => clock.now() >= at && clock.now() - at < ms;
    return within(openedAt, OPENED_MS) || within(movedAt.get(id) ?? -Infinity, moving.has(id) ? MOVING_MS : AIM_MS);
  };

  return {
    aim: (id, own) => {
      const late = !touching && own?.gesture === gesture - 1 && clock.now() - liftedAt < LATE_MS;
      if (own && (late || (touching && own.gesture === gesture))) {
        if (own.refused) tellOnce();
        owed = false;
        return own;
      }
      // No finger pressed this. One still thought to be down was on a row that was taken away.
      touching = false;
      return { id, refused: false };
    },
    beforeFold: (run) => {
      measure = run;
    },
    clear: () => {
      stopTimer?.();
      stopTimer = null;
      nowHere.clear();
      tapped = null;
      movedAt.clear();
      moving = new Set();
      owed = false;
      openedAt = clock.now();
      set(NONE);
    },
    down: (id, alone, own) => {
      // The first finger, while one is thought to be down: that one's row was taken away under it.
      if (alone && touching) gesture += 1;
      touching = true;
      // React Native gives a press to the first finger on a view, after the last on the screen lifts.
      const first = own?.gesture === gesture ? own : { gesture, id, refused: justMoved(id) };
      const aim = first.id === id ? first : { ...first, refused: true };
      // While rows still move, the phone may drop the press of any row: a mark that comes clears this.
      if (aim !== own) owed = (owed && !alone) || aim.refused || [...moving].some(justMoved);
      return aim;
    },
    dragged: () => {
      owed = false;
    },
    moved,
    onRefused: (run) => {
      tell = run;
    },
    scrolled: waitAgain,
    setList: (next) => {
      list = next;
    },
    settled,
    state: () => held,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    tap: (id, wasHere, by) => {
      if (held.size === 0) since = clock.now();
      if (clock.now() - lastTap < QUICK_MS) quickAt = clock.now();
      lastTap = clock.now();
      tapped = by?.finger && touching && !by.last && clock.now() - quickAt >= HOLD_MS ? id : null;
      nowHere.set(id, !wasHere);
      if (!held.has(id)) set(new Map(held).set(id, wasHere));
      waitMs = by?.last ? DONE_WAIT_MS : FOLD_WAIT_MS;
      waitAgain();
      // Started anew: a running one can only be put off, and the wait may be shorter now.
      stopTimer?.();
      wait(waitMs);
    },
    touch: (on) => {
      const lifted = touching && !on;
      touching = on;
      if (!lifted) return;
      gesture += 1;
      liftedAt = clock.now();
      tellOnce();
      waitAgain();
      if (tapped !== null && clock.now() - since >= HOLD_MS) leave(tapped);
      tapped = null;
    },
  };
}

/**
 * The fold for one screen. Its functions keep their identity, so rows need not draw again. `list` is
 * the list on screen; call `clear` when it changes.
 */
export function useMarkedFold({ beforeFold, clock = phoneClock, list = 'left', onRefused }: { beforeFold?: BeforeFold; clock?: Clock; list?: FoldList; onRefused?: () => void } = {}) {
  const [fold] = useState(() => createMarkedFold(clock));
  useLayoutEffect(() => fold.beforeFold(beforeFold), [beforeFold, fold]);
  useLayoutEffect(() => fold.setList(list), [fold, list]);
  useLayoutEffect(() => fold.onRefused(onRefused), [fold, onRefused]);
  useEffect(() => fold.clear, [fold]);
  const held = useSyncExternalStore(fold.subscribe, fold.state, fold.state);
  const { aim, clear, down, dragged, moved, scrolled, settled, tap, touch } = fold;
  return { aim, clear, down, dragged, held, moved, scrolled, settled, tap, touch };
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
 * `keep` is the row just tapped: it keeps its place before any other, and so do the names under it.
 *
 * Rows arrive when a mark is taken back after its row had gone, and move in a search. Then pass
 * `after`, the list as it will be; without it, the rows are those that do not leave.
 */
export function offsetAfterFold({
  after,
  contentHeight,
  keep,
  leaving,
  offset,
  rows,
  viewport,
}: {
  /** Top to bottom, with the height of each row, also of one not laid out yet. */
  after?: readonly Pick<RowFrame, 'height' | 'id'>[];
  contentHeight: number;
  keep?: string;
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
  const stays = rows.filter((row) => !leaving.has(row.id) && ids.has(row.id) && row.y + row.height > offset);
  const anchor = stays.find((row) => row.id === keep && row.y < offset + viewport) ?? stays[0];
  const inView = anchor !== undefined && anchor.y < offset + viewport;
  const wanted = (anchor && !inView ? anchor.y : offset) + over(then, anchor?.id) - over(rows, anchor?.id);
  const furthest = Math.max(0, contentHeight + height(then) - height(rows) - viewport);
  return Math.min(Math.max(0, wanted), furthest);
}

/** The rows that are not where they were on the screen, by their top or their foot, or were not drawn. */
export function movedRows(before: { offset: number; rows: readonly RowFrame[] }, after: { offset: number; rows: readonly RowFrame[] }): ReadonlySet<string> {
  const was = new Map(before.rows.map((row) => [row.id, row]));
  const stayed = ({ height, id, y }: RowFrame) => {
    const row = was.get(id);
    if (!row) return false;
    const by = y - after.offset - (row.y - before.offset);
    return Math.abs(by) < 1 && Math.abs(by + height - row.height) < 1;
  };
  return new Set(after.rows.filter((row) => !stayed(row)).map((row) => row.id));
}
