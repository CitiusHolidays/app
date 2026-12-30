import { Platform } from 'react-native';

import { dayStops, type PlanStep } from '@/features/plan/day-plan';

import { keysOf, kilometres, type Names } from './place';
import { namesFrom, placesQuery } from './places-list';
import { aimed, searchKeys } from './search';
import { openingOf, placeOfDay, placesOf, townSaid, tripToPlace } from './trip-map';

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
function plan(destination: string, days: readonly (readonly string[])[], { hotels = '', titles = [] as readonly string[] } = {}) {
  const steps = days.map((lines, index) => step(index, lines.join('\n'), titles[index]));
  const asked = tripToPlace(steps, destination, hotels);
  const places = placesOf(asked, steps, find(keysOf(asked)));
  const opens = steps.map(({ key, text }) => dayStops(text, key).map((stop) => ({ line: stop.place, open: openingOf(stop, townSaid(stop, places)), pin: places[stop.key] ?? null })));
  return { days: steps.map((one) => placeOfDay(one, places)?.name ?? null), opens };
}
const tripDay = (destination: string, lines: readonly string[]) => plan(destination, [lines]).days[0];
/** The hotel of a trip, in the city that is written of it. */
const sought = (destination: string, city: string) => {
  const hotel = { destination, query: 'Hotel Quexley', said: [city] };
  return aimed(hotel, find(searchKeys(hotel)));
};

describe.each(['ios', 'android'] as const)('a stop’s Map button on %s', (os) => {
  const before = Platform.OS;
  beforeAll(() => {
    Platform.OS = os;
  });
  afterAll(() => {
    Platform.OS = before;
  });
  const button = (destination: string, day: readonly string[], stop: string) => plan(destination, [day]).opens[0]!.find(({ line }) => line === stop)!.open;

  it('is not there for a stop that only its day has a town for', () => {
    expect(button('Rajasthan', ['Jaipur', 'Jantar Mantar'], 'Jantar Mantar')).toBeNull();
    expect(button('Rajasthan and Agra', ['Agra', 'Dinner at Peshawri'], 'Dinner at Peshawri')).toBeNull();
  });

  it('starts in the town that the stop itself names', () => {
    expect(button('Rajasthan', ['Jaipur', 'Jantar Mantar, Jaipur'], 'Jantar Mantar, Jaipur')).toEqual({ near: { lat: 26.915, lng: 75.82, reach: 20 }, query: 'Jantar Mantar, Jaipur, Rajasthan' });
    expect(button('Rajasthan', ['Jaipur'], 'Jaipur')).toMatchObject({ at: { lat: 26.915, lng: 75.82 }, query: 'Jaipur' });
  });
});

describe('the town a stop is in', () => {
  it('is never the day’s, the title’s or the trip’s, and it has no button', () => {
    const cases = [
      ['Rajasthan and Agra', [['Agra', 'Mehtab Bagh', 'Dinner at Peshawri']], ''],
      ['Delhi', [['Drive to Agra', 'Visit Red Fort']], ''],
      ['Agra', [['Arrive Agra', 'Mehtab Bagh']], 'Arrive in Agra'],
      ['Uttarakhand', [['Haridwar', 'Laxman Jhula']], ''],
      ['Rajasthan', [['Pushkar', 'Brahma Temple', 'Ajmer', 'Dargah Sharif']], ''],
      ['India', [['Hawa Mahal']], ''],
    ] as const;
    for (const [destination, days, hotels] of cases) {
      for (const { line, open } of plan(destination, days, { hotels, titles: ['Agra'] }).opens[0]!) {
        if (!/^(?:Agra|Drive|Arrive|Haridwar|Pushkar|Ajmer)/.test(line)) expect([line, open]).toEqual([line, null]);
      }
    }
  });

  it('is on the map where another place on the list wrongly had its name', () => {
    expect(['Ajmer', 'Patiala', 'Can Tho'].map((town, index) => tripDay(['Rajasthan', 'Punjab', 'Vietnam'][index]!, [`Drive to ${town}`]))).toEqual(['Ajmer', 'Patiāla', 'Cần Thơ']);
  });

  it('is the one its own line says, or its own name', () => {
    const sent = (destination: string, line: string) => plan(destination, [['Jodhpur', line]]).opens[0]![1]!.open;
    expect(sent('Rajasthan', 'City Palace, Jaipur')?.query).toBe('City Palace, Jaipur, Rajasthan');
    expect(sent('Rajasthan', 'Dinner at Zorblax, Jaipur')?.query).toBe('Zorblax, Jaipur, Rajasthan');
    expect(sent('Karnataka', 'Mysore Zoo')).toMatchObject({ near: { lat: 12.3086 }, query: 'Mysore Zoo, Karnataka' });
    // A house called after a town may stand anywhere, and so may a sight of a name that two towns have.
    for (const line of ['Bikaner Sweets', 'Hotel Agra Palace', 'Hotel Shimla', 'Radisson Blu Dwarka']) expect(sent('India', line)).toBeNull();
    expect(sent('Japan', 'Kasuga Shrine')).toBeNull();
  });

  it('is none when its own words name two towns', () => {
    for (const line of ['Radisson Blu, Dwarka, New Delhi', 'Hotel, Jaipur, Jodhpur']) expect(plan('India', [[line]]).opens[0]![0]!.open).toBeNull();
  });

  it('is never another day’s', () => {
    expect(plan('Rajasthan and Agra', [['Agra'], ['Mehtab Bagh'], ['Agra']]).opens[1]![0]!.open).toBeNull();
  });

  it('has no pin for a sight, a beach or an airport, and none for a thing the list took for a town', () => {
    const lines = ['Taj Mahal', 'Agra Fort', 'Mysore Zoo', 'Palolem Beach', 'Bondi Beach', 'Brandenburg Gate', 'Ephesus', 'Troy', 'Indira Gandhi International Airport'];
    for (const line of lines) for (const destination of ['Delhi, Agra, Jaipur', 'Goa', 'Australia', 'Germany', 'Turkey', 'India']) expect(plan(destination, [[line]]).opens[0]![0]!.pin).toBeNull();
  });

  it('gives a day of sights the town its lines or its title name, and else none', () => {
    expect(plan('Rajasthan', [['Amber Fort, Jaipur', 'Hawa Mahal, Jaipur'], ['Hawa Mahal'], ['Hawa Mahal', 'Amber Fort']], { titles: ['', '', 'Jaipur'] }).days).toEqual(['Jaipur', null, 'Jaipur']);
  });

  it('gives a day the trip’s one town for its panel, until a line, a note or a hotel leaves it', () => {
    const day = (destination: string, second: string, hotels = '') => plan(destination, [['Quexley Bagh'], [second]], { hotels }).days[0];
    expect(day('Jaipur', 'Hawa Mahal')).toBe('Jaipur');
    expect(day('Baku, Azerbaijan', 'Flame Towers')).toBe('Baku');
    expect(day('Mumbai', 'Marine Drive')).toBe('Mumbai');
    for (const line of ['Drive to Ajmer', 'Drive to Quexley', 'Day trip to Quexley Lake', 'Quexley', 'Taj Mahal', 'Flight to Kerala', 'Hotel lobby. Lunch first. Then drive to Pushkar.']) expect(day('Jaipur', line)).toBeNull();
    for (const [destination, line] of [['Mumbai', 'Shirdi'], ['Istanbul', 'Van'], ['Dubai', 'Al Ain'], ['Delhi', 'Radisson Blu, Dwarka']] as const) expect(day(destination, line)).toBeNull();
    for (const hotels of ['Arrive in Udaipur', 'Arrive in Quexley']) expect(day('Jaipur', 'Breakfast', hotels)).toBeNull();
    for (const destination of ['India', 'Rajasthan', 'Goa', 'Jaipur and Udaipur', 'Jaipur and Quexley', 'Rajasthan: Jaipur', 'Bilaspur', 'Aurangabad', 'Gujrat', 'USA', 'Annual offsite']) expect(day(destination, 'Breakfast')).toBeNull();
  });

  it('gives a day the town its lines name, and none when a note names another', () => {
    const day = (...lines: string[]) => tripDay('Rajasthan and Agra', lines);
    expect(day('Lunch', 'Hotel check-in, Agra')).toBe('Agra');
    expect(day('Lunch. Carry warm clothes.', 'Hotel check-in, Agra', 'Back at the hotel by 5 pm.')).toBe('Agra');
    const { days } = plan('Rajasthan and Agra', [['Hotel at Taj Ganj in Agra. Then drive to Mathura.']]);
    expect(days[0]).toBe('Agra');
  });

  it('tells two towns of one name apart by a state or a town in the very line, and by nothing else', () => {
    const named = (destination: string, ...lines: string[]) => plan(destination, [lines]).opens[0]!.find(({ line }) => /Srinagar|Chamba|Newport/.test(line))!.pin;
    expect(named('North India', 'Srinagar')).toBeNull();
    expect(named('North India', 'Srinagar', 'Gulmarg')).toBeNull();
    expect(named('North India', 'Srinagar, Uttarakhand')!.lat).toBeCloseTo(30.22, 1);
    // The Chamba by Tehri is hardly known, and shares the name all the same.
    expect(named('North India', 'Chamba', 'Tehri Dam')).toBeNull();
    expect(named('North India', 'Chamba, Himachal Pradesh')!.lat).toBeCloseTo(32.56, 1);
    // A trip to one of the states has only its own.
    expect(named('Himachal Pradesh', 'Chamba')!.lat).toBeCloseTo(32.56, 1);
    // Newport of Wales is not in England, nor is any town of Scotland.
    expect(named('England', 'Newport', 'Carisbrooke Castle')).toBeNull();
    for (const town of ['Cardiff', 'Chester to Newport', 'Edinburgh', 'Belfast']) expect(plan('England', [[town]]).opens[0]![0]!.pin).toBeNull();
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

  it('sends no town that the stop’s own words do not name, with every word of its name', () => {
    const wrong: string[] = [];
    const count = { none: 0, said: 0 };
    for (let turn = 0; turn < 700; turn += 1) {
      const [country] = of(COUNTRIES);
      const [town, other] = [of(TOWNS.get(country)!), of(TOWNS.get(country)!)];
      if (kilometres(town, other) < 30) continue;
      const name = of(NAMES);
      const isSaid = of([true, false]);
      const stop = `${of(BEFORE)}${name}${isSaid ? `, ${town.name}` : ''}`;
      const day = of([[town.name, stop], [other.name, stop], [`Drive to ${other.name}`, stop], [town.name, other.name, stop], [stop, 'Evening flight home'], [stop], [`${other.name}. Then drive to Quexley.`, stop]]);
      const destination = of([town.name, `${town.name} and ${other.name}`, country, `${country}: ${town.name}, ${other.name}`]);
      const { open } = plan(destination, [[other.name], day, [town.name]], { hotels: `Arrive in ${town.name}`, titles: ['', other.name] }).opens[1]!.find(({ line }) => line === stop)!;
      const said = `${destination} | ${day.join('; ')} → ${JSON.stringify(open)}`;
      if (open) count.said += 1;
      else count.none += 1;
      if (open && (!isSaid || kilometres((open.at ?? open.near)!, town) > 13)) wrong.push(said);
      if (open && !open.query.startsWith(name)) wrong.push(said);
    }
    expect(wrong).toEqual([]);
    expect(count.said).toBeGreaterThan(150);
    expect(count.none).toBeGreaterThan(250);
  });

  it('pins no name that several towns of its country share', () => {
    const pinned: string[] = [];
    let tried = 0;
    for (const [country, code] of COUNTRIES) {
      const all = (db.prepare("SELECT p.* FROM place p JOIN name n ON n.place = p.id AND n.name = '' WHERE p.kind IN (1, 4) AND p.country = ? ORDER BY p.rank DESC").all(code) as Row[]).map(real);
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

  it('is none in a trip named after one place that another shares its name with, near or far, on the list or not', () => {
    const trips = ['Bharatpur', 'Bandipur', 'Chail', 'Sangla', 'Amarnath', 'Mount Abu', 'Aurangabad', 'Bilaspur', 'Chamba', 'Newport', 'Salem', 'Patan', 'Sur River'];
    for (const destination of trips) {
      const { days, opens } = plan(destination, [[`Arrive in ${destination}`, destination, 'Dinner at Zorblax'], [`Drive to ${destination}`, 'Mehtab Bagh']]);
      expect([destination, days, opens.flat().map(({ open, pin }) => open ?? pin)]).toEqual([destination, [null, null], [null, null, null, null, null]]);
      expect([destination, sought(destination, destination).near]).toEqual([destination, null]);
    }
  });

  it('is that one when the trip or a line says its state or country', () => {
    const named = [['Bharatpur, Rajasthan', 'Bharatpur'], ['Chail, Himachal Pradesh', 'Chail'], ['Chamba, Himachal Pradesh', 'Chamba'], ['Himachal: Chamba', 'Chamba'], ['Bilaspur, Chhattisgarh', 'Bilaspur'], ['Aurangabad, Maharashtra', 'Aurangabad'], ['Salem, Tamil Nadu', 'Salem'], ['Somnath, Gujarat', 'Veraval']] as const;
    for (const [destination, town] of named) expect([destination, tripDay(destination, [`Arrive in ${destination.split(',')[0]!.replace('Himachal: ', '')}`])]).toEqual([destination, town]);
    for (const [line, town] of [['Drive to Chamba, Himachal Pradesh', 'Chamba'], ['Arrive in Aurangabad, Maharashtra', 'Aurangabad']] as const) expect([line, tripDay(town, [line])]).toEqual([line, town]);
    expect(tripDay('Bharatpur', ['Arrive in Bharatpur, Rajasthan'])).toBeNull();
  });

  it('is not in Japan for Mount Abu beside another name, and the rest of such a trip keeps its own', () => {
    for (const destination of ['Mount Abu', 'Gujarat with Mount Abu', 'Gujarat & Mount Abu', 'Mount Abu & Udaipur'])
      for (const line of ['Mount Abu', 'Drive to Mount Abu', 'Abu', 'Hotel Hillock, Mount Abu']) {
        const { days, opens } = plan(destination, [[line]]);
        expect([destination, line, days, opens[0]![0]!.pin, opens[0]![0]!.open]).toEqual([destination, line, [null], null, null]);
      }
    expect(tripDay('Gujarat & Mount Abu', ['Ahmedabad'])).toBe('Ahmedabad');
  });

  it('stays with a place far better known than all others of its name', () => {
    const trips = [['Jaipur', 'Jaipur'], ['Dubai', 'Dubai'], ['Kyoto', 'Kyoto'], ['Srinagar', 'Srinagar'], ['Udaipur', 'Udaipur'], ['Hyderabad', 'Hyderabad'], ['Delhi', 'Delhi'], ['Singapore', 'Singapore'], ['Paris', 'Paris'], ['Shimla', 'Shimla'], ['Munnar', 'Munnar'], ['Daman', 'Daman'], ['Bangalore', 'Bengaluru'], ['Allahabad', 'Prayagraj']] as const;
    for (const [destination, town] of trips) {
      expect([destination, tripDay(destination, [`Arrive in ${destination}`])]).toEqual([destination, town]);
      expect([destination, sought(destination, destination).near === null]).toEqual([destination, false]);
    }
    expect(tripDay('Goa', ['Arrive in Panjim'])).toBe('Panaji');
  });

  it('is the Indian one for a trip to Manali or Kochi, while nothing in the plan points to the other', () => {
    const day = (destination: string, ...lines: string[]) => plan(destination, [[`Arrive in ${destination}`], ...lines.map((line) => [line])]).days[0];
    expect([day('Manali'), day('Kochi')]).toEqual(['Manali', 'Kochi']);
    expect([day('Manali', 'Solang Valley', 'Drive to Shimla'), day('Kochi', 'Fort Kochi', 'Drive to Munnar')]).toEqual(['Manali', 'Kochi']);
    expect(['Manali', 'Kochi'].map((city) => sought(city, city).near === null)).toEqual([false, false]);
    for (const line of ['Fly to Chennai', 'Tamil Nadu temples']) expect([line, day('Manali', line)]).toEqual([line, null]);
    for (const line of ['Welcome to Japan', 'Train to Osaka']) expect([line, day('Kochi', line)]).toEqual([line, null]);
    for (const [city, elsewhere] of [['Manali', 'Manali, Chennai'], ['Manali', 'Manali, Tamil Nadu'], ['Kochi', 'Kochi, Japan']] as const) expect([elsewhere, sought(city, elsewhere).near]).toEqual([elsewhere, null]);
    const pin = (destination: string, line: string) => plan(destination, [[line]]).opens[0]![0]!.pin;
    expect([pin('Manali and Chennai', 'Manali'), pin('Manali, Tamil Nadu', 'Manali')?.lat ?? 13]).toEqual([null, 13]);
    expect(pin('Kochi, Japan', 'Kochi')?.lng ?? 133).toBeGreaterThan(130);
  });
});
