import type { DestinationInfo, DestinationSection } from '@citius/backend/customer';

import { createI18n } from '@/i18n/create-i18n';
import { languageFor } from '@/i18n/languages';

import { cardTopics, chipOrder, infoToShow, sectionIcon, sectionKeys, shownSections, sectionTitle } from './info';
import { sectionAt } from './use-section-jump';

const words = (code: 'en' | 'hi') => createI18n(languageFor(code)!).t;
const section = (kind: string, more: Partial<DestinationSection> = {}): DestinationSection => ({ body: 'Words.', kind, title: kind, ...more });
const info = (sections: DestinationSection[], more: Partial<DestinationInfo> = {}): DestinationInfo => ({ intro: '', sections, title: 'Japan', tripNote: null, updatedAt: 0, ...more });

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

describe("a section's heading", () => {
  it("is the app's own word where the server's stands, in the traveller's language", () => {
    expect(sectionTitle(words('hi'), section('money', { title: 'Money' }))).toBe('पैसे');
    expect(sectionTitle(words('hi'), section('emergencyNumbers', { title: 'Emergency numbers' }))).toBe('इमरजेंसी नंबर');
    expect(sectionTitle(words('en'), section('gettingAround', { title: 'Getting around' }))).toBe('Getting around');
  });

  it('stays as the office typed it, and for a kind this build does not know', () => {
    expect(sectionTitle(words('hi'), section('money', { title: 'Yen and cards' }))).toBe('Yen and cards');
    expect(sectionTitle(words('hi'), section('weather', { title: 'Weather' }))).toBe('Weather');
  });
});
