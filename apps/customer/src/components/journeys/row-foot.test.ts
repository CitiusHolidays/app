import { roomUnderWords, sameHeights } from './row-foot';

describe('the room under the words of the trip at the front', () => {
  it('is what a later trip with a name on two lines adds to the row, and goes as that trip arrives', () => {
    const heights = [58, 97, 58];
    expect([0, 0.5, 1, 1.5, 2].map((at) => roomUnderWords(heights, at))).toEqual([39, 19.5, 0, 19.5, 39]);
  });

  it('is none for a lone trip, trips of one height, and before any words are laid out', () => {
    expect(roomUnderWords([58], 0)).toBe(0);
    expect(roomUnderWords([97, 97], 0.4)).toBe(0);
    expect(roomUnderWords([], 0)).toBe(0);
    expect(roomUnderWords([0, 0], 0)).toBe(0);
  });

  it('counts a trip not laid out yet as the tallest, without holding back the front one', () => {
    expect(roomUnderWords([58, 97, 0], 0)).toBe(39);
    expect(roomUnderWords([58, 97, 0], 2)).toBe(0);
    expect(roomUnderWords([0, 97], 0)).toBe(0);
  });

  it('draws again only for a height that differs', () => {
    expect(sameHeights([58, 97], [58.1, 97])).toBe(true);
    for (const other of [[58, 98], [58], [0, 97], [58, 97, 58]]) expect(sameHeights([58, 97], other)).toBe(false);
  });

  it('never lifts anything over the words showing, or below the row, wherever a finger takes it', () => {
    const tall = [58, 71, 97, 136];
    for (const a of tall) for (const b of tall) for (const c of tall) for (let at = -0.6; at <= 2.6; at += 0.05) {
      const heights = [a, b, c];
      const room = roomUnderWords(heights, at);
      const row = Math.max(...heights);
      expect(room).toBeGreaterThanOrEqual(0);
      // The words at the front, wherever they still show, end above what is lifted.
      const front = heights[Math.min(2, Math.max(0, Math.round(at)))]!;
      if (Math.abs(at - Math.round(at)) < 1e-9 || at < 0 || at > 2) expect(row - room).toBeCloseTo(front);
      expect(row - room).toBeGreaterThanOrEqual(Math.min(...heights) - 1e-9);
    }
  });
});
