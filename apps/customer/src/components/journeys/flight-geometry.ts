/**
 * Going through a window: where the wall and the place behind it stand for one number, `p`, from 0
 * (in your seat) to 1 (inside the place). The wall comes nearer fast, the place more slowly, each
 * scaled the same both ways, so nothing is laid out, clipped or painted again on the way.
 */
export interface Rect {
  height: number;
  width: number;
  x: number;
  y: number;
}

export interface Size {
  height: number;
  width: number;
}

export interface Point {
  x: number;
  y: number;
}

/** By here the wall has left the screen: the place fills it. */
export const FILLS_AT = 0.66;
/** By here the photo stands where the trip's header has it, so the page can come up over the very same picture. */
export const ARRIVES_AT = 0.7;
/** The page is up in place of the layer. */
const PAGE_UP_AT = 0.9;

/** What can be seen through a window, in its units: the clear part inside the moulding, and its round corners. */
const CLEAR = { height: 42.6, radius: 13.2, width: 27.8 } as const;
/**
 * The hole the wall leaves for a window, in its units from the window's top left, and all that is
 * seen of the place and the shade. A plain rectangle: its edges and its corners all lie under the
 * solid part of the moulding, so nothing needs a round clip.
 */
export const WALL_HOLE = { bottom: 58, left: 10.6, right: 41.4, top: 12 } as const;

export interface Course {
  /** The middle of the window's glass, on the screen. */
  centre: Point;
  /** The point of the photo to keep in view, in shares of it. */
  focus: Point;
  /** The whole photo, uncropped, behind the glass and in the trip's header. */
  from: Rect;
  to: Rect;
  hero: number;
  /** The photo ends above the header's foot, over its own water. */
  low: boolean;
  screen: Size;
  unit: number;
  /** How near the wall comes, as a natural logarithm. */
  zoom: number;
}

export const mix = (a: number, b: number, t: number) => {
  'worklet';
  return a + (b - a) * t;
};

/** How far along the stretch from `from` to `to` `p` is, 0 to 1. */
export function span(p: number, from: number, to: number) {
  'worklet';
  return Math.min(1, Math.max(0, (p - from) / (to - from)));
}

/** The same, gently in and out. */
export function eased(p: number, from: number, to: number) {
  'worklet';
  const t = span(p, from, to);
  return t * t * (3 - 2 * t);
}

/** How far the wall's middle has moved towards the screen's. */
export const centring = (p: number) => {
  'worklet';
  return 1 - (1 - p) ** 2;
};

/** How many times nearer a window of this unit must come, its middle at `centre`, to leave the whole screen clear. */
export function fillingScale(unit: number, centre: Point, screen: Size) {
  const across = Math.max(centre.x, screen.width - centre.x);
  const down = Math.max(centre.y, screen.height - centre.y);
  const covers = (scale: number) => {
    const [halfWidth, halfHeight, radius] = [(CLEAR.width * unit * scale) / 2, (CLEAR.height * unit * scale) / 2, CLEAR.radius * unit * scale];
    if (across > halfWidth || down > halfHeight) return false;
    return Math.hypot(Math.max(0, across - halfWidth + radius), Math.max(0, down - halfHeight + radius)) <= radius;
  };
  let [near, far] = [1, 40];
  for (let step = 0; step < 24; step += 1) {
    const middle = (near + far) / 2;
    if (covers(middle)) far = middle;
    else near = middle;
  }
  return far;
}

/** The wall at `p`: how far its window's middle has moved, and how much nearer it is. */
export function wallAt({ centre, screen, zoom }: Course, p: number) {
  'worklet';
  const at = centring(p);
  return { scale: Math.exp(zoom * p), x: (screen.width / 2 - centre.x) * at, y: (screen.height / 2 - centre.y) * at };
}

/**
 * The same coming nearer for something that stands around the window and is scaled about its own
 * `middle`: Journeys itself, which is the wall the window is in. So each thing on it keeps its place
 * beside the window at every moment.
 */
export function nearerAbout(course: Course, p: number, middle: Point) {
  'worklet';
  const { scale, x, y } = wallAt(course, p);
  return { scale, x: x + (course.centre.x - middle.x) * (1 - scale), y: y + (course.centre.y - middle.y) * (1 - scale) };
}

/** And back again, for the place, which is drawn inside the window but moves by itself: what undoes `nearerAbout`. */
export function undone({ scale, x, y }: { scale: number; x: number; y: number }) {
  'worklet';
  return { scale: 1 / scale, x: -x / scale, y: -y / scale };
}

/** What shows of the place at `p`: the window's clear part, no further than the screen. */
export function openingAt(course: Course, p: number): Rect {
  'worklet';
  const wall = wallAt(course, p);
  const [halfWidth, halfHeight] = [(CLEAR.width * course.unit * wall.scale) / 2, (CLEAR.height * course.unit * wall.scale) / 2];
  const middle = { x: course.centre.x + wall.x, y: course.centre.y + wall.y };
  const x = Math.max(0, middle.x - halfWidth);
  const y = Math.max(0, middle.y - halfHeight);
  return { height: Math.min(course.screen.height, middle.y + halfHeight) - y, width: Math.min(course.screen.width, middle.x + halfWidth) - x, x, y };
}

/**
 * The whole photo at `p`. Its focus keeps to a straight path while it grows, and it is never
 * smaller than what shows of it nor off to one side, so no edge of it comes into the window. A low
 * photo may end above the opening's foot, as its water carries on there.
 */
export function photoAt(course: Course, p: number): Rect {
  'worklet';
  const { focus, from, hero, low, to } = course;
  const at = 1 - (1 - Math.min(1, p / ARRIVES_AT)) ** 2.6;
  const seen = openingAt(course, p);
  const foot = low ? seen.y : Math.min(seen.y + seen.height, hero);
  let height = from.height * (to.height / from.height) ** at;
  let width = (height * to.width) / to.height;
  const more = Math.max(1, seen.width / width, (foot - seen.y) / height);
  height *= more;
  width *= more;
  const x = mix(from.x + focus.x * from.width, to.x + focus.x * to.width, at) - focus.x * width;
  const y = mix(from.y + focus.y * from.height, to.y + focus.y * to.height, at) - focus.y * height;
  return {
    height,
    width,
    x: Math.min(seen.x, Math.max(seen.x + seen.width - width, x)),
    y: Math.min(seen.y, low ? y : Math.max(foot - height, y)),
  };
}

/** How solid the layer is over the page at `p`: whole until the photo has arrived, gone soon after. */
export function layerOver(p: number) {
  'worklet';
  return 1 - eased(p, ARRIVES_AT, PAGE_UP_AT);
}

/** Whether a point on the screen is inside a rectangle. */
export function holds(rect: Rect, x: number, y: number) {
  'worklet';
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}
