import { tickerChanges, tickerGlyphs } from './ticker';

describe('ticker glyphs', () => {
  it('keys each glyph from the right, so a value keeps its place as it changes', () => {
    expect(tickerGlyphs('9 of 12').map((glyph) => glyph.key)).toEqual(['6:9', '5: ', '4:o', '3:f', '2: ', '1:1', '0:2']);
  });

  it('rolls only the day that changed in "Day 3 of 8"', () => {
    expect(tickerChanges('Day 3 of 8', 'Day 4 of 8')).toEqual(['5:4']);
  });

  it('rolls the changed digits when a count grows a digit', () => {
    expect(tickerChanges('9', '10')).toEqual(['1:1', '0:0']);
  });

  it('rolls nothing when the value is the same', () => {
    expect(tickerChanges('Starts in 12 days', 'Starts in 12 days')).toEqual([]);
  });
});
