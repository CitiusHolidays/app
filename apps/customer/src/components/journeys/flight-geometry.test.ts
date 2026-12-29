import type { DestinationPhoto } from '@citius/backend/customer';

import { headerFrame } from '@/features/trips/cover';

import { heroHeight } from '../trip/hero-size';
import { flightCourse } from './flight-course';
import { ARRIVES_AT, FILLS_AT, fillingScale, layerOver, nearerAbout, openingAt, photoAt, undone, wallAt } from './flight-geometry';
import { moveOn } from './flight-pull';
import { windowSizes } from './sizes';
import { GLASS, WINDOW } from './window-art';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));

const SCREENS = [
  { height: 667, width: 375 },
  { height: 780, width: 360 },
  { height: 800, width: 360 },
  { height: 874, width: 402 },
  { height: 915, width: 412 },
  { height: 956, width: 440 },
];
const photo = (width: number, height: number, x: number, y: number) => ({ focus: { x, y }, height, path: '/a.webp', placeholder: 'L00000', width }) as DestinationPhoto;
/** Tall, wide and very wide photos, with what they show high, low, and at a side. */
const PHOTOS: (DestinationPhoto | null)[] = [null, photo(1024, 1536, 0.6, 0.47), photo(1024, 1536, 0.33, 0.21), photo(1920, 1021, 0.79, 0.3), photo(2560, 1440, 0.56, 0.77), photo(1920, 1446, 0.02, 0.38), { path: '/b.webp', placeholder: 'L00000' } as DestinationPhoto];

/** The front window's course on a screen, its shade this far up, as Journeys stands. */
function course(screen: { height: number; width: number }, cover: DestinationPhoto | null, up = 0.95, large = false) {
  const { outset, unit } = windowSizes({ ...screen, large });
  const centre = { x: (WINDOW.width / 2) * unit - outset, y: 72 + (WINDOW.height / 2) * unit };
  return flightCourse({ centre, hero: heroHeight(screen.height), photo: cover, screen, unit, up });
}
const everyCourse = SCREENS.flatMap((screen) => PHOTOS.flatMap((cover) => [0, 0.5, 0.95].flatMap((up) => [false, true].map((large) => ({ cover, screen, way: course(screen, cover, up, large) })))));
const steps = Array.from({ length: 101 }, (_, index) => index / 100);

/** When the opening passes `p`, in ms from its start, at 60 frames a second. */
function passes(p: number) {
  let move = { p: 0, velocity: 0 };
  for (let frame = 1; frame < 200; frame += 1) {
    move = moveOn(move, 1, 1 / 60);
    if (move.p >= p) return (frame * 1000) / 60;
  }
  return Infinity;
}

describe('the way through a window', () => {
  it('starts on the window as it stands and ends on the photo as the trip’s header has it', () => {
    for (const { cover, screen, way } of everyCourse) {
      expect(wallAt(way, 0)).toEqual({ scale: 1, x: 0, y: 0 });
      const seat = photoAt(way, 0);
      for (const side of ['x', 'y', 'width', 'height'] as const) expect(seat[side]).toBeCloseTo(way.from[side], 3);
      const frame = headerFrame(cover, { height: heroHeight(screen.height), width: screen.width });
      const there = photoAt(way, ARRIVES_AT);
      // It covers the header's frame, and one of its sides is exactly as long.
      expect(there.x).toBeLessThanOrEqual(0.001);
      expect(there.y).toBeLessThanOrEqual(frame.top + 0.001);
      expect(there.x + there.width).toBeGreaterThanOrEqual(frame.width - 0.001);
      expect(there.y + there.height).toBeGreaterThanOrEqual(frame.top + frame.height - 0.001);
      expect(Math.min(there.width - frame.width, there.height - frame.height)).toBeCloseTo(0, 3);
      expect(photoAt(way, 1)).toEqual(there);
    }
  });

  it('fills the screen on every phone, round corners and all, at the largest text too, within .30 s of the tap', () => {
    for (const { screen, way } of everyCourse) {
      const wall = wallAt(way, FILLS_AT);
      const middle = { x: way.centre.x + wall.x, y: way.centre.y + wall.y };
      expect(wall.scale).toBeGreaterThanOrEqual(fillingScale(way.unit, middle, screen) - 0.001);
      const seen = openingAt(way, FILLS_AT);
      expect(seen).toEqual({ ...screen, x: 0, y: 0 });
    }
    expect(passes(FILLS_AT)).toBeLessThanOrEqual(285);
  });

  it('gives the page over by .55 s and is at rest by 1.3 s', () => {
    expect(passes(ARRIVES_AT)).toBeLessThanOrEqual(300);
    expect(layerOver(ARRIVES_AT)).toBe(1);
    expect(layerOver(0.9)).toBe(0);
    expect(passes(0.9)).toBeLessThanOrEqual(550);
    expect(passes(1)).toBeLessThanOrEqual(1250);
  });

  it('never lets an edge of the photo into the window, on any phone, for any photo', () => {
    for (const { screen, way } of everyCourse) {
      for (const p of steps) {
        const seen = openingAt(way, p);
        const at = photoAt(way, p);
        expect(at.x).toBeLessThanOrEqual(seen.x + 0.001);
        expect(at.y).toBeLessThanOrEqual(seen.y + 0.001);
        expect(at.x + at.width).toBeGreaterThanOrEqual(seen.x + seen.width - 0.001);
        // A low photo's water carries on below it.
        if (!way.low) expect(at.y + at.height).toBeGreaterThanOrEqual(Math.min(seen.y + seen.height, heroHeight(screen.height)) - 0.001);
      }
    }
  });

  it('moves without a jump, and the photo never shrinks on the way in', () => {
    for (const { way } of everyCourse) {
      let before = photoAt(way, 0);
      for (const p of steps.slice(1)) {
        const at = photoAt(way, p);
        expect(at.height).toBeGreaterThanOrEqual(before.height - 0.001);
        expect(Math.abs(at.x - before.x) / way.screen.width).toBeLessThan(0.2);
        expect(Math.abs(at.y - before.y) / way.screen.height).toBeLessThan(0.1);
        before = at;
      }
    }
  });

  it('moves Journeys, scaled about its own middle, with the window: a window on it stays on the very same points', () => {
    for (const { screen, way } of everyCourse) {
      const middle = { x: screen.width / 2, y: screen.height / 2 };
      for (const p of steps) {
        const wall = wallAt(way, p);
        const page = nearerAbout(way, p, middle);
        for (const [dx, dy] of [[0, 0], [-90, -160], [300, 40]] as const) {
          const point = { x: way.centre.x + dx, y: way.centre.y + dy };
          expect(middle.x + page.x + page.scale * (point.x - middle.x)).toBeCloseTo(way.centre.x + wall.x + wall.scale * dx, 6);
          expect(middle.y + page.y + page.scale * (point.y - middle.y)).toBeCloseTo(way.centre.y + wall.y + wall.scale * dy, 6);
          // The place is drawn inside the window and yet where it is on the screen.
          const back = undone(page);
          const moved = page.x + page.scale * (point.x - middle.x);
          expect(back.x + back.scale * moved).toBeCloseTo(point.x - middle.x, 6);
        }
      }
    }
  });

  it('shows the photo in its seat just as the window does, down from the glass’s top', () => {
    const way = course({ height: 874, width: 402 }, photo(2560, 1440, 0.56, 0.77));
    const glassTop = way.centre.y - (WINDOW.height / 2 - GLASS.top) * way.unit;
    expect(way.from.y).toBeLessThanOrEqual(glassTop + 0.001);
    expect(way.from.height).toBeGreaterThanOrEqual(GLASS.height * way.unit - 0.001);
  });
});
