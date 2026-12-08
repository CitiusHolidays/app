import { motion } from '@citius/ui';

import { closeEventFor, dragBackExit, GROW_MS, grownTripOptions, hasLanded, LANDED_AT, pushAtMs, REVEAL_MS, revealsOnLanding } from './grown-trip';

/** The sheet curve the grow runs on, solved for its progress at a fraction of the time. */
function sheetCurve(time: number) {
  const [x1, y1, x2, y2] = motion.easeDrawer;
  const at = (a: number, b: number, u: number) => 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * b + u ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (at(x1, x2, mid) < time) lo = mid;
    else hi = mid;
  }
  return at(y1, y2, (lo + hi) / 2);
}

/** When, in ms, the grow reaches `progress`. */
function reachedAt(progress: number) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (sheetCurve(mid) < progress) lo = mid;
    else hi = mid;
  }
  return hi * GROW_MS;
}

describe('the trip grown from its card', () => {
  it('on Android, is a transparent modal with no native animation of its own: the grow is the animation', () => {
    expect(grownTripOptions('android')).toMatchObject({ animation: 'none', gestureEnabled: false, headerShown: false, presentation: 'transparentModal' });
  });

  it('under reduced motion, cross-fades in and out on Android rather than cutting, as no photo flies to cover it', () => {
    expect(grownTripOptions('android', true)).toMatchObject({ animation: 'fade', presentation: 'transparentModal' });
    expect(grownTripOptions('ios', true)).toMatchObject({ animation: 'fade', presentation: 'card' });
  });

  it('on iOS, stays a card on the plain stack and fades in, so the plan and updates keep their headers', () => {
    expect(grownTripOptions('ios')).toMatchObject({ animation: 'fade', animationDuration: 220, presentation: 'card' });
  });

  it('is pushed at once on Android, so it mounts while the photo grows; on iOS just before the photo lands', () => {
    expect(pushAtMs('android')).toBe(0);
    expect(pushAtMs('ios')).toBeGreaterThan(0);
    expect(pushAtMs('ios')).toBeLessThan(GROW_MS);
  });

  it('waits, unseen, for the photo to land only where Journeys stays drawn under it (Android)', () => {
    expect(revealsOnLanding('android')).toBe(true);
    expect(revealsOnLanding('ios')).toBe(false);
  });

  it('comes up as the photo lands: starting once the photo is within 1% of the hero, done as the grow ends', () => {
    expect(hasLanded(LANDED_AT - 0.001)).toBe(false);
    expect(hasLanded(LANDED_AT)).toBe(true);
    expect(hasLanded(1)).toBe(true);
    expect(LANDED_AT).toBeGreaterThanOrEqual(0.99);
    const start = reachedAt(LANDED_AT);
    // It starts in the grow's slow tail, so the landed photo never sits still before it, and its
    // fade ends within a frame or two of the grow.
    expect(start).toBeLessThan(GROW_MS);
    expect(Math.abs(start + REVEAL_MS - GROW_MS)).toBeLessThanOrEqual(34);
  });

  it('hands the photo back on close before Journeys is focused again on Android (as the trip unmounts)', () => {
    expect(closeEventFor('android')).toBe('unmount');
    expect(closeEventFor('ios')).toBe('transitionStart');
  });

  it('lets a dragged-back trip fly home only with motion on and a card to fly into; else it fades', () => {
    expect(dragBackExit('android', false, true)).toBe('fly');
    expect(dragBackExit('ios', false, true)).toBe('fly');
    // No card: Android's route leaves with no animation of its own, so the page fades itself.
    expect(dragBackExit('android', false, false)).toBe('fade');
    // The route's own fade carries the page on iOS, where Journeys is drawn only once the pop starts.
    expect(dragBackExit('ios', false, false)).toBe('native');
    expect(dragBackExit('ios', true, true)).toBe('native');
    expect(dragBackExit('ios', true, false)).toBe('native');
    // Reduced motion on Android: the page fades itself out (G1), as the route alone leaves as a cut.
    expect(dragBackExit('android', true, true)).toBe('fade');
    expect(dragBackExit('android', true, false)).toBe('fade');
  });
});
