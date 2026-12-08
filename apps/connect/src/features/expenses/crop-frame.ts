import { rubberBand } from '@/lib/dismiss-pan';

/**
 * The arithmetic of the receipt crop frame (G8): where the frame sits for a drag of a corner, a
 * drag of the whole frame or a pinch, and what part of the photo it covers. Pure worklets, so the
 * gestures run them on the UI thread and the tests run them in Node.
 *
 * Everything is in the crop view's points. `bounds` is where the photo is drawn: the frame tracks
 * the finger 1:1 inside it and rubber-bands (0.55) past its edges, then settles back inside on
 * release (`settleRect`).
 */

export interface Rect {
  height: number;
  width: number;
  x: number;
  y: number;
}

/** A corner of the frame, by the edges it moves. */
export type Corner = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

/** What a touch took hold of: a corner, the whole frame, or nothing (outside it). */
export type Grab = Corner | 'frame' | 'none';

/** The smallest frame, in points: a receipt is never cropped to less than a thumb's width. */
export const MIN_FRAME = 64;

/** How near a corner, in points, a touch takes that corner rather than the whole frame. */
export const CORNER_REACH = 36;

/**
 * The room kept beside the photo on Android, in points. With gesture navigation the system takes
 * a swipe that starts near either edge of the screen as Back, so a corner drawn in the usual
 * screen gutter (about 20 points in) is grabbed by Back instead, and Back closes the crop and drops
 * the photo. 40 points keeps the corners clear of that strip at the default and high sensitivity.
 */
export const ANDROID_EDGE_CLEAR = 40;

/** The space either side of the crop stage: the screen gutter, or more on Android (above). */
export function stageGutter(os: string, gutter: number) {
  return os === 'android' ? Math.max(gutter, ANDROID_EDGE_CLEAR) : gutter;
}

/** Where a `width` × `height` photo is drawn, fitted whole and centred in a `stageWidth` × `stageHeight` view. */
export function fitRect(width: number, height: number, stageWidth: number, stageHeight: number): Rect {
  'worklet';
  if (width <= 0 || height <= 0 || stageWidth <= 0 || stageHeight <= 0) return { height: 0, width: 0, x: 0, y: 0 };
  const scale = Math.min(stageWidth / width, stageHeight / height);
  const drawnWidth = width * scale;
  const drawnHeight = height * scale;
  return { height: drawnHeight, width: drawnWidth, x: (stageWidth - drawnWidth) / 2, y: (stageHeight - drawnHeight) / 2 };
}

/** Whether `frame` covers all of the photo drawn at `bounds` (to half a point). */
function coversPhoto(frame: Rect, bounds: Rect): boolean {
  'worklet';
  const EPSILON = 0.5;
  return frame.width >= bounds.width - EPSILON && frame.height >= bounds.height - EPSILON;
}

/**
 * What a touch at (`x`, `y`) takes hold of: the nearest corner within reach, else the frame if
 * inside it. While the frame still covers the whole photo (`bounds`) it has nowhere to move, so a
 * touch inside it takes the nearest corner instead: dragged whole it could only rubber-band,
 * trailing the finger.
 */
export function grabAt(x: number, y: number, frame: Rect, bounds: Rect, reach?: number): Grab {
  'worklet';
  const within = reach ?? CORNER_REACH;
  const right = frame.x + frame.width;
  const bottom = frame.y + frame.height;
  const corners: [Corner, number, number][] = [
    ['topLeft', frame.x, frame.y],
    ['topRight', right, frame.y],
    ['bottomLeft', frame.x, bottom],
    ['bottomRight', right, bottom],
  ];
  let best: Grab = 'none';
  let nearest = within;
  for (const [corner, cx, cy] of corners) {
    const distance = Math.hypot(x - cx, y - cy);
    if (distance <= nearest) {
      nearest = distance;
      best = corner;
    }
  }
  if (best !== 'none') return best;
  const inside = x >= frame.x && x <= right && y >= frame.y && y <= bottom;
  if (!inside) return 'none';
  if (!coversPhoto(frame, bounds)) return 'frame';
  const nearLeft = x - frame.x <= right - x;
  const nearTop = y - frame.y <= bottom - y;
  if (nearTop) return nearLeft ? 'topLeft' : 'topRight';
  return nearLeft ? 'bottomLeft' : 'bottomRight';
}

/** `value` held to [`low`, `high`], rubber-banded past either end over `dimension`. */
function band(value: number, low: number, high: number, dimension: number): number {
  'worklet';
  if (value < low) return low + rubberBand(value - low, dimension);
  if (value > high) return high + rubberBand(value - high, dimension);
  return value;
}

/**
 * The frame after one corner is dragged by (`dx`, `dy`) from `start`: that corner's two edges
 * follow the finger, the opposite corner stays put. Past the photo's edge an edge rubber-bands;
 * an edge never comes nearer its opposite than `MIN_FRAME`.
 */
export function dragCorner(start: Rect, corner: Corner, dx: number, dy: number, bounds: Rect): Rect {
  'worklet';
  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;
  const boundsRight = bounds.x + bounds.width;
  const boundsBottom = bounds.y + bounds.height;
  if (corner === 'topLeft' || corner === 'bottomLeft') left = Math.min(band(left + dx, bounds.x, boundsRight, bounds.width), right - MIN_FRAME);
  else right = Math.max(band(right + dx, bounds.x, boundsRight, bounds.width), left + MIN_FRAME);
  if (corner === 'topLeft' || corner === 'topRight') top = Math.min(band(top + dy, bounds.y, boundsBottom, bounds.height), bottom - MIN_FRAME);
  else bottom = Math.max(band(bottom + dy, bounds.y, boundsBottom, bounds.height), top + MIN_FRAME);
  return { height: bottom - top, width: right - left, x: left, y: top };
}

/** The frame dragged whole by (`dx`, `dy`) from `start`, rubber-banding where it would leave the photo. */
export function moveFrame(start: Rect, dx: number, dy: number, bounds: Rect): Rect {
  'worklet';
  const x = band(start.x + dx, bounds.x, bounds.x + bounds.width - start.width, bounds.width);
  const y = band(start.y + dy, bounds.y, bounds.y + bounds.height - start.height, bounds.height);
  return { ...start, x, y };
}

/**
 * The frame pinched by `scale` around the focal point (`focalX`, `focalY`) where the pinch began,
 * carried by how far that point has moved since (`dx`, `dy`): the point between the fingers stays
 * between them. Its size stays between `MIN_FRAME` and the photo's; its place rubber-bands.
 */
export function pinchFrame(start: Rect, scale: number, focalX: number, focalY: number, dx: number, dy: number, bounds: Rect): Rect {
  'worklet';
  const width = Math.min(Math.max(start.width * scale, Math.min(MIN_FRAME, bounds.width)), bounds.width);
  const height = Math.min(Math.max(start.height * scale, Math.min(MIN_FRAME, bounds.height)), bounds.height);
  const x = focalX - (focalX - start.x) * (width / start.width);
  const y = focalY - (focalY - start.y) * (height / start.height);
  return moveFrame({ height, width, x, y }, dx, dy, bounds);
}

/** Where a frame let go of comes to rest: inside the photo, no smaller than `MIN_FRAME`. */
export function settleRect(frame: Rect, bounds: Rect): Rect {
  'worklet';
  const width = Math.min(Math.max(frame.width, Math.min(MIN_FRAME, bounds.width)), bounds.width);
  const height = Math.min(Math.max(frame.height, Math.min(MIN_FRAME, bounds.height)), bounds.height);
  const x = Math.min(Math.max(frame.x, bounds.x), bounds.x + bounds.width - width);
  const y = Math.min(Math.max(frame.y, bounds.y), bounds.y + bounds.height - height);
  return { height, width, x, y };
}

/** Whether any edge of `frame` reaches past the photo's: the moment a handle meets an edge. */
export function touchesEdge(frame: Rect, bounds: Rect): boolean {
  'worklet';
  const EPSILON = 0.5;
  return (
    frame.x <= bounds.x + EPSILON ||
    frame.y <= bounds.y + EPSILON ||
    frame.x + frame.width >= bounds.x + bounds.width - EPSILON ||
    frame.y + frame.height >= bounds.y + bounds.height - EPSILON
  );
}

/** A part of the photo as shares of its width and height (0–1), whatever size it is drawn at. */
export interface CropShare {
  height: number;
  width: number;
  x: number;
  y: number;
}

/**
 * The share of the photo the frame covers, or null when it covers (near enough) all of it, so an
 * untouched frame costs no crop.
 */
export function cropShare(frame: Rect, bounds: Rect): CropShare | null {
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  const settled = settleRect(frame, bounds);
  const share = {
    height: settled.height / bounds.height,
    width: settled.width / bounds.width,
    x: (settled.x - bounds.x) / bounds.width,
    y: (settled.y - bounds.y) / bounds.height,
  };
  const whole = share.x < 0.005 && share.y < 0.005 && share.width > 0.99 && share.height > 0.99;
  return whole ? null : share;
}

/** The crop in whole pixels of a `width` × `height` image, inside it and at least 1 px each way. */
export function pixelCrop(share: CropShare, width: number, height: number) {
  const originX = Math.min(Math.max(Math.round(share.x * width), 0), width - 1);
  const originY = Math.min(Math.max(Math.round(share.y * height), 0), height - 1);
  return {
    height: Math.max(1, Math.min(Math.round(share.height * height), height - originY)),
    originX,
    originY,
    width: Math.max(1, Math.min(Math.round(share.width * width), width - originX)),
  };
}
