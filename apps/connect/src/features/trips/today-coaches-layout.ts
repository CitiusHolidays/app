import { space } from '@citius/ui';

import { barWorth, COACH_SEATS, coachLength, drawnAsBars } from '@/features/headcount/coach-picture-layout';

/** One group on Today's panel: a coach, the people with no bus, or the whole of a trip without coaches. */
export interface PanelGroup {
  here: number;
  kind: 'coach' | 'everyone' | 'noBus';
  name: string;
  total: number;
  /** The headcount route's `batch`. */
  value: string;
}

/** Room left and right of the panel's words, and of its standing coaches. */
export const PANEL_PAD = space.lg + 2;
export const COACHES_PAD = 5;
/** The narrowest a coach's place may be: a finger. */
const MIN_CELL = 44;
/** The most bars of each kind of box. */
const MOST = { everyone: 34, lying: 30, standing: 20 };

interface Bars {
  height: number;
  width: number;
}

export interface PanelLayout {
  /** The box a group's bars fill. */
  bars: (group: PanelGroup) => Bars | undefined;
  /** One under the other on their side, front to the left, instead of standing side by side. */
  lying: boolean;
  /** Four or more: the count goes under the name, short. */
  many: boolean;
  /** Travellers per bar, the same in every group drawn as bars; the words under them say it. */
  per: number;
  perRow: number;
  /** Across each coach. */
  width: (group: PanelGroup) => number;
}

const asBars = ({ kind, total }: PanelGroup) => drawnAsBars(total, kind !== 'coach');

/**
 * How the groups fill a panel `panel` points wide. One or two coaches lie on their side and use the
 * whole width; three or more stand side by side, in rows of four when each would be narrower than a
 * finger. At large text every coach lies under its own words, smaller when there are several.
 */
export function panelLayout(groups: readonly PanelGroup[], panel: number, large: boolean): PanelLayout {
  const inside = panel - PANEL_PAD * 2;
  const count = Math.max(1, groups.length);
  const barTotals = groups.filter(asBars).map((group) => group.total);
  if (groups[0]?.kind === 'everyone') {
    const box = { height: 64, width: inside };
    return { bars: () => box, lying: true, many: false, per: barWorth(barTotals, MOST.everyone), perRow: 1, width: () => 64 };
  }
  if (large || (count < 3 && !groups.some(asBars))) {
    const most = count < 3 ? 128 : 72;
    const width = (group: PanelGroup) => Math.min(most, inside / coachLength(Math.min(group.total, COACH_SEATS), 1));
    return { bars: () => ({ height: 56, width: inside }), lying: true, many: false, per: barWorth(barTotals, MOST.lying), perRow: 1, width };
  }
  const row = panel - COACHES_PAD * 2;
  const wraps = count * MIN_CELL > row;
  const perRow = wraps ? 4 : count;
  const cell = row / perRow;
  const width = wraps ? Math.min(62, cell - 14) : count > 5 ? Math.min(42, cell - 2) : Math.min(90, cell - (count > 3 ? 14 : 10));
  const box = { height: width * 2.41, width: count > 3 ? width * 0.7 : Math.min(width * 1.55, cell - 14) };
  return { bars: () => box, lying: false, many: count > 3, per: barWorth(barTotals, MOST.standing), perRow, width: () => width };
}

/** The groups in rows of `perRow`. */
export function inRows<T>(items: readonly T[], perRow: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / perRow) }, (_, row) => items.slice(row * perRow, (row + 1) * perRow));
}

/**
 * How many of a group are here, beside its name. `complete` is false while the roster came down only
 * in part: then a full count is never "all here". `short` is for a narrow place: "31/38", "all".
 */
export function groupCount({ here, total }: PanelGroup, complete: boolean, short: boolean) {
  if (complete && here >= total) return short ? 'all' : 'all here';
  return short ? `${here}/${total}` : `${here} of ${total}`;
}
