import { space } from '@citius/ui';

import { photoBand, statusBarStyleOver, statusVeilRange, tabScrollRest, VEIL_FADE, veilIn } from './status-veil';

/** The veil's opacity at `y`, as Reanimated's clamped `interpolate` draws it. */
function opacityAt({ input, output }: { input: number[]; output: number[] }, y: number) {
  if (y <= input[0]!) return output[0]!;
  for (let i = 1; i < input.length; i += 1) {
    if (y <= input[i]!) {
      const t = (y - input[i - 1]!) / (input[i]! - input[i - 1]!);
      return output[i - 1]! + t * (output[i]! - output[i - 1]!);
    }
  }
  return output[output.length - 1]!;
}

describe('a status-bar veil', () => {
  it('is out at rest and fully in as the first piece reaches the status bar', () => {
    expect(statusVeilRange(space.sm)).toEqual([0, space.sm]);
    expect(statusVeilRange(space.md)).toEqual([0, space.md]);
  });

  it('comes in over the last stretch of a long gap, not from the first point of scroll', () => {
    expect(statusVeilRange(80)).toEqual([80 - VEIL_FADE, 80]);
  });

  it('starts from where an inset scroll rests', () => {
    expect(statusVeilRange(space.sm, -47)).toEqual([-47, -47 + space.sm]);
  });

  it('never makes an empty range, which would divide by zero in the interpolation', () => {
    const [from, to] = statusVeilRange(0);
    expect(to).toBeGreaterThan(from);
  });

  it('stays in once in', () => {
    const stops = veilIn(statusVeilRange(space.md));
    expect(opacityAt(stops, -40)).toBe(0);
    expect(opacityAt(stops, 0)).toBe(0);
    expect(opacityAt(stops, space.md)).toBe(1);
    expect(opacityAt(stops, 5000)).toBe(1);
  });
});

describe("the Journeys cover's photo band", () => {
  const edge = 600;
  const stops = photoBand(space.md, edge);

  it('is hidden at rest and on a pull', () => {
    expect(opacityAt(stops, 0)).toBe(0);
    expect(opacityAt(stops, -80)).toBe(0);
  });

  it('is fully in by the time the cover’s first piece reaches the bottom of the status bar', () => {
    expect(opacityAt(stops, space.md)).toBe(1);
  });

  it('holds over the photo, then hands over once the paper’s veil is fully in', () => {
    expect(opacityAt(stops, edge - space.md)).toBe(1);
    expect(opacityAt(stops, edge)).toBe(1);
    expect(opacityAt(stops, edge + 1)).toBe(0);
    expect(opacityAt(stops, edge + 400)).toBe(0);
  });

  it('keeps its stops in order on a cover too short to scroll past the gap', () => {
    const short = photoBand(space.md, 4);
    for (let i = 1; i < short.input.length; i += 1) expect(short.input[i]!).toBeGreaterThan(short.input[i - 1]!);
  });
});

describe('the status icons', () => {
  it('are light over a photo and its night band, in either scheme', () => {
    expect(statusBarStyleOver('photo', 'light')).toBe('light');
    expect(statusBarStyleOver('photo', 'dark')).toBe('light');
  });

  it("follow the scheme over paper: dark on light paper, light in dark mode", () => {
    expect(statusBarStyleOver('paper', 'light')).toBe('dark');
    expect(statusBarStyleOver('paper', 'dark')).toBe('light');
  });
});

describe('where a tab screen scrolls from', () => {
  it('rests at minus the status bar on iOS, which insets the scroll itself', () => {
    expect(tabScrollRest('ios', 47, space.sm, space.md)).toEqual({ gap: space.sm, rest: -47 });
  });

  it('rests at 0 on Android, which pads for the status bar', () => {
    expect(tabScrollRest('android', 24, space.sm, space.md)).toEqual({ gap: space.md, rest: 0 });
  });
});
