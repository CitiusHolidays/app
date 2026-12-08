import type { Rect } from './flight';

/**
 * Where the photo in flight is drawn, frame by frame (UI thread). Everything is laid out once at
 * the hero's size (`frame`) and only moved and scaled, so no frame relays out or repaints.
 *
 * The rounded window the photo shows through changes shape on the way (a narrow rail card into a
 * tall hero), and a view scaled unevenly turns its round corners into ellipses. So the window is
 * not scaled: it is where four rounded clips of the frame's size overlap, each moved so one of its
 * corners sits on the same corner of `rect`. Every clip is at least as large as `rect`, so each
 * corner of the window is cut by the one clip anchored there, at the theme's radius.
 */

/** Where the photo is at progress `t` between `a` (0) and `b` (1). */
export function lerpRect(a: Rect, b: Rect, t: number): Rect {
  'worklet';
  return { height: a.height + (b.height - a.height) * t, width: a.width + (b.width - a.width) * t, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export interface Offset {
  x: number;
  y: number;
}

/** The offsets of the four clips, top left, top right, bottom left and bottom right, for `rect`. */
export function cornerClips(rect: Rect, frame: { height: number; width: number }): [Offset, Offset, Offset, Offset] {
  'worklet';
  const right = rect.x + rect.width - frame.width;
  const bottom = rect.y + rect.height - frame.height;
  return [
    { x: rect.x, y: rect.y },
    { x: right, y: rect.y },
    { x: rect.x, y: bottom },
    { x: right, y: bottom },
  ];
}

/** The photo covering `rect`: centred on it and scaled the same both ways, so it crops, never stretches. */
export function coverRect(rect: Rect, frame: { height: number; width: number }) {
  'worklet';
  return {
    scale: Math.max(rect.width / frame.width, rect.height / frame.height, 0.01),
    translateX: rect.x + rect.width / 2 - frame.width / 2,
    translateY: rect.y + rect.height / 2 - frame.height / 2,
  };
}

/** A layer that fills `rect` exactly (the darkening over the photo: a gradient stretches cleanly). */
export function fillRect(rect: Rect, frame: { height: number; width: number }) {
  'worklet';
  return {
    scaleX: Math.max(rect.width / frame.width, 0.01),
    scaleY: Math.max(rect.height / frame.height, 0.01),
    translateX: rect.x + rect.width / 2 - frame.width / 2,
    translateY: rect.y + rect.height / 2 - frame.height / 2,
  };
}
