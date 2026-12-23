/**
 * The tick bar (board pick 20, as in mockup A): tall, separate ticks split by bus. A small group
 * gets one tick per traveller; a big one gets one tick per few travellers (300 → 30 ticks, one per
 * 10), each filling from the bottom by the share of its travellers who are marked. So a trip-sized
 * group still reads as distinct ticks instead of a hatch, and the bar draws about 30 ticks at most.
 */

/** One bus: how many of its travellers are marked here, out of how many travelling. */
export interface TickGroup {
  marked: number;
  total: number;
}

/** One bus's run of ticks, left to right. */
export interface TickRun {
  /** The index of its group in the groups given (empty buses have no run). */
  group: number;
  /** The space before its first tick: none for the first run, the bus gap for the others. */
  lead: number;
  marked: number;
  ticks: number;
  total: number;
  /** The run's own width, from its first tick to its last. */
  width: number;
}

export interface TickLayout {
  /** Space between two ticks of one bus. */
  gap: number;
  /** Travellers per tick. */
  per: number;
  runs: TickRun[];
  /** Each tick's width. */
  tick: number;
}

/** Travellers per tick, the fewest that keep the bar to its tick budget. */
export const PER_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000] as const;
/** The most ticks a bar draws (mockup A: 30 for 300 travellers). */
const MAX_TICKS = 30;
/** A tick and the space after it never take less than this, so ticks stay apart outdoors. */
const MIN_PITCH = 8;
/** Ticks are about this share of their pitch: 5 pt with 5–6 pt between at trip scale. */
const TICK_SHARE = 0.47;
/** A tick's corner, under the theme's smallest: at 10 a tick this thin would be a dot. */
export const TICK_CORNER = 2;
const MIN_TICK = 3;
const MAX_TICK = 8;
/** A small group's ticks never spread wider apart than this: the bar reads from the left like a ruler. */
const MAX_GAP = 8;
/** The space between two buses: a clear break, wider than any gap inside a bus. */
export const RUN_GAP = 9;
/** A bus's caption goes under its own run only when the run is at least this wide. */
const CAPTION_MIN = 84;

const live = (group: TickGroup) => Math.max(0, group.total);

/** How many travellers each tick stands for in `width` points. */
export function tickPer(groups: readonly TickGroup[], width: number) {
  const budget = Math.max(1, Math.min(MAX_TICKS, Math.floor(width / MIN_PITCH)));
  const ticksAt = (per: number) => groups.reduce((sum, group) => sum + Math.ceil(live(group) / per), 0);
  return PER_STEPS.find((per) => ticksAt(per) <= budget) ?? PER_STEPS[PER_STEPS.length - 1]!;
}

/** Lays the bar out in `width` points: its travellers per tick, each tick's width, and each bus's run. */
export function layoutTicks(groups: readonly TickGroup[], width: number): TickLayout {
  const buses = groups.map((group, index) => ({ group: index, total: live(group), marked: group.marked })).filter((bus) => bus.total > 0);
  if (width <= 0 || buses.length === 0) return { gap: 0, per: 1, runs: [], tick: 0 };
  const per = tickPer(groups, width);
  const counts = buses.map((bus) => Math.ceil(bus.total / per));
  const ticks = counts.reduce((sum, count) => sum + count, 0);
  const room = width - RUN_GAP * (buses.length - 1);
  const tick = Math.min(MAX_TICK, Math.max(MIN_TICK, Math.round((room / ticks) * TICK_SHARE)));
  const spread = ticks > buses.length ? (room - tick * ticks) / (ticks - buses.length) : 0;
  const gap = Math.min(MAX_GAP, Math.max(1, Math.floor(spread * 2) / 2));
  const runs = buses.map((bus, index) => {
    const count = counts[index]!;
    return {
      group: bus.group,
      lead: index === 0 ? 0 : RUN_GAP,
      marked: Math.min(Math.max(0, bus.marked), bus.total),
      ticks: count,
      total: bus.total,
      width: count * tick + (count - 1) * gap,
    };
  });
  return { gap, per, runs, tick };
}

/** How full the tick at `index` of a run is, 0 to 1: the share of its own travellers marked. */
export function tickFill(run: Pick<TickRun, 'marked' | 'total'>, per: number, index: number) {
  const start = index * per;
  const size = Math.min(per, run.total - start);
  if (size <= 0) return 0;
  return Math.min(Math.max(run.marked - start, 0), size) / size;
}

/** Whether each bus's caption fits under its own run: two or three buses, each run wide enough. */
export function captionsFit(layout: TickLayout) {
  return layout.runs.length >= 2 && layout.runs.length <= 3 && layout.runs.every((run) => run.width >= CAPTION_MIN);
}
