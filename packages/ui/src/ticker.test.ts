import { tickerChanges, tickerDirection, tickerGlyphs, tickerStep, tickerWords } from './ticker';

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

describe('ticker direction', () => {
  it('rolls up as a count grows, and when it holds', () => {
    expect(tickerDirection('12', '13')).toBe('up');
    expect(tickerDirection('9', '10')).toBe('up');
    expect(tickerDirection('Day 3 of 8', 'Day 4 of 8')).toBe('up');
    expect(tickerDirection('2 days', '2 hours')).toBe('up');
  });

  it('rolls down as a value falls', () => {
    expect(tickerDirection('10', '9')).toBe('down');
    expect(tickerDirection('Starts in 12 days', 'Starts in 11 days')).toBe('down');
  });

  it('reads a word replacing the count as its top: "All" arrives rolling up, and leaving it rolls down', () => {
    expect(tickerDirection('13', 'All')).toBe('up');
    expect(tickerDirection('All', '13')).toBe('down');
  });
});

describe('ticker step', () => {
  it('hands each changed place its old glyph to leave, and keeps the still ones', () => {
    const step = tickerStep('12', '13');
    expect([...step.arriving]).toEqual(['0:3']);
    expect([...step.leaving]).toEqual([[0, '2']]);
  });

  it('lets a place the shorter value no longer has go without an exit', () => {
    const step = tickerStep('10', '9');
    expect([...step.arriving]).toEqual(['0:9']);
    expect([...step.leaving]).toEqual([[0, '0']]);
  });

  it('moves nothing on first draw', () => {
    const step = tickerStep('7', '7');
    expect(step.arriving.size).toBe(0);
    expect(step.leaving.size).toBe(0);
  });
});

describe('ticker words', () => {
  const words = (value: string) => tickerWords(tickerGlyphs(value)).map((word) => word.glyphs.map(({ glyph }) => glyph.char).join(''));

  it('groups glyphs into words, each keeping the space after it', () => {
    expect(words('Day 3 of 6')).toEqual(['Day ', '3 ', 'of ', '6']);
    expect(words('12')).toEqual(['12']);
  });

  it('keys a word by its last place, so words to the right keep their keys as the left grows', () => {
    const before = tickerWords(tickerGlyphs('Day 9 of 10')).map((word) => word.place);
    const after = tickerWords(tickerGlyphs('Day 10 of 10'));
    expect(after.slice(-2).map((word) => word.place)).toEqual(before.slice(-2));
  });
});
