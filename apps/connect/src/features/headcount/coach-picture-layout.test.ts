import { barWords, barWorth, coachLayers, coachLength, coachWords, drawnAsBars, layoutBars } from './coach-picture-layout';

const snap = (points: number) => Math.round(points * 3) / 3;
const TOTALS = Array.from({ length: 42 }, (_, index) => index + 1);
/** Forty points across, so a point is one unit of the drawing. */
const layers = (here: number, total: number, width = 40) => new Map(coachLayers({ here, total }, width, snap).map((layer) => [layer.key, layer]));

/** Seats lit, read back from the two lit windows: four to a row, and where each seat of a row ends. */
function seatsLit(here: number, total: number) {
  const shown = layers(here, total);
  const rows = Math.round(shown.get('lit-rows')!.window.height / 7.55);
  return rows * 4 + [0, 13, 20, 27].indexOf(Math.round(shown.get('lit-row')!.window.width));
}

describe('coachLayers', () => {
  it.each(TOTALS)('lights exactly as many seats as are here, for a coach of %i', (total) => {
    for (let here = 0; here <= total; here += 1) expect(seatsLit(here, total)).toBe(here);
  });

  it('never lights more seats than there are travellers, nor fewer than none', () => {
    expect(seatsLit(50, 38)).toBe(38);
    expect(seatsLit(-1, 38)).toBe(0);
  });

  it('draws at most five pictures, six for a coach of 30 or fewer, and the same ones at every count', () => {
    for (const total of TOTALS) {
      const keys = coachLayers({ here: 0, total }, 90, snap).map((layer) => layer.key);
      expect(keys).toHaveLength(total > 30 ? 5 : 6);
      for (let here = 1; here <= total; here += 1) {
        const marked = coachLayers({ here, total }, 90, snap);
        expect(marked.map((layer) => layer.key)).toEqual(keys);
        // No picture changes size with a mark, so none is decoded again.
        expect(marked.map((layer) => layer.image)).toEqual(coachLayers({ here: 0, total }, 90, snap).map((layer) => layer.image));
      }
    }
  });

  it.each([30, 31, 37, 38, 41, 42])('never cuts the floor or the shadow at a row, for %i', (total) => {
    const shell = layers(0, total, 90).get('shell')!.window;
    for (let here = 1; here <= total; here += 1) expect(layers(here, total, 90).get('shell')!.window).toEqual(shell);
    const end = layers(0, total, 90).get('end')?.window;
    // Full length: one uncut shell. Shorter: the back end lies over where the shell stops.
    expect(end ? end.top < shell.height && end.top + end.height : shell.height).toBeCloseTo(snap(coachLength(total, 90)), 1);
  });

  it('makes windows that meet share one edge, at every size it is drawn', () => {
    const bottom = ({ height, top }: { height: number; top: number }) => height + top;
    for (const width of [32.5, 42, 62, 74, 90, 128, 134]) {
      for (const total of TOTALS.filter((count) => count > 4)) {
        const shown = layers(7, total, width);
        expect(bottom(shown.get('seats')!.window)).toBeCloseTo(shown.get('last')!.window.top, 6);
        expect(bottom(shown.get('lit-rows')!.window)).toBeCloseTo(shown.get('lit-row')!.window.top, 6);
      }
    }
  });

  it('takes the last row from the picture with that many seats, against the back wall when it is the last of the coach', () => {
    const art = (total: number) => layers(0, total).get('last')!.art;
    expect([1, 30, 31, 37, 38, 41, 42].map(art)).toEqual(['last1', 'last6', 'last3', 'last1', 'last2', 'last5', 'last6']);
  });

  it('draws an empty coach with no seats when nobody travels', () => {
    expect([...layers(0, 0).keys()]).toEqual(['shell', 'end']);
  });
});

describe('coachLength', () => {
  it('is 2.8 times the width, and shorter for 30 or fewer', () => {
    expect(coachLength(42, 100)).toBeCloseTo(280);
    expect(coachLength(31, 100)).toBeCloseTo(280);
    expect(coachLength(30, 100)).toBeLessThan(225);
    expect(coachLength(1, 100)).toBe(coachLength(10, 100));
  });
});

describe('bars', () => {
  it('stand in above 42, and for people with no coach', () => {
    expect([0, 1, 42, 43, 160].map((total) => drawnAsBars(total))).toEqual([false, false, false, true, true]);
    expect(drawnAsBars(6, true)).toBe(true);
  });

  it('are worth the same in every group on the screen, and say so when that is more than one', () => {
    expect(barWorth([160, 140])).toBe(10);
    expect(barWorth([160, 140], 10)).toBe(20);
    expect(barWorth([6])).toBe(1);
    expect(barWorth([])).toBe(1);
    expect(barWords(10)).toBe('Each bar is 10 people');
    expect(barWords(1)).toBeNull();
  });

  it.each([0, 1, 15, 68, 159, 160])('light %i of 160 in full, from the first', (here) => {
    const { bars } = layoutBars({ here, total: 160 }, 10, 217, false);
    expect(bars).toHaveLength(16);
    expect(bars.reduce((sum, bar) => sum + bar.lit * bar.length * 10, 0)).toBeCloseTo(here);
    expect(bars.map((bar) => bar.lit)).toEqual(bars.map((bar) => bar.lit).sort((a, b) => b - a));
  });

  it('fit their box, and the last is as long as the people left for it', () => {
    for (const [total, per, side, lying] of [[34, 1, 326, true], [160, 10, 217, false], [43, 5, 217, false], [6, 1, 217, false]] as const) {
      const { bars, gap, thickness } = layoutBars({ here: 0, total }, per, side, lying);
      expect(bars.length * thickness + (bars.length - 1) * gap).toBeLessThanOrEqual(side + 0.001);
    }
    expect(layoutBars({ here: 0, total: 43 }, 10, 217, false).bars.at(-1)!.length).toBeCloseTo(0.3);
    expect(layoutBars({ here: 0, total: 0 }, 1, 217, false).bars).toEqual([]);
  });
});

describe('coachWords', () => {
  it('counts, and never says "all": the roster may have come down only in part', () => {
    expect(coachWords({ here: 38, total: 42 })).toBe('38 of 42 here');
    expect(coachWords({ here: 42, total: 42 })).toBe('42 of 42 here');
    expect(coachWords({ here: 0, total: 0 })).toBe('Nobody travelling');
  });
});
