import { tickerChars } from './ticker';

const rolls = (before: string, after: string) => tickerChars(before, after).map(({ char, roll }) => `${char}${roll ? (roll === 'up' ? '↑' : '↓') : ''}`);

describe('tickerChars', () => {
  it('rolls only the places that changed, up as the count grows', () => {
    expect(rolls('12', '13')).toEqual(['1', '3↑']);
    expect(rolls('9', '10')).toEqual(['1↑', '0↑']);
    expect(rolls('19', '20')).toEqual(['2↑', '0↑']);
  });

  it('rolls down as the count shrinks', () => {
    expect(rolls('10', '9')).toEqual(['9↓']);
    expect(rolls('21', '20')).toEqual(['2', '0↓']);
  });

  it('keeps a still place under the same key, so it does not replay', () => {
    const [tens] = tickerChars('12', '13');
    const [again] = tickerChars('13', '14');
    expect(tens?.key).toBe(again?.key);
  });

  it('treats a word as one place: "All" arrives rolling up, and leaving it rolls down', () => {
    expect(rolls('13', 'All')).toEqual(['All↑']);
    expect(rolls('All', '13')).toEqual(['1↓', '3↓']);
  });

  it('stays still when nothing changed', () => {
    expect(rolls('7', '7')).toEqual(['7']);
    expect(rolls('All', 'All')).toEqual(['All']);
  });
});
