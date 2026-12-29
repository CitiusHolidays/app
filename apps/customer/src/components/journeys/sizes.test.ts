import { GLASS } from './window-art';
import { lineCount, lineWidth } from './name-width';
import { shadeUp, viewHeight } from './shade';
import { daysThatFit, firstLarge, nameSize, nextNameSize, windowDraws, windowSizes, wordsAt, wordsOpacity } from './sizes';

describe('the size of the windows', () => {
  it('is the drawn one on a 402 point phone, and never larger', () => {
    expect(windowSizes({ height: 874, large: false, width: 402 })).toMatchObject({ height: 490, nextNamed: true, pitch: 290, unit: 7 });
    expect(windowSizes({ height: 932, large: false, width: 440 }).unit).toBe(7);
  });

  it('keeps the next trip in sight on a narrow phone', () => {
    const { nextNamed, pitch } = windowSizes({ height: 780, large: false, width: 360 });
    expect(nextNamed).toBe(true);
    expect(360 - pitch).toBeGreaterThanOrEqual(111);
  });

  it('is smaller on a short phone and at large text, with no name under the next window', () => {
    expect(windowSizes({ height: 667, large: false, width: 375 })).toMatchObject({ nextNamed: false, unit: 5 });
    expect(windowSizes({ height: 874, large: true, width: 402 })).toMatchObject({ nextNamed: false, unit: 4.8 });
  });
});

describe('which windows are drawn', () => {
  it('has two large ones wherever the row stands, with the front one always among them', () => {
    for (let at = 0; at <= 4; at += 0.05) {
      const first = firstLarge(at);
      const large = [0, 1, 2, 3, 4, 5].filter((index) => windowDraws(index, first, first) === 'large');
      expect(large).toHaveLength(2);
      expect(large).toContain(Math.round(at));
    }
  });

  it('draws every window that touches the screen, at least in small', () => {
    const { pitch, unit } = windowSizes({ height: 874, large: false, width: 402 });
    for (let at = 0; at <= 3; at += 0.05) {
      for (let index = 0; index <= 5; index += 1) {
        const left = index * pitch - at * pitch;
        const touches = left + 48 * unit > 0 && left < 402;
        if (touches) expect(windowDraws(index, firstLarge(at), Math.max(...[0, 1, 2, 3].filter((been) => been <= at + 0.14)))).not.toBeNull();
      }
    }
  });

  it('keeps every window it has drawn, in small, and draws none too far ahead', () => {
    const draws = (first: number, furthest: number) => [0, 1, 2, 3, 4, 5, 6].map((index) => windowDraws(index, first, furthest));
    expect(draws(0, 0)).toEqual(['large', 'large', 'small', null, null, null, null]);
    expect(draws(3, 3)).toEqual(['small', 'small', 'small', 'large', 'large', 'small', null]);
    expect(draws(0, 3)).toEqual(['large', 'large', 'small', 'small', 'small', 'small', null]);
  });

  it('gives touches only to words that show', () => {
    for (let at = -0.3; at <= 3; at += 0.05) {
      const touched = wordsAt(at);
      for (const index of [0, 1, 2, 3]) if (index === touched) expect(wordsOpacity(at - index)).toBeGreaterThan(0);
      if (touched === -1) for (const index of [0, 1, 2, 3]) expect(wordsOpacity(at - index)).toBe(0);
    }
    expect([0, 1, 2].map(wordsAt)).toEqual([0, 1, 2]);
  });

  it('never shows the words of two trips over each other', () => {
    for (let at = 0; at <= 1; at += 0.05) expect(Math.min(wordsOpacity(at), wordsOpacity(at - 1))).toBe(0);
  });
});

describe("a place's name", () => {
  it('stands at 48 on one line, then takes two lines as large as they fit', () => {
    expect(nameSize('Kashmir', 362, 1, 38)).toEqual({ lines: 1, size: 48 });
    expect(nameSize('Amalfi Coast, Positano and Santorini', 362, 1)).toEqual({ lines: 2, size: 39 });
    expect(nameSize('Thiruvananthapuram and the Kerala Backwaters', 320, 1).size).toBeLessThan(40);
  });

  it('never breaks a word it could have kept whole, at any text size', () => {
    for (const name of ['Rishikesh', 'Thiruvananthapuram', 'Visakhapatnam and Araku']) {
      for (const scale of [1, 1.4, 3.1]) {
        const { size } = nameSize(name, 320, scale);
        const longest = Math.max(...name.split(' ').map(lineWidth));
        expect(longest * size * Math.min(scale, 1.4)).toBeLessThanOrEqual(320);
      }
    }
  });

  it('counts a Hindi name by its letters, not the marks over them', () => {
    expect(lineWidth('जापान')).toBeLessThan(lineWidth('जजजजज'));
    expect(lineCount('कश्मीर', 362 / 48)).toBe(1);
  });

  it('shrinks a little under the next window before it is shortened', () => {
    expect(nextNameSize('Japan', 86, 1)).toBe(27);
    expect(nextNameSize('Rishikesh', 86, 1)).toBeLessThan(27);
    expect(nextNameSize('Amalfi Coast, Positano and Santorini', 86, 1)).toBe(20);
  });
});

describe('the shade', () => {
  const countdown = (days: number) => shadeUp({ phase: 'upcoming', timing: { days, kind: 'countdown' } });
  it('lifts day by day over the last fifteen, is up during the trip and half down after it', () => {
    expect([65, 15, 12, 3].map(countdown)).toEqual([0, 0, 3 / 15, 12 / 15]);
    expect(countdown(0)).toBe(0.95);
    expect(shadeUp({ phase: 'ongoing', timing: { day: 3, kind: 'progress', total: 8 } })).toBe(0.95);
    expect(shadeUp({ phase: 'past', timing: { kind: 'done' } })).toBe(0.5);
    expect(shadeUp({ phase: 'upcoming', timing: { kind: 'unknown' } })).toBe(0);
  });

  it("leaves the photo's focus in what shows under it, and always fills the glass", () => {
    const photo = (y: number) => ({ focus: { x: 0.5, y }, height: 1536, path: '/a', placeholder: 'x', width: 1024 });
    // Under a shade half down the glass shows from 25.95 units on.
    expect(0.47 * viewHeight(photo(0.47), 0.5)).toBeGreaterThan(25.95);
    for (const y of [0, 0.3, 0.77, 1]) for (const up of [0.1, 0.5, 0.95]) expect(viewHeight(photo(y), up)).toBeGreaterThanOrEqual(GLASS.height);
    expect(viewHeight(photo(0.77), 0.95)).toBe(GLASS.height);
    expect(viewHeight(null, 0.95)).toBeLessThan(GLASS.height * 1.1);
  });
});

it('counts the days that fit beside the words', () => {
  expect(daysThatFit(92)).toBe(8);
  expect(daysThatFit(91)).toBe(7);
});
