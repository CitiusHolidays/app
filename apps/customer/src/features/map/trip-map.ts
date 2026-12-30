import type { ScheduleStep } from '@citius/core/src/schedule';

import { dayStops, type PlanStep, type PlanStop } from '@/features/plan/day-plan';

import { lookAt, lookOver, middleOf, onScreen, type Point, roamOf, type Tile, tileName, tilesOf, type View, zoomFor } from './camera';
import { type LineToPlace, type Names, type Placed, placeTrip, type TripToPlace } from './place';
import { offered, type PlaceToOpen, TOWN_REACH } from './links';
import { HILLS_MAX_ZOOM } from './style';
import { join } from './words';

/** What the map knows of a trip: the place of each stop that has one, by the stop's key. */
export type TripPlaces = Readonly<Record<string, Placed>>;

export const NO_PLACES: TripPlaces = {};

/** The town in a stop's own name: under no key of a day, so that no map draws it. */
const nameKey = (stop: string) => `name ${stop}`;
const titleKey = (step: ScheduleStep) => `${step.key}-title`;

const sentencesOf = (text: string | null | undefined) => (text ?? '').split(/[.!?;\n]+/).map((part) => part.trim()).filter(Boolean);

function linesOf(step: PlanStep): LineToPlace[] {
  const stops = step.stops ?? dayStops(step.text, step.key);
  // Only the server's own days say what to search for; read out of the text, the line itself says more.
  const lines = stops.map((stop) => {
    const notes = [stop.meetingPoint, stop.note].flatMap(sentencesOf);
    return { key: stop.key, map: step.stops ? stop.mapQuery : null, ...(notes.length ? { notes } : {}), words: stop.place };
  });
  return step.title ? [{ key: titleKey(step), map: null, title: true, words: step.title }, ...lines] : lines;
}

/** What the hotels say of where the trip is, a line for each: where they stand, as one goes there. */
export const hotelLines = (stays: readonly { address: string | null; city: string | null; name: string }[] = []) => stays.map(({ address, city, name }) => (city?.trim() ? `Arrive in ${city.trim()}` : [name, address].filter(Boolean).join(', ').replace(/\n/g, ', '))).join('\n');

/**
 * The trip's lines, a list for each dated day, as both pagers show them. `hotels`: `hotelLines`. The same whether it is
 * given all the steps of a plan or its days alone: only the days are read, which carry the words outside them (`aside`).
 */
export function tripToPlace(steps: readonly PlanStep[], destination: string, hotels = ''): TripToPlace {
  const aside = [...steps.flatMap((step) => (step.dayLabel ? (step.aside ?? []).flatMap(sentencesOf) : [])), ...hotels.split('\n').filter(Boolean)];
  return { aside, days: steps.filter((step) => step.dayLabel).map(linesOf), destination };
}

/** Where the trip's stops are: each at its pin, else in the town that its own words say, and each day's own town under its title. */
export function placesOf(trip: TripToPlace, steps: readonly PlanStep[], names: Names): TripPlaces {
  const { days, named, pins, towns } = placeTrip(trip, names);
  const dated = steps.filter((step) => step.dayLabel);
  const own = days.flatMap((town, index) => (town ? [[titleKey(dated[index]!), town] as const] : []));
  return Object.fromEntries([...own, ...[...named].map(([key, town]) => [nameKey(key), town] as const), ...towns, ...pins]);
}

export const hasPins = (places: TripPlaces) => Object.keys(places).some((key) => !key.startsWith(nameKey('')));

/** The town that a stop's own words say, for its button. */
export const townSaid = (stop: Pick<PlanStop, 'key'>, places: TripPlaces) => places[stop.key] ?? places[nameKey(stop.key)];

/** Where a stop is on its day's map: where its own words say, else in the town of its day. */
export const placeOfStop = (step: PlanStep, stop: Pick<PlanStop, 'key'>, places: TripPlaces): Placed | null => places[stop.key] ?? places[titleKey(step)] ?? null;

/** Where a day is on the trip's own map: where its title says or its town is, else its first stop that has a place. */
export function placeOfDay(step: PlanStep, places: TripPlaces): Placed | null {
  const title = places[titleKey(step)];
  if (title) return title;
  const own = `${step.key}-`;
  // The days of a plan are "day-1-0", "day-10-9": each key ends in a dash of its own, so none begins another.
  const first = step.stops ? step.stops.find((stop) => places[stop.key])?.key : Object.keys(places).find((key) => key.startsWith(own));
  return (first && places[first]) || null;
}

/** The map lies under the whole pager; the cards leave its top free. The pin of the page is in the middle of that. */
export const MAP_OPEN = { low: 40, usual: 148 } as const;
/** The tallest the pager is drawn, for the files a saved map needs. */
const MAP_HEIGHT = 420;

/** How far from the pin the nearest other may be drawn, whatever the text size: both sizes use the same files. */
const REACH = { x: 130, y: 57 };

/** One view for each pin: it in the middle of the open part, close enough for its streets, wide enough for the nearest other. */
export function viewOf(point: Point, all: readonly Point[], room: { height: number; open: number; width: number }): View {
  return lookAt(point, zoomFor(point, all, REACH), room.height, room.open);
}

/** The least and the most of the large map that its words cover, at the usual text size and the largest. */
const LARGE_FOOT = [170, 340];

/** Whether two places are in one town, or as good as. */
function near(one: Point, other: Point) {
  const DEGREE = 111;
  return Math.hypot(one.lat - other.lat, (one.lng - other.lng) * Math.cos((one.lat * Math.PI) / 180)) * DEGREE <= TOWN_REACH;
}

/** Every town the trip has a pin in, once, in the order of its days; the town alone, where all of them are in one. */
export function townsOf(steps: readonly PlanStep[], places: TripPlaces): Placed[] {
  const all = everyPlace(steps, places);
  const town = all.find(({ loose }) => loose) ?? all[0];
  return town && all.every((place) => near(town, place)) ? [town] : all;
}

function everyPlace(steps: readonly PlanStep[], places: TripPlaces): Placed[] {
  return onePerSpot(steps.flatMap((step) => (step.dayLabel ? [placeOfDay(step, places), ...Object.keys(places).flatMap((key) => (key.startsWith(`${step.key}-`) ? [places[key]!] : []))] : [])).flatMap((place) => place ?? []));
}

/** Of several on one spot only the first: numbers written over each other are none. */
export function onePerSpot<T extends Point>(points: readonly T[]): T[] {
  return points.filter((point, index) => points.findIndex(({ lat, lng }) => lat === point.lat && lng === point.lng) === index);
}

/**
 * The view of the whole trip: all its towns, none in the middle. Of one town, the region round it (`REGION`): above a day
 * that may be anywhere, its streets would say that the day is there.
 */
export const wholeView = (towns: readonly Point[], room: { height: number; open: number; width: number }) => lookOver(towns, room, { x: 60, y: Math.min(54, room.open * 0.38) });

/** The narrowest panel there is, on a phone 320 wide. */
const NARROWEST = 280;

/**
 * The files of the whole trip's view on every phone. How far out it looks goes by the panel's width and its open part, so
 * unlike a stop's view it is not the same map on a small phone, only more of it: every depth between is in here.
 */
function tilesOfWhole(towns: readonly Placed[], height: number): Tile[] {
  if (!towns.length) return [];
  const middle = middleOf(towns);
  return Object.values(MAP_OPEN).flatMap((open) => {
    const depthOn = (width: number) => wholeView(towns, { height, open, width }).zoom;
    const least = depthOn(NARROWEST);
    // A step is half a depth, as in `lookOver`.
    const depths = Array.from({ length: (depthOn(LARGEST_PHONE.width) - least) * 2 + 1 }, (_, step) => least + step / 2);
    return depths.flatMap((zoom) => tilesOf(lookAt(middle, zoom, height, open), LARGEST_PHONE.width, height));
  });
}

/** The large map over all of the phone, over `part` of it, or not at all, and the least height of the small one. */
interface Cut {
  /** The most height of the small map; its open part alone, where all of it would be too much. */
  small: number;
  part: number;
}
const WHOLE: Cut = { part: 1, small: MAP_HEIGHT };

/** The files the trip's views are drawn from, small and large: each day among the days, each stop among its day's, and the whole trip. */
export function tilesOfTrip(steps: readonly PlanStep[], places: TripPlaces, phone: { height: number; width: number }, width: number, { part, small }: Cut = WHOLE): Tile[] {
  const dated = steps.filter((step) => step.dayLabel);
  const days = dated.flatMap((step) => placeOfDay(step, places) ?? []);
  const groups = [days, ...dated.map((step) => Object.keys(places).flatMap((key) => (key.startsWith(`${step.key}-`) && key !== titleKey(step) ? [places[key]!] : [])))];
  const tiles = new Map<string, Tile>();
  for (const tile of tilesOfWhole(townsOf(steps, places), small)) tiles.set(tileName(tile), tile);
  for (const group of groups) {
    for (const point of group) {
      const large = part === 0 ? [] : LARGE_FOOT.map((foot) => viewOf(point, group, { ...phone, open: phone.height - foot }));
      const views = [
        ...tilesOf(viewOf(point, group, { height: small, open: MAP_OPEN.usual, width }), width, small),
        ...large.flatMap((view) => tilesOf(view, phone.width * part, phone.height * part)),
      ];
      for (const tile of views) tiles.set(tileName(tile), tile);
    }
  }
  return [...tiles.values()];
}

/**
 * The largest phone the kept map is made for. A view's files lie inside those of the same view on a wider and taller
 * screen, whatever its words cover, so the list made for this one holds that of every smaller phone (`trip-map.test.ts`).
 * One still larger draws what there is, closer in (`keptView`).
 */
export const LARGEST_PHONE = { height: 956, width: 440 } as const;
/** More than this the server cuts for nobody. */
export const MOST_SQUARES = 400;
/** What is left out, a step at a time, until the list is short enough: the large map's outer squares. Never a day, never a stop. */
const CUTS: readonly Cut[] = [WHOLE, { part: 0.75, small: MAP_HEIGHT }, { part: 0.5, small: MAP_HEIGHT }, { part: 0, small: MAP_HEIGHT }, { part: 0, small: MAP_OPEN.usual }];

/** The one list of files kept for a trip: the same on every phone, and saying nothing of the phone. */
export function squaresOfTrip(steps: readonly PlanStep[], places: TripPlaces): string[] {
  let names: string[] = [];
  for (const cut of CUTS) {
    names = tilesOfTrip(steps, places, LARGEST_PHONE, LARGEST_PHONE.width, cut).map(tileName).sort();
    if (names.length <= MOST_SQUARES) return names;
  }
  return names;
}

/** More heights than this the server cuts for nobody. */
export const MOST_HEIGHTS = 400;

/**
 * The heights that go with a trip's squares, for its hills with no line: the same on every phone, as the squares are. They
 * come 256 points to a square and the map counts in 512, so it asks for those one zoom deeper than the map's own (seen in
 * MapLibre Native 6.4.1 at every quarter of a zoom from 2 to 14). A list too long is made of shallower ones: where a height
 * is not there, the map draws the one above it, larger.
 */
export function heightsOf(squares: readonly string[]): string[] {
  for (let deepest = HILLS_MAX_ZOOM; ; deepest -= 1) {
    const names = new Set<string>();
    for (const square of squares) {
      const [z = 0, x = 0, y = 0] = square.split('/').map(Number);
      if (z < deepest) for (const [right, down] of [[0, 0], [0, 1], [1, 0], [1, 1]] as const) names.add(tileName({ x: x * 2 + right, y: y * 2 + down, z: z + 1 }));
      else names.add(tileName({ x: x >> (z - deepest), y: y >> (z - deepest), z: deepest }));
    }
    if (names.size <= MOST_HEIGHTS || deepest === 0) return [...names].sort();
  }
}

/** A few letters that stand for a text. */
export function shortOf(text: string) {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = (Math.imul(hash, 33) ^ text.charCodeAt(index)) >>> 0;
  return `${text.length}-${hash.toString(36)}`;
}

/** A short name for what was asked, so an answer kept on the phone is used only for the same plan. */
export const askedOf = (trip: TripToPlace, version: string) => shortOf(JSON.stringify([version, trip]));

/**
 * With no line, the large map of one stop: only as far out, and as far to each side, as the files on the phone go. Its
 * depth stays the files' own, and it opens closer in where they are too few for the whole screen. Null: there are none.
 */
export function keptView(point: Point, all: readonly Point[], room: { height: number; open: number; width: number }, isKept: (tiles: readonly Tile[]) => boolean) {
  const zoom = zoomFor(point, all, REACH);
  const deepest = Math.floor(zoom);
  for (let closer = 0; closer <= 3; closer += 0.5) {
    const view = lookAt(point, zoom + closer, room.height, room.open);
    if (isKept(tilesOf(view, room.width, room.height, deepest))) return { bounds: roamOf(view, room.width, room.height, deepest), deepest, view };
  }
  return null;
}

/** What a stop's map button opens: the town it is about, else a search, in the town that its own words say. Null: it has no button. */
export function openingOf({ mapQuery }: Pick<PlanStop, 'mapQuery'>, at: Placed | null | undefined): PlaceToOpen | null {
  if (at && !at.loose) return { at, query: at.name };
  if (!mapQuery) return null;
  return offered(at?.said ? { near: { lat: at.lat, lng: at.lng, reach: TOWN_REACH }, query: at.said.reduce(join, mapQuery) } : { query: mapQuery });
}

/** The least of a pin that the pager needs to write on it. */
interface NamedPin extends Point {
  key: string;
  /** Empty: no room for it. */
  name: string;
  /** 0: it has none. */
  number: number;
}

export interface PinWord {
  key: string;
  /** Where its name is written, or null where another pin or name is in the way. */
  name: { left: number; text: string; top: number; width: number } | null;
  number: string;
  /** The middle of the pin on the panel. */
  x: number;
  y: number;
}

/** A pin's own reach, and the ring's; a name's widest under its pin and beside it, one letter's width and one line's height at the size it is written in. */
export const PIN_WORDS = { beside: 132, letter: 7.4, line: 18, pin: 15, ring: 20, under: 168 };

/**
 * What the pager writes on its pins, the first pin's before all others: each number in the middle of its pin, each name
 * under it (`low`: beside it), and no name over another, over a pin, or cut by the panel's side. The app writes these itself:
 * the map takes no touch and rests where it was sent, so where each pin is on the screen is known.
 */
export function wordsOf(pins: readonly NamedPin[], view: View, room: { height: number; low: boolean; width: number }): PinWord[] {
  const { beside, letter, line, pin: edge, ring, under } = PIN_WORDS;
  const spots = pins.map((pin) => onScreen(pin, view, room.width, room.height));
  type Box = readonly [left: number, top: number, right: number, bottom: number];
  const taken: Box[] = spots.map(({ x, y }) => [x - edge, y - edge, x + edge, y + edge]);
  return pins.map((pin, index) => {
    const { x, y } = spots[index]!;
    const width = room.low ? beside : under;
    const wide = pin.name.length * letter;
    const drawn = Math.min(width, wide);
    const tall = line * (wide > width ? 2 : 1);
    const gap = index === 0 ? ring : edge;
    const [left, top] = room.low ? [x + gap + 3, y - tall / 2] : [x - width / 2, y + gap + 2];
    const from = room.low ? left : x - drawn / 2;
    const box: Box = [from, top, from + drawn, top + tall];
    const free = taken.every((other, at) => at === index || box[0] >= other[2] || box[2] <= other[0] || box[1] >= other[3] || box[3] <= other[1]);
    // The page's own pin always has its name.
    const written = pin.name !== '' && (index === 0 || (free && box[0] >= 0 && box[2] <= room.width));
    if (written) taken.push(box);
    return { key: pin.key, name: written ? { left, text: pin.name, top, width } : null, number: pin.number ? String(pin.number) : '', x, y };
  });
}
