import { crossLine, follow, heroRectAt, LET_GO, pageTransform, pastLine, project, REARM_BY, rubberBand, scaleFor, slopFor, unfollow } from './drag-back-motion';

/** Whether the page has crossed the line after these drags, and how many times the haptic played on the way. */
function walk(drags: number[]) {
  let crossed = false;
  let ticks = 0;
  for (const drag of drags) {
    const next = crossLine(crossed, drag);
    if (next && !crossed) ticks += 1;
    crossed = next;
  }
  return { crossed, ticks };
}
const ticks = (drags: number[]) => walk(drags).ticks;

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

  it('finds the finger travel that puts the page where it is, so a page caught on its way back carries on from there', () => {
    for (const drag of [-300, -40, -0.5, 0, 12, 140, 600]) {
      expect(follow(unfollow(drag, SCREEN.height), SCREEN.height)).toBeCloseTo(drag, 6);
    }
    // Under the band the finger is further from the start than the page.
    expect(unfollow(-20, SCREEN.height)).toBeLessThan(-20);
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
    expect(ticks([100, 139, 141, 138, 142, 130, 141, LET_GO - REARM_BY - 1, 150])).toBe(2);
  });

  it('ticks when the page reaches the line, not as a brisk pull begins far above it', () => {
    // An ordinary pull (13 pt in at 400 pt/s projects past the line) easing to a stop at 100.
    expect(pastLine(false, 13, 400)).toBe(true);
    expect(walk([13, 60, 100])).toEqual({ crossed: false, ticks: 0 });
    // Let go there, it springs back: no tick said it would go.
    expect(pastLine(false, 100, 0)).toBe(false);
    // On down to the line, the tick.
    expect(ticks([13, 60, 100, LET_GO + 1])).toBe(1);
  });

  it('ticks once for a flick, whatever its speed does on the way', () => {
    // The page's positions through a flick from 20 past the line; its speed (one slow sample on the
    // way gave Android two ticks 33 ms apart) no longer plays any part.
    expect(ticks([20, 40, 70, 100, 150, 170])).toBe(1);
  });

  it('ticks again only when the page is brought back up past the re-arm mark and dragged across again', () => {
    expect(ticks([150, 100, 60, 150])).toBe(2);
    // Brought back, but not far enough to count: no second tick.
    expect(ticks([150, LET_GO - REARM_BY + 1, 155])).toBe(1);
  });

  it('sends it home when let go anywhere it ticked and has not re-armed, unless flung back up', () => {
    const { crossed } = walk([150, LET_GO - REARM_BY + 1]);
    expect(crossed).toBe(true);
    expect(pastLine(crossed, LET_GO - REARM_BY + 1, 0)).toBe(true);
    // Flung back up hard from there, it stays.
    expect(pastLine(crossed, LET_GO - REARM_BY + 1, -800)).toBe(false);
    // Re-armed: short again, right from the mark itself, where the release springs back too.
    for (const at of [LET_GO - REARM_BY, LET_GO - REARM_BY - 1]) {
      const back = walk([150, at]).crossed;
      expect(back).toBe(false);
      expect(pastLine(back, at, 0)).toBe(false);
      expect(pastLine(true, at, 0)).toBe(false);
    }
  });

  it("takes the pull on Android before the page's ScrollView does (8 dp system slop)", () => {
    expect(slopFor('android')).toBeLessThan(8);
    expect(slopFor('ios')).toBe(12);
  });
});
