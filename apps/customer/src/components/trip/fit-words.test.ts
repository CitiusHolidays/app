import { fitWords } from './fit-words';

describe('words fitted to a card', () => {
  it('stay whole when they fit, and otherwise go one whole word at a time', () => {
    const text = 'Land in Tokyo. Shinjuku by night';
    expect(fitWords(text, 2, 20)).toBe(text);
    // Every width, so no cut ever falls inside a word.
    for (let room = 3; room < 20; room += 0.25) {
      for (const wider of [1, 1.25]) {
        const kept = fitWords(text, 2, room, wider).replace(/…$/, '');
        expect(text.startsWith(kept)).toBe(true);
        expect(text.slice(kept.length)).toMatch(/^($|[ .])/);
      }
    }
    expect(fitWords(text, 2, 5)).toBe('Land in Tokyo…');
  });

  it('take more words on more lines, and never less than one', () => {
    expect(fitWords('Asakusa and the Sumida river', 3, 4.5).length).toBeGreaterThan(fitWords('Asakusa and the Sumida river', 2, 4.5).length);
    expect(fitWords('Thiruvananthapuram by train', 2, 3)).toBe('Thiruvananthapuram…');
    expect(fitWords('Thiruvananthapuram', 2, 3)).toBe('Thiruvananthapuram');
  });
});
