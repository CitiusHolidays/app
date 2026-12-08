import {
  DISMISS_FLICK,
  DISMISS_SHARE,
  dragFromPosition,
  dragPosition,
  RUBBER_BAND,
  rubberBand,
  rubberBandInverse,
  shouldDismiss,
} from './dismiss-pan';

const HEIGHT = 800;
const DISTANCE = HEIGHT * DISMISS_SHARE;

describe('rubberBand', () => {
  it('follows nearly 1:1 at first, then resists more and more', () => {
    expect(rubberBand(0, HEIGHT)).toBe(0);
    // A few points past the edge, the surface moves about c of the drag.
    expect(rubberBand(4, HEIGHT)).toBeCloseTo(4 * RUBBER_BAND, 1);
    const near = rubberBand(50, HEIGHT);
    const far = rubberBand(400, HEIGHT);
    expect(near).toBeLessThan(50);
    expect(far).toBeLessThan(400);
    expect(far / 400).toBeLessThan(near / 50);
  });

  it('never reaches the dimension, however far the drag', () => {
    expect(rubberBand(1e6, HEIGHT)).toBeLessThan(HEIGHT);
  });

  it('keeps the direction of the drag', () => {
    expect(rubberBand(-100, HEIGHT)).toBeCloseTo(-rubberBand(100, HEIGHT));
  });

  it('does not move a surface with no size', () => {
    expect(rubberBand(100, 0)).toBe(0);
  });

  it('inverts, so a surface caught mid-spring stays under the finger', () => {
    for (const drag of [-300, -60, -5, 5, 60, 300]) {
      expect(rubberBandInverse(rubberBand(drag, HEIGHT), HEIGHT)).toBeCloseTo(drag, 6);
    }
    expect(Number.isFinite(rubberBandInverse(HEIGHT, HEIGHT))).toBe(true);
  });
});

describe('dragPosition', () => {
  it('tracks the finger 1:1 toward dismissal', () => {
    expect(dragPosition(0, HEIGHT)).toBe(0);
    expect(dragPosition(120, HEIGHT)).toBe(120);
  });

  it('rubber-bands above where the surface rests', () => {
    const position = dragPosition(-100, HEIGHT);
    expect(position).toBeLessThan(0);
    expect(position).toBeGreaterThan(-100);
  });

  it('round-trips with dragFromPosition', () => {
    for (const drag of [-200, -10, 0, 10, 200]) {
      expect(dragFromPosition(dragPosition(drag, HEIGHT), HEIGHT)).toBeCloseTo(drag, 6);
    }
  });
});

describe('shouldDismiss', () => {
  it('dismisses a slow drag at a quarter of the height, not before', () => {
    expect(shouldDismiss({ distance: DISTANCE, position: DISTANCE - 1, velocity: 0 })).toBe(false);
    expect(shouldDismiss({ distance: DISTANCE, position: DISTANCE, velocity: 0 })).toBe(true);
    expect(shouldDismiss({ distance: DISTANCE, position: HEIGHT / 2, velocity: 100 })).toBe(true);
  });

  it('dismisses a short drag flicked down faster than 800 pt/s', () => {
    expect(shouldDismiss({ distance: DISTANCE, position: 20, velocity: DISMISS_FLICK + 1 })).toBe(true);
    expect(shouldDismiss({ distance: DISTANCE, position: 20, velocity: DISMISS_FLICK })).toBe(false);
  });

  it('keeps a surface flicked back up, however far it was pulled', () => {
    expect(shouldDismiss({ distance: DISTANCE, position: HEIGHT / 2, velocity: -DISMISS_FLICK - 1 })).toBe(false);
  });

  it('keeps a surface flicked down from above its rest (still in the rubber band)', () => {
    expect(shouldDismiss({ distance: DISTANCE, position: -10, velocity: 2000 })).toBe(false);
  });
});
