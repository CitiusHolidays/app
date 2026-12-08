import { crossLine, follow, heroRectAt, LET_GO, pageTransform, pastLine, project, REARM_BY, rubberBand, scaleFor, SHORT, slopFor } from './drag-back-motion';

/** How many times the crossing haptic plays over pan updates of [drag, velocity]. */
function ticks(updates: [number, number][]) {
  let crossing = SHORT;
  let count = 0;
  for (const [drag, velocityY] of updates) {
    const next = crossLine(crossing, drag, velocityY);
    if (next.past && !crossing.past) count += 1;
    crossing = next;
  }
  return count;
}

const SCREEN = { height: 800, width: 400 };

/** Where a point of the page at `y` (window points) is drawn for that transform (scale around the centre). */
function drawnAt(y: number, transform: { scale: number; translateY: number }) {
  const centre = SCREEN.height / 2;
  return centre + (y - centre) * transform.scale + transform.translateY;
}

describe('the drag-back gesture', () => {
  it('keeps the grabbed point under the finger as the page shrinks, wherever it was grabbed', () => {
    for (const grab of [60, 300, 400, 700]) {
      for (const drag of [0, 12, 140, 400, 700]) {
        expect(drawnAt(grab, pageTransform(drag, grab, SCREEN.height))).toBeCloseTo(grab + drag, 6);
      }
    }
  });

  it('shrinks as it is pulled, to three quarters by half the screen, and never grows', () => {
    expect(scaleFor(0, SCREEN.height)).toBe(1);
    expect(scaleFor(SCREEN.height / 2, SCREEN.height)).toBe(0.75);
    expect(scaleFor(SCREEN.height, SCREEN.height)).toBe(0.75);
    expect(scaleFor(-200, SCREEN.height)).toBe(1);
  });

  it('follows the finger 1:1 down, and resists up: the further past the start, the less it follows', () => {
    expect(follow(90, SCREEN.height)).toBe(90);
    const small = follow(-20, SCREEN.height);
    const large = follow(-200, SCREEN.height);
    expect(small).toBeLessThan(0);
    expect(small).toBeGreaterThan(-20);
    expect(large).toBeLessThan(small);
    expect(large - small).toBeGreaterThan(-180 * 0.55);
    expect(rubberBand(-SCREEN.height * 10, SCREEN.height)).toBeGreaterThan(-SCREEN.height);
  });

  it('puts the hero where it is drawn, so the photo flying home starts exactly there', () => {
    const drag = 200;
    const grab = 300;
    const transform = pageTransform(drag, grab, SCREEN.height);
    const rect = heroRectAt(drag, grab, SCREEN, 600);
    expect(rect.y).toBeCloseTo(drawnAt(0, transform), 6);
    expect(rect.y + rect.height).toBeCloseTo(drawnAt(600, transform), 6);
    expect(rect.width).toBeCloseTo(SCREEN.width * transform.scale, 6);
    expect(rect.x + rect.width / 2).toBeCloseTo(SCREEN.width / 2, 6);
  });

  it('counts a drag past the line, or flung past it, as sending the trip home', () => {
    expect(pastLine(false, LET_GO - 1, 0)).toBe(false);
    expect(pastLine(false, LET_GO + 1, 0)).toBe(true);
    expect(pastLine(false, 40, 600)).toBe(40 + project(600) > LET_GO);
    expect(pastLine(false, 40, 600)).toBe(true);
    // Moving back up fast at the line: it would not reach it.
    expect(pastLine(false, LET_GO + 10, -800)).toBe(false);
  });

  it('crosses the line once for a finger resting on it, and again only after coming back above it', () => {
    const resting = [100, 139, 141, 138, 142, 130, 141, LET_GO - REARM_BY - 1, 150].map((drag): [number, number] => [drag, 0]);
    expect(ticks(resting)).toBe(2);
  });

  it('ticks once for a flick whose speed dips for a frame on the way (Android: two ticks 33 ms apart)', () => {
    // Flung past the line from 40, one slow sample, then the speed again.
    expect(ticks([[20, 300], [40, 2400], [70, 60], [100, 2000], [150, 1800]])).toBe(1);
  });

  it('ticks once for a slow drag that pauses after crossing, the speed falling to nothing and coming back', () => {
    // A calm pull: crossed on its speed at 90, held still a moment at 100, then on down.
    expect(ticks([[60, 120], [90, 140], [100, 0], [100, -20], [104, 0], [118, 160], [150, 120], [170, 0]])).toBe(1);
  });

  it('ticks again only when the page is brought back up past where it ticked and dragged across again', () => {
    expect(ticks([[90, 140], [100, 0], [60, -400], [40, -100], [80, 200], [120, 180]])).toBe(2);
    // Brought back, but not far enough to count: no second tick.
    expect(ticks([[90, 140], [80, -60], [95, 200]])).toBe(1);
  });

  it('re-arms after a pull that crossed early on its speed, once the page comes back', () => {
    // Crossed at 14 on a brisk start, brought all the way back to the top, then dragged past the line.
    expect(ticks([[14, 300], [0, 0], [LET_GO + 10, 0]])).toBe(2);
    // Crossed at 45, dragged on past the line, brought back well above it, then across again.
    expect(ticks([[45, 200], [170, 0], [80, -100], [150, 0]])).toBe(2);
  });

  it('counts a drag brought back to the start after an early crossing as short again', () => {
    const samples: [number, number][] = [[14, 300], [0, 0], [LET_GO - 15, 0]];
    let crossing = SHORT;
    for (const [drag, velocity] of samples) crossing = crossLine(crossing, drag, velocity);
    // Letting go here, 15 pt short of the line, must not send the trip home.
    expect(crossing.past).toBe(false);
  });

  it("takes the pull on Android before the page's ScrollView does (8 dp system slop)", () => {
    expect(slopFor('android')).toBeLessThan(8);
    expect(slopFor('ios')).toBe(12);
  });
});
