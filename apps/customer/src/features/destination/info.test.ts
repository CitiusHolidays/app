import type { DestinationInfo, DestinationSection } from '@citius/backend/customer';

import { cardTopics, chipOrder, dialled, infoToShow, sectionIcon, sectionKeys, shownSections } from './info';
import { sectionAt } from './use-section-jump';

const section = (kind: string, more: Partial<DestinationSection> = {}): DestinationSection => ({ body: 'Words.', kind, title: kind, ...more });
const info = (sections: DestinationSection[], more: Partial<DestinationInfo> = {}): DestinationInfo => ({ intro: '', sections, title: 'Japan', tripNote: null, updatedAt: 0, ...more });

describe('what to dial', () => {
  it.each([
    ['110', '110'],
    ['+81 (3) 3501-0110', '+81335010110'],
    ['(110)', '110'],
    ['+81 3 1234 5678', '+81312345678'],
    ['01 42 34 56 78', '0142345678'],
    ['1800 11 22 33', '1800112233'],
    // A country code says it is one number, however its groups look.
    ['+100 200 300', '+100200300'],
  ])('cleans %s', (value, number) => {
    expect(dialled(value)).toBe(number);
  });

  it.each(['', '1', '+', '110 or 119', 'Dial 110', '110, 119', '11+0', '110/119', '110\n119', '01 42 34\n56 78'])('never makes a number out of "%s"', (value) => {
    expect(dialled(value)).toBeNull();
  });
});

describe('a number as offices write it', () => {
  it.each([
    ['+81 (0)3 3833 0111', '+81338330111'],
    ['+44(0)20 7946 0000', '+442079460000'],
    ['+1 (212) 555-0100', '+12125550100'],
    ['+91.194.250.0001', '+911942500001'],
    ['+39 06 6982 0000', '+390669820000'],
    ['+39 (06) 6982 0000', '+390669820000'],
    ['(0194) 250 0001', '01942500001'],
    ['0(194) 250 0001', '01942500001'],
    ['+91 98200 00000 (WhatsApp)', '+919820000000'],
    ['000', '000'],
  ])('dials %s', (value, number) => {
    expect(dialled(value)).toBe(number);
  });

  it.each([
    // An extension, in any form.
    '+91 194 000 0001 (24)', '0194 250 0001 (24)', '+91 194 250 0001 ext. 24', '+91 194 250 0001 x24', '0194 250 0001 24', '+91 194 250 0001 245',
    // Two numbers, or a range of them.
    '0194 250 0001/2', '+91 194 250 0001 / +91 194 250 0002', '+91 194 250 0001 +91 194 250 0002', '0194-2500001-05', '2500001 - 2500002', '250 0001 250 0002',
    // An area code with its own zero: Japan and India leave it out, Italy does not, so it is not guessed.
    '+81 (03) 3501-0110', '+91 (0194) 250 0001', '+91 0194 250 0001', '+39 (0)6 6982 0000',
    // From abroad in one country, an ordinary number in another.
    '0081 3 3833 0111', '0088-22-1234',
    '1-800-FLOWERS', '+91 194 250 0001 (fax)', '+91 (194', '+91', '+81 3 (3833) 0111',
  ])('has no guess at %s', (value) => {
    expect(dialled(value)).toBeNull();
  });

  it('is right or refused in every way of writing one, over many countries', () => {
    // The same numbers every run.
    let state = 7;
    const next = (below: number) => (state = (state * 48271) % 2147483647) % below;
    const digits = (length: number) => Array.from({ length }, (_, index) => (index ? next(10) : 1 + next(9))).join('');
    const countries = [['1', 3, 7], ['91', 3, 7], ['91', 2, 8], ['81', 1, 8], ['44', 2, 8], ['33', 1, 8], ['971', 1, 7], ['977', 1, 7], ['975', 1, 6], ['66', 1, 7]] as const;
    let [right, refused] = [0, 0];
    for (let run = 0; run < 4000; run += 1) {
      const [country, areaLength, length] = countries[next(countries.length)]!;
      const [area, own] = [digits(areaLength), digits(length)];
      const gap = [' ', '-', '.', '\u00a0', '\u2013'][next(5)]!;
      const half = own.slice(0, -4) + gap + own.slice(-4);
      const abroad = `+${country}${area}${own}`;
      const extension = digits(1 + next(4));
      const written: [string, string][] = [
        [`+${country}${gap}${area}${gap}${half}`, abroad],
        [`+${country} (${area}) ${half}`, abroad],
        [`(0${area}) ${half}`, `0${area}${own}`],
        [`0${area}${gap}${half}`, `0${area}${own}`],
        ...(country === '1' ? [] : [[`+${country} (0)${area} ${half}`, abroad], [`+${country}(0) ${area}${gap}${half}`, abroad]] as [string, string][]),
      ];
      for (const [value, number] of written) {
        expect([value, dialled(value)]).toEqual([value, number]);
        right += 1;
        for (const more of [` (${extension})`, ` ext ${extension}`, `x${extension}`, `/${extension}`, `, ${half}`, ` ${value}`, `\n${half}`]) {
          expect([value + more, dialled(value + more)]).toEqual([value + more, null]);
          refused += 1;
        }
      }
      if (country !== '1') expect([area, dialled(`+${country} (0${area}) ${half}`)]).toEqual([area, null]);
    }
    expect(right).toBeGreaterThan(10_000);
    expect(refused).toBeGreaterThan(70_000);
  });
});

describe('two numbers in one value', () => {
  it.each(['100-112', '100 101', '112 (24)', '100 101 102', ' 1-1-2 ', '(100) (101)'])('are never dialled as one: %s', (value) => {
    expect(dialled(value)).toBeNull();
  });
});

describe('the sections', () => {
  it('keeps one with an empty body when it has places or rows, and drops one with nothing', () => {
    const places = section('places', { body: '', places: [{ mapQuery: 'Kyoto Station', name: 'Kyoto Station' }] });
    const words = section('usefulWords', { body: ' ', rows: [{ label: 'Hello', value: 'Konnichiwa' }] });
    expect(shownSections(info([places, section('money', { body: ' ' }), words, section('food', { body: '', places: [], rows: [] })]))).toEqual([places, words]);
  });

  it('puts the emergency chip first and leaves the others in order', () => {
    expect(chipOrder([section('money'), section('food'), section('emergencyNumbers'), section('places')])).toEqual([2, 0, 1, 3]);
    expect(chipOrder([section('money'), section('food')])).toEqual([0, 1]);
  });

  it('gives each a key of its own, and keeps it when another comes or goes', () => {
    const [weather, tips, food] = [section('weather'), section('tips'), section('food')];
    const twice = sectionKeys([tips, tips, food]);
    expect(new Set(twice).size).toBe(3);
    expect(sectionKeys([weather, food])[1]).toBe(twice[2]);
  });

  it('draws a kind it does not know with a plain icon', () => {
    expect(sectionIcon('weather')).toEqual({ ios: 'info.circle', md: 'info' });
    expect(sectionIcon('constructor')).toEqual({ ios: 'info.circle', md: 'info' });
  });

  it("names up to five on the card, the ones a traveller asks about first, in the page's order", () => {
    const all = ['gettingAround', 'money', 'food', 'dressAndCustoms', 'plugsAndPhone', 'usefulWords', 'emergencyNumbers', 'places'].map((kind) => section(kind));
    expect(cardTopics(info(all))).toEqual(['gettingAround', 'money', 'food', 'usefulWords', 'emergencyNumbers'].map((kind) => `about.topic.${kind}`));
    expect(cardTopics(info([section('places'), section('weather'), section('money')]))).toEqual(['about.topic.places', 'about.topic.money']);
  });
});

it('has nothing to show when the field is missing or holds no words', () => {
  expect(infoToShow(undefined)).toBeNull();
  expect(infoToShow(info([section('money', { body: '' })]))).toBeNull();
  expect(infoToShow(info([], { tripNote: 'Bring gloves.' }))).not.toBeNull();
});

it('reads the last section that has come up near the bars', () => {
  // Long enough for every section to come up.
  const page = { content: 6000, view: 800 };
  const tops = [600, 900, 1200];
  expect(sectionAt(0, tops, 186, page)).toBeNull();
  expect(sectionAt(600 - 186 - 10, tops, 186, page)).toBe(0);
  expect(sectionAt(900 - 186 - 10, tops, 186, page)).toBe(1);
  expect(sectionAt(5000, tops, 186, page)).toBe(2);
  expect(sectionAt(5000, [600, null], 186, page)).toBe(0);
});

describe("the page's last sections, too low to come up to the bars", () => {
  // As on the Japan page: useful words, then emergency numbers and places at the foot.
  const tops = [660, 830, 1010, 1190, 1350, 1510, 1800, 2060];
  const content = 2330;
  // A small Android phone, an iPhone and a tall phone; at large text only the bar covers the top.
  const phones = [
    { bars: 160, view: 640 },
    { bars: 186, view: 874 },
    { bars: 186, view: 1000 },
    { bars: 122, view: 874 },
  ];
  const steps = (end: number) => Array.from({ length: Math.floor(end) + 1 }, (_, y) => y);

  it.each(phones)('each have their turn, in view, and the last is lit at the end: %j', ({ bars, view }) => {
    const end = content - view;
    const read = (y: number) => sectionAt(y, tops, bars, { content, view });
    expect(read(end)).toBe(7);
    // One after another on the way down, so the same ones in turn on the way up.
    const seen = steps(end).map(read);
    expect([...new Set(seen)]).toEqual([null, 0, 1, 2, 3, 4, 5, 6, 7]);
    expect(seen).toEqual([...seen].sort((a, b) => (a ?? -1) - (b ?? -1)));
    for (const y of steps(end)) {
      const at = read(y);
      if (at !== null) expect(tops[at]! - y).toBeLessThan(view);
    }
  });

  it('change nothing for a section that does come up', () => {
    const page = { content, view: 874 };
    for (const [index, top] of tops.entries()) {
      const jumped = top - 186 - 10;
      if (jumped <= content - 874) expect(sectionAt(jumped, tops, 186, page)).toBe(index);
    }
  });

  it('light nothing by themselves on a page that does not scroll', () => {
    expect(sectionAt(0, [500, 650], 186, { content: 800, view: 874 })).toBeNull();
    expect(sectionAt(0, [200, 650], 186, { content: 800, view: 874 })).toBe(0);
  });
});
