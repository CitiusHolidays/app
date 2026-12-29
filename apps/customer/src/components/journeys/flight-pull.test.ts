import { crossedLine, landsAt, LETS_GO_AT, moveOn, type Moving, pulledTo, pullSpeed, TRAVEL } from './flight-pull';

/** The move from `start` towards `goal`, frame by frame, to its rest. */
function run(start: Moving, goal: number, limit = 240) {
  const seen = [start];
  while (seen.length < limit && (seen.at(-1)!.p !== goal || seen.at(-1)!.velocity !== 0)) seen.push(moveOn(seen.at(-1)!, goal, 1 / 60));
  return seen;
}

describe('the opening’s movement', () => {
  it('comes to rest exactly at its end, from anywhere, at any speed, and never leaves 0 to 1', () => {
    for (const goal of [0, 1]) {
      for (const p of [0, 0.2, 0.5, 0.8, 1]) {
        for (const velocity of [-7, -1, 0, 1, 7]) {
          const seen = run({ p, velocity }, goal);
          expect(seen.at(-1)).toEqual({ p: goal, velocity: 0 });
          for (const at of seen) expect(at.p >= 0 && at.p <= 1).toBe(true);
        }
      }
    }
  });

  it('turns round smoothly: it carries on a little, then comes back, with no step in its speed', () => {
    const half = run({ p: 0, velocity: 0 }, 1).find((at) => at.p > 0.4)!;
    const back = run(half, 0);
    expect(back[1]!.velocity).toBeLessThan(half.velocity);
    expect(back[1]!.velocity).toBeGreaterThan(0);
    expect(back[1]!.p).toBeGreaterThan(half.p);
    expect(back.at(-1)!.p).toBe(0);
  });

  it('ends in the same place however long a frame takes', () => {
    const whole = moveOn({ p: 0, velocity: 0 }, 1, 0.064);
    let parts: Moving = { p: 0, velocity: 0 };
    for (let part = 0; part < 4; part += 1) parts = moveOn(parts, 1, 0.016);
    expect(parts.p).toBeCloseTo(whole.p, 9);
    expect(parts.velocity).toBeCloseTo(whole.velocity, 9);
  });
});

describe('a finger on the opening', () => {
  const open = { crossed: false, direction: 1, from: 1, goal: 1 };

  it('follows the finger down and up, and stops at either end', () => {
    expect(pulledTo(1, TRAVEL / 2)).toBe(0.5);
    expect(pulledTo(0.5, -TRAVEL / 4)).toBe(0.75);
    expect(pulledTo(1, 2 * TRAVEL)).toBe(0);
    expect(pulledTo(0.5, -TRAVEL)).toBe(1);
    expect(pullSpeed(720)).toBe(-2);
  });

  it('closes an open trip pulled past the line or thrown there, and opens it again short of it', () => {
    expect(landsAt({ ...open, p: LETS_GO_AT - 0.01, velocity: 0 })).toBe(0);
    expect(landsAt({ ...open, p: LETS_GO_AT + 0.01, velocity: 0 })).toBe(1);
    expect(landsAt({ ...open, p: 0.95, velocity: -3 })).toBe(0);
    // Past it, but thrown back up.
    expect(landsAt({ ...open, crossed: true, p: 0.8, velocity: 2 })).toBe(1);
  });

  it('keeps the promise of its tick: anywhere it counts as crossed, letting go closes the trip', () => {
    expect(crossedLine(false, LETS_GO_AT)).toBe(false);
    expect(crossedLine(false, LETS_GO_AT - 0.001)).toBe(true);
    for (let p = 0.8; p < 0.95; p += 0.005) if (crossedLine(true, p)) expect(landsAt({ ...open, crossed: true, p, velocity: 0 })).toBe(0);
    expect(crossedLine(true, 0.95)).toBe(false);
  });

  it('caught on its way, goes the way it is pulled, and carries on when it is not pulled', () => {
    const caught = { crossed: false, from: 0.5, p: 0.5 };
    expect(landsAt({ ...caught, direction: 1, goal: 1, velocity: 0 })).toBe(0);
    // Sent home by Back, nothing a finger does sends it in again.
    for (const direction of [-1, 0, 1]) for (const velocity of [-3, 0, 3]) for (const p of [0.2, 0.5, 1]) expect(landsAt({ crossed: false, direction, from: p, goal: 0, p, velocity })).toBe(0);
    expect(landsAt({ ...caught, direction: -1, goal: 1, velocity: -1 })).toBe(0);
    expect(landsAt({ ...caught, direction: 0, goal: 1, velocity: 0 })).toBe(1);
    expect(landsAt({ ...caught, direction: 0, goal: 0, velocity: 0 })).toBe(0);
  });
});
