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

/** Letters that never stand alone: vowel signs, accents and joiners, which draw on a dotted circle without the letter before them. */
const LEANS = /^[\p{M}\u200c\u200d]/u;
const pieces = (value: string) => tickerGlyphs(value).map((glyph) => glyph.char);

describe('ticker pieces', () => {
  it('rolls plain figures and Latin letters one by one, as ever', () => {
    for (const value of ['Day 3 of 8', 'Starts in 12 days', '12/40 here', 'All 28 here', '37', 'Kashmir’s “day” – 9:41']) {
      expect(pieces(value)).toEqual(Array.from(value));
    }
  });

  it('keeps the joined letters and vowel signs of a Hindi word in one piece, and rolls the figures beside it', () => {
    expect(pieces('8 में से दिन 3')).toEqual(['8', ' ', 'में', ' ', 'से', ' ', 'दिन', ' ', '3']);
    expect(pieces('12 दिन में शुरू')).toEqual(['1', '2', ' ', 'दिन', ' ', 'में', ' ', 'शुरू']);
    expect(pieces('यात्राएँ, क्षत्रिय')).toEqual(['यात्राएँ', ',', ' ', 'क्षत्रिय']);
    expect(pieces('12वाँ')).toEqual(['1', '2', 'वाँ']);
    expect(pieces('दिन३')).toEqual(['दिन३']);
    // Only the day rolls when a day goes by.
    expect(tickerChanges('8 में से दिन 3', '8 में से दिन 4')).toEqual(['0:4']);
    expect(tickerChanges('12 दिन में शुरू', '11 दिन में शुरू')).toEqual(['6:1']);
  });

  it('keeps an accent on its letter, written as one character or as two', () => {
    expect(pieces('caf\u00e9 3')).toEqual(['c', 'a', 'f', '\u00e9', ' ', '3']);
    expect(pieces('cafe\u0301 3')).toEqual(['c', 'a', 'f', 'e\u0301', ' ', '3']);
  });

  it('keeps an emoji whole, however many characters it is made of', () => {
    expect(pieces('3 👩‍🚀 1️⃣ 🇮🇳 👍🏽')).toEqual(['3', ' ', '👩‍🚀', ' ', '1️⃣', ' ', '🇮🇳', ' ', '👍🏽']);
  });

  it('keeps a line that reads from the right in one piece, so its words stay in their order', () => {
    expect(pieces('8 میں سے دن 3')).toEqual(['8 میں سے دن 3']);
  });

  it('never draws a piece that leans on a letter it was torn from, in any script the app is planned for', () => {
    const lines = ['8 में से दिन 3', '৮ দিনের মধ্যে দিন 3', '3 ദിവസത്തിനുള്ളിൽ', '3 நாட்களில் தொடங்கும்', '3 రోజుల్లో ప్రారంభం', '3 ದಿನಗಳಲ್ಲಿ ಪ್ರಾರಂಭ', '3 દિવસમાં શરૂ', 'ਦਿਨ 3', '3 ଦିନରେ ଆରମ୍ଭ', 'क्\u200dष 3', 'e\u0301\u0302 3'];
    for (const line of lines) {
      expect(pieces(line).filter((piece) => LEANS.test(piece))).toEqual([]);
      expect(pieces(line).join('')).toBe(line);
    }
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
