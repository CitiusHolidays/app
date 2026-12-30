/**
 * Where the map looks, and where that puts each stop on the screen. Web Mercator, in the 512-pt tiles MapLibre counts
 * its zoom in: the small map takes no touch, so its pins' buttons lie where this says the pins are.
 */

export interface Point {
  lat: number;
  lng: number;
}

export interface View extends Point {
  zoom: number;
}

const WORLD = 512;
/** Beyond this the projection runs off to infinity. */
const MOST_LAT = 85;

/** A point on a world 1 wide and 1 high, from its top left. */
export function worldPoint({ lat, lng }: Point) {
  const sin = Math.sin((Math.max(-MOST_LAT, Math.min(MOST_LAT, lat)) * Math.PI) / 180);
  return { x: (lng + 180) / 360, y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI) };
}

/** Where `point` is on a map `width` by `height` looking at `view`. */
export function onScreen(point: Point, view: View, width: number, height: number) {
  const scale = WORLD * 2 ** view.zoom;
  const at = worldPoint(point);
  const centre = worldPoint(view);
  return { x: width / 2 + (at.x - centre.x) * scale, y: height / 2 + (at.y - centre.y) * scale };
}

/** The view with `point` in the middle of the map's top `open` points, the rest of its height lying under the cards. */
export function lookAt(point: Point, zoom: number, height: number, open: number): View {
  const scale = WORLD * 2 ** zoom;
  const { y } = worldPoint(point);
  const middle = y + (height / 2 - open / 2) / scale;
  return { lat: latitude(middle), lng: point.lng, zoom };
}

const MOVE_MS = 450;
const FAR_MS = 700;
/** Further than this, in widths of a phone, the map rises on its way: wide files are there when close ones are not, so no bare ground passes. */
const FAR = 2;
const PHONE = 400;

/** How the map goes from one view to the next, and how long that takes. */
export function moveOf(from: View, to: View) {
  const a = worldPoint(from);
  const b = worldPoint(to);
  const far = (Math.hypot(a.x - b.x, a.y - b.y) * WORLD * 2 ** to.zoom) / PHONE > FAR;
  return { far, ms: far ? FAR_MS : MOVE_MS };
}

/** How close the small map looks: a stop with its streets and the names around it, and the stop nearest to it in sight too. */
const CLOSEST = 13;
const ALONE = 12;
/** Wider than this nobody knows the place again, so a stop further from all the others is shown alone. */
const WIDEST = 9;

/** The zoom that has the nearest other point within `reach` of this one, sideways and up or down, or `ALONE` when that is too wide. */
export function zoomFor(point: Point, others: readonly Point[], reach: { x: number; y: number }) {
  const at = worldPoint(point);
  const apart = others
    .map(worldPoint)
    .map((other) => Math.max(Math.abs(other.x - at.x) / reach.x, Math.abs(other.y - at.y) / reach.y))
    // Two pins on one spot say nothing about how far to look.
    .filter((distance) => distance > 1e-9);
  if (!apart.length) return ALONE;
  // Down to a half step: the same few files serve views that are nearly alike.
  const zoom = Math.floor(Math.log2(1 / (Math.min(...apart) * WORLD)) * 2) / 2;
  return zoom < WIDEST ? ALONE : Math.min(CLOSEST, zoom);
}

/** The box around `points`, on a world 1 wide and 1 high, and the point in the middle of it. */
function boxOf(points: readonly Point[]) {
  const all = points.map(worldPoint);
  const [xs, ys] = [all.map(({ x }) => x), all.map(({ y }) => y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { middle: { lat: latitude((top + bottom) / 2), lng: ((left + right) / 2) * 360 - 180 }, tall: bottom - top, wide: right - left };
}
export const middleOf = (points: readonly Point[]): Point => boxOf(points).middle;

/** How far out one town is shown with what lies round it: some 400 km from side to side of a phone. */
export const REGION = 6;

/** The view that has all of `points` in the middle of the map's top `open` points, `edge` clear of its sides; round a single one, its region. */
export function lookOver(points: readonly Point[], room: { height: number; open: number; width: number }, edge: { x: number; y: number }): View {
  const { middle, tall, wide } = boxOf(points);
  const across = Math.max(wide / Math.max(1, room.width - edge.x * 2), tall / Math.max(1, room.open - edge.y * 2));
  const zoom = across > 0 ? Math.max(2, Math.min(ALONE, Math.floor(Math.log2(1 / (across * WORLD)) * 2) / 2)) : REGION;
  return lookAt(middle, zoom, room.height, room.open);
}

/** The closest a traveller can go, where the map has enough to show. */
const CLOSEST_BY_HAND = 17;
/** And until the map has said what lies around: the depth of its last files, closer in than which nothing new comes. */
export const CLOSEST_UNKNOWN = 14;
/** From here on every lane is drawn; before, the map cannot say how much there is. */
const LANES = 13;
/** Roads and buildings that are left in sight at the closest: with fewer a pin stands on bare ground. */
const ENOUGH = 5;

/**
 * How close a hand may bring the map, by what is on it now: `things` roads and buildings in sight at `zoom`. Each step closer
 * leaves a quarter of them. A town goes to its doors; a lake or a desert stops while there is still a shore or a road to know
 * it by. Never less than where the map is, which would push the fingers back. Null: too far out to say.
 */
export function closestFor(things: number, zoom: number): number | null {
  if (zoom < LANES) return null;
  return Math.min(CLOSEST_BY_HAND, Math.max(zoom, zoom + Math.log2(Math.max(things, 1) / ENOUGH) / 2));
}

export interface Tile {
  x: number;
  y: number;
  z: number;
}

export const tileName = ({ x, y, z }: Tile) => `${z}/${x}/${y}`;

/** The columns and rows of files, at depth `z`, that a map `width` by `height` at `view` lies over. */
function cover(view: View, width: number, height: number, z: number) {
  const count = 2 ** z;
  const { x, y } = worldPoint(view);
  const halfX = width / 2 / (WORLD * 2 ** view.zoom);
  const halfY = height / 2 / (WORLD * 2 ** view.zoom);
  const edge = (row: number) => Math.max(0, Math.min(count - 1, row));
  return { bottom: edge(Math.floor((y + halfY) * count)), count, halfX, halfY, left: Math.floor((x - halfX) * count), right: Math.floor((x + halfX) * count), top: edge(Math.floor((y - halfY) * count)) };
}

/** The files a map `width` by `height` draws at `view`; at another depth than the view's own with `z`, as when the map draws shallower files larger. */
export function tilesOf(view: View, width: number, height: number, z = Math.floor(view.zoom)): Tile[] {
  const { bottom, count, left, right, top } = cover(view, width, height, z);
  const tiles: Tile[] = [];
  for (let column = left; column <= right; column += 1) for (let row = top; row <= bottom; row += 1) tiles.push({ x: ((column % count) + count) % count, y: row, z });
  return tiles;
}

const latitude = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
/** A hair of room: a map with none at all to move in counts as one with no bounds. */
const HAIR = 1e-6;

/** Where the middle of the map may go without its edge leaving the files `tilesOf` gives for the same view: west, south, east, north. */
export function roamOf(view: View, width: number, height: number, z = Math.floor(view.zoom)): [number, number, number, number] {
  const { bottom, count, halfX, halfY, left, right, top } = cover(view, width, height, z);
  const { x, y } = worldPoint(view);
  const west = Math.min(left / count + halfX, x - HAIR);
  const east = Math.max((right + 1) / count - halfX, x + HAIR);
  const north = Math.min(top / count + halfY, y - HAIR);
  const south = Math.max((bottom + 1) / count - halfY, y + HAIR);
  return [west * 360 - 180, latitude(south), east * 360 - 180, latitude(north)];
}
