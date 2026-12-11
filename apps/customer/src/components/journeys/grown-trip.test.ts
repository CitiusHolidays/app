import { motion } from '@citius/ui';

import { closeEventFor, dragBackExit, flightDistance, growCurve, GROW_MS, grownTripOptions, hasLanded, IOS_FADE_MS, IOS_PUSH_LATENCY_MS, IOS_PUSH_WITHIN_PT, LANDED_AT, LANDED_WITHIN_PT, pushAtMs, REVEAL_MS, revealsOnLanding } from './grown-trip';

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

  it('on iOS, pushes the trip as soon as the photo is nearly home, so the cover opens without a hold (C-S1)', () => {
    // The sheet curve, cubic-bezier(0.32, 0.72, 0, 1), at points read off cubic-bezier.com.
    expect(growCurve(0.1)).toBeCloseTo(0.27, 2);
    expect(growCurve(0.3)).toBeCloseTo(0.847, 2);
    expect(growCurve(1)).toBeCloseTo(1, 3);
    const hero = { height: 700, width: 402, x: 0, y: 0 };
    // The Journeys cover, measured 136-140 pt from the hero: its trip was held about 250 ms on the
    // bare photo. Now it is pushed as soon as the photo, by the time the trip has rendered, is
    // within 8 pt of the hero.
    const cover = { height: 560, width: 402, x: 0, y: 0 };
    expect(flightDistance(cover, hero)).toBe(140);
    const coverPush = pushAtMs('ios', flightDistance(cover, hero));
    expect(coverPush).toBeLessThan(IOS_FADE_MS - 40);
    expect((1 - growCurve((coverPush + IOS_PUSH_LATENCY_MS) / GROW_MS)) * 140).toBeLessThanOrEqual(IOS_PUSH_WITHIN_PT);
    // ...and not before: a frame sooner, the photo would still be visibly on its way.
    expect((1 - growCurve((coverPush - 8 + IOS_PUSH_LATENCY_MS) / GROW_MS)) * 140).toBeGreaterThan(IOS_PUSH_WITHIN_PT);
    // A photo already in place: at once.
    expect(pushAtMs('ios', 0)).toBe(0);
    // A rail card flies farther and is pushed later, never later than it always was.
    const rail = { height: 180, width: 140, x: 20, y: 640 };
    const railPush = pushAtMs('ios', flightDistance(rail, hero));
    expect(railPush).toBeGreaterThan(coverPush);
    expect(railPush).toBeLessThanOrEqual(IOS_FADE_MS);
    expect(pushAtMs('ios', 100_000)).toBe(IOS_FADE_MS);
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

  it('counts a short flight as landed once the photo is within a few points of the hero, sooner than 1%', () => {
    // The Journeys cover flies about 150 pt: within 4 pt some 50 ms before it is within 1% (1.5 pt).
    const cover = 150;
    const near = 1 - LANDED_WITHIN_PT / cover;
    expect(hasLanded(near - 0.001, cover)).toBe(false);
    expect(hasLanded(near, cover)).toBe(true);
    expect(reachedAt(LANDED_AT) - reachedAt(near)).toBeGreaterThanOrEqual(45);
    // Its page is then fully up before the grow ends, over a photo at most a few points from home.
    expect(reachedAt(near) + REVEAL_MS).toBeLessThan(GROW_MS);
    // A long flight (a rail card) is still within 4 pt only after 1%: it lands at LANDED_AT.
    expect(hasLanded(LANDED_AT - 0.001, 600)).toBe(false);
    expect(hasLanded(LANDED_AT, 600)).toBe(true);
    // No distance known: 1%, as before.
    expect(hasLanded(near)).toBe(false);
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

