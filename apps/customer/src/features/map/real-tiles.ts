import { type Tile, tileName, type View, worldPoint } from './camera';

/**
 * Whether what a map has drawn is the ground of the place it stands at. A map that has not got the squares of a place shows
 * what it has: a square of the whole district stretched over it, of which one road may cross the screen, or the shrunken
 * square of a town seen before. MapLibre does not say from which square a thing comes, but the thing does: its points lie
 * on the grid of its own square, `EXTENT` to a side, and a coarser square's lie on a coarser grid.
 */

/** How many steps a square of the map's data has to a side (planetiler, whose squares OpenFreeMap serves, makes them all so). */
const EXTENT = 4096;
/** The deepest squares there are; closer in, the map draws these larger, and they are the ground of the place. */
const DEEPEST = 14;
/** Enough points to know a thing's grid by. */
const MOST_POINTS = 200;

/** The part of a map in sight: its top `open` points; the rest of its height lies under cards. */
export interface Sight {
  height: number;
  open: number;
  width: number;
}

/** The least of a thing on the map, as it answers when it is asked what it has drawn. */
export type Thing = { geometry?: object | null };

type Spot = readonly [x: number, y: number];

/** The points of a thing, on a world 1 wide and 1 high. */
function spotsOf({ geometry }: Thing): Spot[] {
  const spots: Spot[] = [];
  const add = (part: unknown): void => {
    if (!Array.isArray(part) || spots.length >= MOST_POINTS) return;
    const [lng, lat] = part as unknown[];
    if (typeof lng === 'number' && typeof lat === 'number') {
      const { x, y } = worldPoint({ lat, lng });
      spots.push([x, y]);
    } else for (const one of part) add(one);
  };
  add(geometry && 'coordinates' in geometry ? geometry.coordinates : null);
  return spots;
}

/** Android writes a point with seven decimals: so much of a step may be missing. */
const slack = (steps: number) => 0.02 + steps * 4e-10;

function fits(spots: readonly Spot[], z: number) {
  const steps = EXTENT * 2 ** z;
  const off = slack(steps);
  return spots.every((spot) => spot.every((at) => Math.abs(at * steps - Math.round(at * steps)) <= off));
}

/** A thing that fills its square, a sea or a desert, goes a little over its edges, by no more than this part of it. */
const OVER = 0.1;
/** Nothing, in parts of a square. */
const NONE = 1e-3;

/** Where a thing comes from: a square at depth `z`, one that is `coarser`, or `finer`; `unknown`: it does not show. */
export function squareOf(thing: Thing, z: number): { at: Tile; from: 'coarser' | 'finer' | 'square' } | { from: 'unknown' } {
  const spots = spotsOf(thing);
  if (!spots.length) return { from: 'unknown' };
  const [across, down] = ([0, 1] as const).map((side) => {
    const all = spots.map((spot) => spot[side] * 2 ** z);
    const [from, to] = [Math.min(...all), Math.max(...all)];
    const middle = (from + to) / 2;
    const ends = all.every((one) => one - from < NONE || to - one < NONE);
    return { middle: Math.floor(middle), whole: ends && to - from >= 1 && to - from <= 1 + 2 * OVER && Math.abs(middle - Math.floor(middle) - 0.5) < OVER };
  }) as [{ middle: number; whole: boolean }, { middle: number; whole: boolean }];
  const at = { x: across.middle, y: down.middle, z };
  // It has only the corners, and they lie on every grid.
  if (spots.length > 3 && across.whole && down.whole) return { at, from: 'square' };
  if (fits(spots, z)) return { at, from: z > 0 && fits(spots, z - 1) ? 'coarser' : 'square' };
  return Array.from({ length: DEEPEST - z }, (_, deeper) => z + 1 + deeper).some((finer) => fits(spots, finer)) ? { at, from: 'finer' } : { from: 'unknown' };
}

/** The squares at depth `z` that the part in sight lies over, and how much of it each has. */
export function squaresInSight(view: View, { height, open, width }: Sight, z: number): { share: number; tile: Tile }[] {
  const scale = 512 * 2 ** view.zoom;
  const { x, y } = worldPoint(view);
  const count = 2 ** z;
  const [left, top] = [(x - width / 2 / scale) * count, (y - height / 2 / scale) * count];
  const [right, bottom] = [left + (width / scale) * count, top + (open / scale) * count];
  const found: { share: number; tile: Tile }[] = [];
  for (let column = Math.floor(left); column < right; column += 1) {
    for (let row = Math.max(0, Math.floor(top)); row < Math.min(count, bottom); row += 1) {
      const share = ((Math.min(right, column + 1) - Math.max(left, column)) * (Math.min(bottom, row + 1) - Math.max(top, row))) / ((right - left) * (bottom - top));
      found.push({ share, tile: { x: ((column % count) + count) % count, y: row, z } });
    }
  }
  return found;
}

/** The depth of the squares a map draws at `zoom`. On the very edge between two it may be either: one step coarser is still the ground of the place. */
const depthsAt = (zoom: number) => [...new Set([zoom, zoom - 0.01, zoom + 0.01].map((at) => Math.max(0, Math.min(DEEPEST, Math.floor(at)))))];

/** So many things are enough to tell by: a large city has thousands. */
const MOST_THINGS = 1500;
/** How much of what is in sight has to be there: with less the map is still said to be missing. */
const ENOUGH = 0.5;

/**
 * Whether the part in sight has its ground, by the things `drawn` on it. Things that do not show where they are from are
 * taken for the place's own: words over a map that is there would be worse than none.
 */
export function hasGround(drawn: readonly Thing[], view: View, sight: Sight) {
  const step = Math.ceil(drawn.length / MOST_THINGS);
  const things = step > 1 ? drawn.filter((_, index) => index % step === 0) : drawn;
  return depthsAt(view.zoom).some((z) => {
    const found = things.map((thing) => squareOf(thing, z));
    if (things.length > 0 && found.filter(({ from }) => from === 'unknown').length * 2 >= things.length) return true;
    // By chance a thing of a finer square lies on this grid too: there the finer ones are the more.
    const told = new Map<string, number>();
    for (const thing of found) {
      if (thing.from !== 'square' && thing.from !== 'finer') continue;
      const name = tileName(thing.at);
      told.set(name, (told.get(name) ?? 0) + (thing.from === 'square' ? 1 : -1));
    }
    const share = squaresInSight(view, sight, z).reduce((sum, { share: part, tile }) => sum + ((told.get(tileName(tile)) ?? 0) > 0 ? part : 0), 0);
    return share >= ENOUGH;
  });
}
