import type { DestinationPhoto } from '@citius/backend/customer';

import { SKY_SIZE } from '@/components/sky-picture';
import { headerFrame, photoPart } from '@/features/trips/cover';

import { centring, type Course, FILLS_AT, fillingScale, mix, type Point, type Rect, type Size } from './flight-geometry';
import { viewHeight } from './shade';
import { GLASS, WINDOW } from './window-art';

/** How wide the drawn sky stands behind the glass, in units (as `TripWindow` draws it). */
const SKY_WIDTH = 33.28;

/** How near the wall comes at least. */
const LEAST_ZOOM = Math.log(6);

/** The whole of a photo, for the part of it a frame shows. */
function wholePhoto(photo: Size, focus: Point | null | undefined, frame: Rect): Rect {
  const scale = Math.max(frame.width / photo.width, frame.height / photo.height);
  const part = photoPart(photo, focus, frame);
  const whole = { height: photo.height * scale, width: photo.width * scale };
  return { ...whole, x: frame.x - part.x * whole.width, y: frame.y - part.y * whole.height };
}

/**
 * The way from a window to its trip. A trip with no photo has the drawn sky behind both; a photo of
 * unknown size is taken to be the header's shape.
 */
export function flightCourse({ centre, hero, photo, screen, unit, up }: { centre: Point; hero: number; photo: DestinationPhoto | null; screen: Size; unit: number; up: number }): Course {
  const header = headerFrame(photo, { height: hero, width: screen.width });
  const known = photo ? (photo.width && photo.height ? { height: photo.height, width: photo.width } : { height: header.height, width: header.width }) : SKY_SIZE;
  const glass = { x: centre.x - (GLASS.width * unit) / 2, y: centre.y - WINDOW.height * unit * 0.5 + GLASS.top * unit };
  const from = photo
    ? wholePhoto(known, photo.focus, { ...glass, height: viewHeight(photo, up) * unit, width: GLASS.width * unit })
    : { height: (SKY_WIDTH * unit * SKY_SIZE.height) / SKY_SIZE.width, width: SKY_WIDTH * unit, x: centre.x - (SKY_WIDTH * unit) / 2, y: glass.y };
  const at = centring(FILLS_AT);
  const filled = { x: mix(centre.x, screen.width / 2, at), y: mix(centre.y, screen.height / 2, at) };
  return {
    centre,
    focus: photo?.focus ?? { x: 0.5, y: 0.5 },
    from,
    hero,
    low: header.height < hero,
    screen,
    to: wholePhoto(known, photo?.focus, { height: header.height, width: header.width, x: 0, y: header.top }),
    unit,
    zoom: Math.max(LEAST_ZOOM, Math.log(fillingScale(unit, filled, screen)) / FILLS_AT),
  };
}
