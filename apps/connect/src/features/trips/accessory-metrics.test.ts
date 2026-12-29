import { accessoryClearance, accessoryHeight, DOCK_GAP, dockBottoms, fitBar, guessBarTop } from './accessory-metrics';

describe('where the tab accessory docks', () => {
  it('sits one gap above the tab bar, wherever the bar starts', () => {
    // Android, gesture or 3-button navigation: the screen already ends at the bar.
    expect(dockBottoms(0, true).accessory).toBe(DOCK_GAP);
    // iOS before 26 with a home indicator: 49pt bar over a 34pt indicator.
    expect(dockBottoms(83, true).accessory).toBe(83 + DOCK_GAP);
    // iOS without a home indicator.
    expect(dockBottoms(49, true).accessory).toBe(49 + DOCK_GAP);
  });

  it('never counts the navigation bar twice on Android (the pill was 110dp up the screen)', () => {
    expect(dockBottoms(guessBarTop('android', 24), true).accessory).toBe(8);
    expect(dockBottoms(guessBarTop('android', 48), true).accessory).toBe(8);
  });

  it('first guesses the iOS bar over the home indicator', () => {
    expect(guessBarTop('ios', 34)).toBe(83);
    expect(guessBarTop('ios', 0)).toBe(49);
  });

  it('stacks the orb pill one gap above the capsule, or takes its place', () => {
    expect(dockBottoms(0, true).pill).toBe(DOCK_GAP + accessoryHeight(1) + DOCK_GAP);
    expect(dockBottoms(0, true, 3.1).pill).toBe(DOCK_GAP + accessoryHeight(3.1) + DOCK_GAP);
    expect(dockBottoms(0, false).pill).toBe(DOCK_GAP);
    expect(dockBottoms(83, false).pill).toBe(83 + DOCK_GAP);
  });

  it('leaves room for the last block to scroll past the capsule', () => {
    for (const scale of [1, 1.2, 3.1]) {
      expect(accessoryClearance(scale)).toBeGreaterThanOrEqual(dockBottoms(0, true, scale).accessory + accessoryHeight(scale));
    }
  });

  it('is 48 tall, and grows with its two lines up to the text cap', () => {
    expect([1, 1.2, 1.4, 3.1].map(accessoryHeight)).toEqual([48, 56, 64, 64]);
  });
});

describe('how the bar makes room for names', () => {
  // 362 wide, as on a 402 phone; the round button at the end.
  const button = { droppable: false, width: 38 };
  const names = (full: number, short: number | null = 150) => ({ full, named: true, short });

  it('keeps everything while the names fit', () => {
    expect(fitBar(362, names(251), button)).toEqual({ end: true, glyph: true, note: true, short: false });
  });

  it('gives up the bus picture first, then says a number, with the picture back', () => {
    expect(fitBar(362, names(275), button)).toEqual({ end: true, glyph: false, note: true, short: false });
    expect(fitBar(362, names(300), button)).toEqual({ end: true, glyph: true, note: true, short: true });
    expect(fitBar(230, names(300), button)).toEqual({ end: true, glyph: false, note: true, short: true });
  });

  it('lets a place be cut instead: nothing makes room for it', () => {
    expect(fitBar(362, { full: 900, named: false, short: null }, button)).toEqual({ end: true, glyph: true, note: true, short: false });
  });

  it('gives up the count of a one-line bar before it would cut a name', () => {
    const count = { droppable: true, width: 110 };
    expect(fitBar(362, names(250, 240), count)).toEqual({ end: false, glyph: false, note: true, short: false });
    expect(fitBar(260, names(250, 220), count)).toEqual({ end: false, glyph: false, note: true, short: true });
  });

  /** "Offline" alone, and "Offline · 150/300 here", at normal text. */
  const offline = { end: 50, under: 140 };

  it('keeps the orb of a one-line bar at every width and text size, and shows the word at its end only whole', () => {
    for (let bar = 120; bar <= 480; bar += 4) {
      for (const scale of [1, 1.2, 1.4]) {
        for (const title of [names(250 * scale), names(250 * scale, 150 * scale), { full: 40 * scale, named: false, short: null }]) {
          const word = 50 * scale;
          const fit = fitBar(bar, title, { droppable: true, width: word }, { end: word, under: 0 });
          expect({ bar, ...fit }).toMatchObject({ glyph: true });
          if (fit.end) expect(bar - 13 - 48 - 12 - (fit.short ? title.short! : title.full)).toBeGreaterThanOrEqual(word - 0.5);
        }
      }
    }
  });

  it('makes the names a number before the word Offline goes from one line', () => {
    const count = { droppable: true, width: 55 };
    expect(fitBar(362, names(240, 150), count, offline)).toEqual({ end: true, glyph: true, note: true, short: true });
    expect(fitBar(260, names(240, 180), count, offline)).toEqual({ end: false, glyph: true, note: true, short: true });
  });

  it('lets the orb of a two-line bar go for the words, but only where Offline then stands whole', () => {
    expect(fitBar(362, names(240), button, offline)).toEqual({ end: true, glyph: true, note: true, short: false });
    expect(fitBar(362, names(275), button, offline)).toEqual({ end: true, glyph: false, note: true, short: false });
    // The names fit beside the orb; the line under them does not.
    expect(fitBar(320, names(190), button, { end: 70, under: 230 })).toEqual({ end: true, glyph: false, note: true, short: false });
    // A place may be cut, the word under it may not.
    expect(fitBar(320, { full: 60, named: false, short: null }, button, { end: 70, under: 230 })).toMatchObject({ glyph: false, note: true });
    // No room for the whole word at all: the orb says it alone.
    expect(fitBar(260, names(170, 120), button, { end: 70, under: 230 })).toEqual({ end: true, glyph: true, note: false, short: true });
  });
});
