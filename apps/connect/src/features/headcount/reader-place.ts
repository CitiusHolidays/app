import type { FlashListRef } from '@shopify/flash-list';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, type HostInstance } from 'react-native';

import type { ListRow } from './list-rows';

/** A row that is not drawn by then is given up for the bar, so that it cannot take the reader's place later. */
const GIVE_UP_MS = 1000;

/** Where to put the screen reader: a row by its key, or the bar at the foot. */
export interface ReaderPlace {
  arrived: () => void;
  at: string | null;
}

/** The bar's place, for someone who is not in the open list. */
export const AT_BAR = 'bar';

/** The row nearest to the first that has gone: the next that is still there, or the one before. */
function besideGone(before: readonly ListRow[], after: readonly ListRow[]): string | null | undefined {
  const there = new Set(after.map((row) => row.key));
  const gone = before.findIndex((row) => !there.has(row.key));
  if (gone < 0) return undefined;
  const near = before.slice(gone).find((row) => there.has(row.key)) ?? before.slice(0, gone).at(-1);
  return near?.key ?? null;
}

/**
 * Puts the screen reader on a row when what it was on goes away: pressed, Undo and the links in the
 * list are gone, and TalkBack would start again at the top of the screen. The same when rows go by
 * themselves, with a new `roster` or a new `day` (once it is `loaded`): where the reader is cannot
 * be asked, so it goes beside the row that went. Does nothing without one.
 */
export function useReaderPlace({ day, list, loaded, reading, roster, rows }: { day: string; list: RefObject<FlashListRef<ListRow> | null>; loaded: boolean; reading: boolean; roster: unknown; rows: readonly ListRow[] }) {
  const [wanted, setWanted] = useState<{ row: string | null } | null>(null);
  const index = wanted === null ? -1 : wanted.row === null ? 0 : rows.findIndex((row) => row.key === wanted.row);
  const latest = useRef(index);
  useEffect(() => {
    latest.current = index;
  });
  /** The list as drawn last, on a day that was read. */
  const seen = useRef<{ day: string; roster: unknown; rows: readonly ListRow[] } | null>(null);
  useEffect(() => {
    if (!loaded) return;
    const before = seen.current;
    seen.current = { day, roster, rows };
    if (!reading || !before) return;
    const beside = before.day !== day ? null : before.roster !== roster ? besideGone(before.rows, rows) : undefined;
    if (beside !== undefined) setWanted({ row: beside });
  }, [day, loaded, reading, roster, rows]);
  useEffect(() => {
    if (!wanted) return;
    const view = list.current;
    // Who opens a list from its start has scrolled it there.
    const place = wanted.row !== null && latest.current >= 0 ? view?.getLayout(latest.current) : undefined;
    if (view && place) {
      const top = view.getFirstItemOffset() + place.y - view.getAbsoluteLastScrollOffset();
      if (top < 0 || top + place.height > view.getWindowSize().height) void view.scrollToIndex({ animated: false, index: latest.current, viewPosition: 0.5 });
    }
    // The bar is always there.
    const timer = setTimeout(() => setWanted(wanted.row === AT_BAR ? null : { row: AT_BAR }), GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [list, wanted]);
  return {
    arrived: () => setWanted(null),
    at: wanted === null ? null : (rows[index]?.key ?? AT_BAR),
    /** To someone's row, or with null to the start of the list. */
    to: (row: string | null) => {
      if (reading) setWanted({ row });
    },
  };
}

/** For the view the reader goes to: focused once the phone has drawn it. */
export function useReached<T extends HostInstance>(place: ReaderPlace, key: string): RefObject<T | null> {
  const view = useRef<T>(null);
  const here = place.at === key;
  const arrived = useRef(place.arrived);
  useEffect(() => {
    arrived.current = place.arrived;
  });
  useEffect(() => {
    if (!here) return;
    let next = 0;
    const first = requestAnimationFrame(() => {
      next = requestAnimationFrame(() => {
        if (view.current) AccessibilityInfo.sendAccessibilityEvent(view.current, 'focus');
        arrived.current();
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(next);
    };
  }, [here]);
  return view;
}
