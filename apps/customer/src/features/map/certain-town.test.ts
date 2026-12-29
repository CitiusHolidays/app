import { dayStops, type PlanStep } from '@/features/plan/day-plan';

import { keysOf, kilometres, type Names } from './place';
import { namesFrom, placesQuery } from './places-list';
import { aimed, searchKeys } from './search';
import { openingOf, placeOfDay, placesOf, tripToPlace } from './trip-map';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ hash: null }) } }));
jest.mock('expo-file-system', () => ({}));
jest.mock('@/assets/places.db', () => 1, { virtual: true });

type Rows = Parameters<typeof namesFrom>[0];
interface Row {
  country: string;
  lat: number;
  lng: number;
  name: string;
}
interface Sqlite {
  DatabaseSync: new (path: string, options: { readOnly: boolean }) => { prepare: (query: string) => { all: (...values: (number | string)[]) => unknown[] } };
}
const { DatabaseSync } = jest.requireActual<Sqlite>('node:sqlite');
const db = new DatabaseSync(`${process.cwd()}/assets/places.db`, { readOnly: true });
const find = (keys: readonly string[]): Names => namesFrom(keys.length ? (db.prepare(placesQuery(keys.length)).all(...keys) as Rows) : []);

const step = (index: number, text: string, title?: string): PlanStep => ({ date: 0, dayLabel: `Day ${index + 1}`, key: `day-${index + 1}-${index}`, state: 'upcoming', text, title });
/** The plan as the app reads it from its text: what each stop's button opens, by its line, and where each day is. */
function plan(destination: string, days: readonly (readonly string[])[], { hotels = '', os = 'ios', titles = [] as readonly string[] } = {}) {
  const steps = days.map((lines, index) => step(index, lines.join('\n'), titles[index]));
  const asked = tripToPlace(steps, destination, hotels);
  const places = placesOf(asked, steps, find(keysOf(asked)));
  const opens = steps.map(({ key, text }) => dayStops(text, key).map((stop) => ({ line: stop.place, open: openingOf(stop, places[stop.key], os), pin: places[stop.key] ?? null })));
  return { days: steps.map((one) => placeOfDay(one, places)?.name ?? null), opens };
}
const AGRA = { lat: 27.18, lng: 78.02 };

describe('the town a stop is in', () => {
  it('is the one its day names: the search says it and starts there', () => {
    const { days, opens } = plan('Rajasthan and Agra', [['Agra', 'Mehtab Bagh', 'Dinner at Peshawri'], ['Udaipur', 'City Palace']]);
    expect(opens[0]!.map(({ open }) => open?.query)).toEqual(['Agra', 'Mehtab Bagh, Agra', 'Peshawri, Agra']);
    for (const { open } of opens[0]!) expect(kilometres((open!.at ?? open!.near)!, AGRA)).toBeLessThan(6);
    expect(opens[1]![1]!.open?.query).toBe('City Palace, Udaipur, Rajasthan');
    expect(days).toEqual(['Agra', 'Udaipur']);
  });

  it('is where a journey of the day ends, out of the trip’s own town too', () => {
    const [[drive, fort]] = plan('Delhi', [['Drive to Agra', 'Visit Red Fort']]).opens as [ReturnType<typeof plan>['opens'][0]];
    expect(drive!.pin).toMatchObject({ name: 'Agra' });
    expect(fort!.open).toMatchObject({ query: 'Red Fort, Agra' });
    expect(kilometres(fort!.open!.near!, AGRA)).toBeLessThan(6);
  });

  it('is still its day’s when the notes say nothing of another place', () => {
    const [[town, , bagh]] = plan('Rajasthan and Agra', [['Agra. Carry warm clothes. Back at the hotel by 5 pm.', 'Taj Mahal. Shoes off, near Agra Fort.', 'Mehtab Bagh. Sunset over the river.']]).opens as [ReturnType<typeof plan>['opens'][0]];
    expect(town!.pin).toMatchObject({ name: 'Agra' });
    expect(bagh!.open?.query).toBe('Mehtab Bagh, Agra');
  });

  it('is the one its own line says, whatever its day does', () => {
    const [[palace, dinner]] = plan('Rajasthan', [['City Palace, Jaipur', 'Dinner at Zorblax, Ajmer', 'Pushkar']]).opens as [ReturnType<typeof plan>['opens'][0]];
    expect(palace!.open?.query).toBe('City Palace, Jaipur, Rajasthan');
    expect(dinner!.open?.query).toBe('Zorblax, Ajmer, Rajasthan');
  });

  it.each([
    ['a day that names two towns', 'Rajasthan', ['Jaipur', 'Ajmer', 'Quexley Bagh'], undefined],
    ['a town in a note', 'Rajasthan and Agra', ['Agra. Then drive to Mathura.', 'Quexley Bagh'], undefined],
    ['a town nobody knows in a note', 'Rajasthan and Agra', ['Agra. Then drive to Quexley.', 'Quexley Bagh'], undefined],
    ['a sight elsewhere in the note of a later stop', 'Rajasthan', ['Jaipur', 'Quexley Bagh', 'Dinner. On the way see Mehrangarh Fort.'], undefined],
    ['a town nobody knows in the day', 'Rajasthan', ['Jaipur', 'Quexley', 'Quexley Bagh'], undefined],
    ['before the journey there', 'Delhi', ['Quexley Bagh', 'Drive to Agra'], undefined],
    ['after a journey away', 'Rajasthan', ['Jaipur', 'Evening flight home', 'Quexley Bagh'], undefined],
    ['a day trip, with no word of when it ends', 'Rajasthan', ['Day trip to Ajmer', 'Quexley Bagh'], undefined],
    ['a title that travels, and no line that says when', 'Delhi and Agra', ['Quexley Bagh'], 'Drive to Agra'],
    ['a sight the list has by another town', 'India', ['Jaipur', 'Charminar', 'Quexley Bagh'], undefined],
    ['no town, in a trip to two', 'Delhi and Agra', ['Quexley Bagh'], undefined],
    ['a part of one of the trip’s towns', 'Dubai and Abu Dhabi', ['Jumeirah', 'Quexley Bagh'], undefined],
    ['a town that is only in a beach’s name', 'Bali', ['Dinner at Jimbaran beach', 'Quexley Bagh'], undefined],
    ['a name that several towns share', 'North India', ['Bilaspur', 'Quexley Bagh'], undefined],
  ])('is not certain: %s. An iPhone has no button, Android the words as they are written', (_, destination, lines, title) => {
    const last = (os: string) => plan(destination, [lines], { os, titles: title ? [title] : [] }).opens[0]!.find(({ line }) => line === 'Quexley Bagh')!.open;
    expect(last('ios')).toBeNull();
    expect(last('android')).toEqual({ query: 'Quexley Bagh' });
  });

  it('is certain for that same stop on a day that names one town and no more', () => {
    for (const destination of ['Rajasthan', 'India']) expect(plan(destination, [['Jaipur', 'Quexley Bagh']]).opens[0]![1]!.open?.query).toContain('Quexley Bagh, Jaipur');
  });

  it('is the trip’s own, when it goes to one and no line of it names another place', () => {
    const { days, opens } = plan('Jaipur', [['Arrive Jaipur', 'Check-in at Hotel Clarks Amer'], ['Amber Fort', 'Hawa Mahal'], ['City Palace', 'Quexley Bagh', 'Dinner at Zorblax', 'Evening flight home']], { hotels: 'Arrive in Jaipur\nHotel Clarks Amer, JLN Marg, Jaipur, Rajasthan 302017' });
    expect(days).toEqual(['Jaipur', 'Jaipur', 'Jaipur']);
    expect(opens[1]!.map(({ open }) => open)).toEqual(['Amber Fort, Jaipur', 'Hawa Mahal, Jaipur'].map((query) => ({ near: { lat: 26.915, lng: 75.82, reach: 20 }, query })));
    expect(opens[2]!.slice(0, 3).map(({ open }) => open?.query)).toEqual(['City Palace, Jaipur', 'Quexley Bagh, Jaipur', 'Zorblax, Jaipur']);
    // A street and a part of the town are no other place.
    expect(plan('Mumbai', [['Marine Drive', 'Colaba'], ['Haji Ali Dargah']]).opens[1]![0]!.open?.query).toBe('Haji Ali Dargah, Mumbai');
    expect(plan('Baku, Azerbaijan', [['Flame Towers']]).days).toEqual(['Baku']);
  });

  it.each([
    ['a journey', 'Jaipur', ['Drive to Ajmer'], ''],
    ['a journey to where nobody knows', 'Jaipur', ['Drive to Quexley'], ''],
    ['a trip to a place nobody knows', 'Jaipur', ['Day trip to Quexley Lake'], ''],
    ['a town by its bare name', 'Mumbai', ['Shirdi'], ''],
    ['a name nobody knows, alone', 'Jaipur', ['Quexley'], ''],
    ['a town that is a common word', 'Istanbul', ['Van'], ''],
    ['another emirate', 'Dubai', ['Al Ain'], ''],
    ['a sight that stands elsewhere', 'Jaipur', ['Taj Mahal'], ''],
    ['a state', 'Jaipur', ['Flight to Kerala'], ''],
    ['a note', 'Jaipur', ['Hotel lobby. Lunch first. Then drive to Pushkar.'], ''],
    ['a hotel in another town', 'Jaipur', ['Breakfast'], 'Arrive in Udaipur'],
    ['a hotel in a town nobody knows', 'Jaipur', ['Breakfast'], 'Arrive in Quexley'],
    ['a name that is a town elsewhere too', 'Delhi', ['Radisson Blu, Dwarka'], ''],
  ])('is not the trip’s own as soon as the plan leaves it, on any day: %s', (_, destination, lines, hotels) => {
    const { days, opens } = plan(destination, [['Quexley Bagh'], lines], { hotels });
    expect(opens[0]![0]!.open).toBeNull();
    expect(days[0]).toBeNull();
    for (const { open } of opens[1]!) if (open?.near) expect(kilometres(open.near, { lat: 22.24, lng: 68.97 })).toBeGreaterThan(300);
  });

  it.each(['India', 'Rajasthan', 'Goa', 'Jaipur and Udaipur', 'Jaipur and Quexley', 'Rajasthan: Jaipur', 'Bilaspur', 'Aurangabad', 'Gujrat', 'USA', 'Annual offsite'])('is not the trip’s own when that is no single certain town: %s', (destination) => {
    expect(plan(destination, [['Quexley Bagh']]).opens[0]![0]!.open).toBeNull();
  });

  it('is never another day’s', () => {
    expect(plan('Rajasthan and Agra', [['Agra'], ['Mehtab Bagh'], ['Agra']]).opens[1]![0]!.open).toBeNull();
  });

  it('has no pin for a sight, a beach or an airport, and none for a thing the list took for a town', () => {
    const lines = ['Taj Mahal', 'Agra Fort', 'Palolem Beach', 'Bondi Beach', 'Brandenburg Gate', 'Ephesus', 'Troy', 'Indira Gandhi International Airport'];
    for (const line of lines) for (const destination of ['Delhi, Agra, Jaipur', 'Goa', 'Australia', 'Germany', 'Turkey', 'India']) expect(plan(destination, [[line]]).opens[0]![0]!.pin).toBeNull();
  });

  it('gives a day of sights the town its lines or its title name, and else none', () => {
    expect(plan('Rajasthan', [['Amber Fort, Jaipur', 'Hawa Mahal, Jaipur'], ['Hawa Mahal'], ['Hawa Mahal', 'Amber Fort']], { titles: ['', '', 'Jaipur'] }).days).toEqual(['Jaipur', null, 'Jaipur']);
  });

  it('tells two towns of one name apart by a state or a town near by, and by nothing else', () => {
    const named = (...lines: string[]) => plan('North India', [lines]).opens[0]!.find(({ line }) => line.includes('Srinagar'))!.pin;
    expect(named('Srinagar')).toBeNull();
    expect(named('Srinagar, Uttarakhand')!.lat).toBeCloseTo(30.22, 1);
    expect(named('Srinagar', 'Gulmarg')!.lat).toBeCloseTo(34.09, 1);
    expect(named('Rishikesh', 'Fly to Srinagar')).toBeNull();
  });
});

/** The same draws every run. */
function draws(seed: number) {
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
  return <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
}

describe('any trip', () => {
  const of = draws(404);
  const real = (row: Row) => ({ ...row, lat: row.lat / 1e4, lng: row.lng / 1e4 });
  const known = (country: string) => (db.prepare('SELECT * FROM place WHERE kind = 1 AND rank >= 60 AND country = ? ORDER BY rank DESC LIMIT 40').all(country) as Row[]).map(real);
  const COUNTRIES = [['India', 'IN'], ['Japan', 'JP'], ['Italy', 'IT'], ['Thailand', 'TH'], ['Spain', 'ES'], ['United Kingdom', 'GB'], ['Turkey', 'TR'], ['Vietnam', 'VN']] as const;
  const TOWNS = new Map(COUNTRIES.map(([name, code]) => [name, known(code)]));
  // Whole names, of small words and common ones; none is a place that all the world knows by one town.
  const NAMES = ['City Palace', 'Gardens by the Bay', 'Museum of Islamic Art', 'The Ridge', 'Night Safari', 'Tea Museum', 'Mehtab Bagh', 'Basilica of the Holy Name', 'Old Town Hall', 'Hotel Quexley Grand', 'High Street Market', 'Kuta Beach'];
  const BEFORE = ['', 'Visit ', 'Lunch at ', 'Evening at ', 'Dinner at '];

  it('opens every stop in the town its day is in, with every word of its name, or on an iPhone not at all', () => {
    const wrong: string[] = [];
    const count = { certain: 0, lost: 0, none: 0, stays: 0 };
    for (let turn = 0; turn < 700; turn += 1) {
      const [country] = of(COUNTRIES);
      const [town, other] = [of(TOWNS.get(country)!), of(TOWNS.get(country)!)];
      if (kilometres(town, other) < 30) continue;
      const name = of(NAMES);
      const stop = `${of(BEFORE)}${name}`;
      const [day, isThere] = of([
        [[town.name, stop], true],
        [[`Drive to ${town.name}`, stop], true],
        [[`Arrive in ${town.name}`, stop, 'Evening flight home'], true],
        [[town.name, other.name, stop], false],
        [[`Drive from ${other.name} to ${town.name}`, stop], false],
        [[town.name, 'Quexley', stop], false],
        [[`${town.name}. Then drive to ${other.name}.`, stop], false],
        [[town.name, stop, 'Breakfast. Then drive to Quexley.'], false],
        [[`${town.name}. Carry warm clothes.`, stop], true],
        [[stop, `Drive to ${town.name}`], false],
        [[town.name, 'Evening train', stop], false],
        [[stop], false],
      ] as const);
      const stays = of([true, false]);
      const destination = stays ? town.name : of([town.name, `${town.name} and ${other.name}`, country, `${country}: ${town.name}, ${other.name}`]);
      const days = stays ? [[`Arrive in ${town.name}`], [stop, 'Breakfast'], ['Old Town walk']] : [[other.name], day, [town.name]];
      const { open } = plan(destination, days).opens[1]!.find(({ line }) => line === stop)!;
      const said = `${destination} | ${days.map((lines) => lines.join('; ')).join(' / ')} → ${JSON.stringify(open)}`;
      if (!open) {
        count[isThere || stays ? 'lost' : 'none'] += 1;
      } else {
        count.certain += 1;
        if (stays) count.stays += 1;
        if ((!isThere && !stays) || kilometres((open.at ?? open.near)!, town) > 13) wrong.push(said);
        if (!open.query.includes(name)) wrong.push(`${said} has not the whole name`);
      }
      const words = plan(destination, days, { os: 'android' }).opens[1]!.find(({ line }) => line === stop)!.open;
      if (!words?.query.startsWith(name) || (!open && words.query !== name)) wrong.push(`${said} on Android: ${words?.query}`);
    }
    expect(wrong).toEqual([]);
    expect(count.certain).toBeGreaterThan(100);
    expect(count.none).toBeGreaterThan(120);
    expect(count.stays).toBeGreaterThan(80);
  });

  it('pins no name that several towns of its country share', () => {
    const pinned: string[] = [];
    let tried = 0;
    for (const [country, code] of COUNTRIES) {
      const all = (db.prepare("SELECT p.* FROM place p JOIN name n ON n.place = p.id AND n.name = '' WHERE p.kind IN (1, 4) AND p.rank >= 12 AND p.country = ? ORDER BY p.rank DESC").all(code) as Row[]).map(real);
      const same = new Map<string, Row[]>();
      for (const row of all) same.set(row.name, [...(same.get(row.name) ?? []), row]);
      for (const [name, rows] of [...same].filter(([, some]) => some.some((row) => kilometres(row, some[0]!) > 25)).slice(0, 40)) {
        tried += 1;
        for (const words of [name, `Drive to ${name}`]) if (plan(country, [[words]]).opens[0]![0]!.pin) pinned.push(`${country}: ${words} (${rows.length})`);
      }
    }
    expect(tried).toBeGreaterThan(60);
    expect(pinned).toEqual([]);
  });

  it('starts no search outside the trip for a part of its own town that is a town elsewhere, without its state or country', () => {
    // Parts of the first town of each trip, and far off towns by the same name.
    const PARTS: readonly (readonly [destination: string, part: string, at: { lat: number; lng: number }])[] = [
      ['Delhi', 'Dwarka', { lat: 28.63, lng: 77.22 }], ['Delhi, Agra, Jaipur', 'Dwarka', { lat: 28.63, lng: 77.22 }], ['Delhi', 'Rohini', { lat: 28.63, lng: 77.22 }], ['Madrid', 'Salamanca', { lat: 40.42, lng: -3.7 }], ['London', 'Richmond', { lat: 51.5, lng: -0.12 }],
      ['London', 'Chelsea', { lat: 51.5, lng: -0.12 }], ['England', 'Boston', { lat: 52.98, lng: -0.03 }], ['Mumbai', 'Santa Cruz', { lat: 18.92, lng: 72.83 }], ['Bangkok', 'Victoria', { lat: 13.75, lng: 100.5 }], ['Rome', 'Prati', { lat: 41.89, lng: 12.48 }], ['Paris', 'Vienna', { lat: 48.86, lng: 2.35 }], ['Sydney', 'Newcastle', { lat: -33.87, lng: 151.2 }],
    ];
    const outside: string[] = [];
    for (const [destination, part, at] of PARTS) {
      for (const said of [[part], [null, `12 Main Road, ${part}`], []]) {
        const sought = { destination, query: said.length ? 'Radisson Blu' : `Radisson Blu, ${part}`, said };
        const { near } = aimed(sought, find(searchKeys(sought)));
        if (near && kilometres(near, at) > 260) outside.push(`${destination}: ${JSON.stringify(sought)} → ${near.lat},${near.lng}`);
      }
      const day = plan(destination, [[`Hotel check-in, ${part}`, 'Mehtab Bagh']]);
      for (const { line, open } of day.opens[0]!) if (open && kilometres((open.at ?? open.near)!, at) > 260) outside.push(`${destination}: ${line} → ${open.query}`);
    }
    expect(outside).toEqual([]);
  });
});
