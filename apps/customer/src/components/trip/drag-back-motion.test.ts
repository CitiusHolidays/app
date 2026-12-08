import { follow, heroRectAt, LET_GO, pageTransform, pastLine, project, REARM_BY, rubberBand, scaleFor, slopFor } from './drag-back-motion';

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
    let past = false;
    let ticks = 0;
    for (const drag of [100, 139, 141, 138, 142, 130, 141, LET_GO - REARM_BY - 1, 150]) {
      const next = pastLine(past, drag, 0);
      if (next && !past) ticks += 1;
      past = next;
    }
    expect(ticks).toBe(2);
  });

  it("takes the pull on Android before the page's ScrollView does (8 dp system slop)", () => {
    expect(slopFor('android')).toBeLessThan(8);
    expect(slopFor('ios')).toBe(12);
  });
});
