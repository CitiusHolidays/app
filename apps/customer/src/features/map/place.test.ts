import { type Found, keysOf, kilometres, type Names, placeTrip, scopeOf } from './place';
import { LATER_TRIPS, PLACE_TRIPS, type PlaceLine, type PlaceTrip, REVIEW_LINES } from './place-lines';
import { namesFrom, placesQuery } from './places-list';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ hash: null }) } }));
jest.mock('expo-file-system', () => ({}));
jest.mock('@/assets/places.db', () => 1, { virtual: true });

type Rows = Parameters<typeof namesFrom>[0];
interface Sqlite {
  DatabaseSync: new (path: string, options: { readOnly: boolean }) => { prepare: (query: string) => { all: (...values: string[]) => Rows } };
}
const { DatabaseSync } = jest.requireActual<Sqlite>('node:sqlite');
// The very file the app carries, asked the very question the app asks.
const db = new DatabaseSync(`${process.cwd()}/assets/places.db`, { readOnly: true });
const find = (keys: readonly string[]): Names => {
  const rows: Rows[number][] = [];
  for (let from = 0; from < keys.length; from += 400) rows.push(...db.prepare(placesQuery(keys.slice(from, from + 400).length)).all(...keys.slice(from, from + 400)));
  return namesFrom(rows);
};

type Line = { map?: string; words: string };
const trip = (destination: string, days: readonly (readonly (Line | string)[])[]) => ({
  days: days.map((day, at) => day.map((line, index) => ({ key: `${at}-${index}`, map: typeof line === 'string' ? null : (line.map ?? null), words: typeof line === 'string' ? line : line.words }))),
  destination,
});
/** With the sights' pins turned on (`SIGHTS_HAVE_PINS`), so that they can be again: every rule but that one is the same. */
const place = (destination: string, ...days: readonly (readonly (Line | string)[])[]) => {
  const asked = trip(destination, days);
  return placeTrip(asked, find(keysOf(asked)), true).pins;
};
/** As the app has it: towns only. */
const towns = (destination: string, ...days: readonly (readonly (Line | string)[])[]) => {
  const asked = trip(destination, days);
  return placeTrip(asked, find(keysOf(asked)));
};
/** The names of the places the lines of one day came to, null for a line with no pin. */
const day = (destination: string, ...lines: (Line | string)[]) => {
  const placed = place(destination, lines);
  return lines.map((_, index) => placed.get(`0-${index}`)?.name ?? null);
};

/** Whether a pin is where the line says, by the line's own measure. */
const isRight = (pin: { lat: number; lng: number }, { at, within }: PlaceLine) => at !== undefined && kilometres(pin, { lat: at[0], lng: at[1] }) <= within!;

function results(trips: readonly PlaceTrip[], put = place) {
  const all: { result: 'none' | 'right' | 'unplaced' | 'wrong'; words: string }[] = [];
  for (const { days, destination } of trips) {
    const placed = put(destination, ...days);
    days.forEach((lines, at) =>
      lines.forEach((line, index) => {
        const pin = placed.get(`${at}-${index}`);
        const missing = line.at || line.named ? 'unplaced' : 'none';
        all.push({ result: pin ? (isRight(pin, line) || (pin.loose && saysTown(line.words, pin.name)) ? 'right' : 'wrong') : missing, words: `${destination}: ${line.words}${pin ? ` → ${pin.name} ${pin.lat},${pin.lng}` : ''}` });
      }),
    );
  }
  return all;
}

/** The town stands in for the sight that its own line puts there. */
const CALLED: Record<string, string> = { Mamallapuram: 'Mahabalipuram', Thiruvananthapuram: 'Trivandrum' };
const saysTown = (words: string, town: string) => new RegExp(`(?:^|, |: )${CALLED[town] ?? town}(?:$|:|,)`).test(words);

/** The reviewer gave lines, not days: once with a day for each, once with all in one day. */
const REVIEW_APART: readonly PlaceTrip[] = REVIEW_LINES.map(({ destination, lines }) => ({ days: lines.map((line) => [line]), destination }));
const REVIEW_TOGETHER: readonly PlaceTrip[] = REVIEW_LINES.map(({ destination, lines }) => ({ days: [lines], destination }));

describe('the lines offices write', () => {
  const SETS = [
    { least: 0.3, lines: 209, name: 'the first set', trips: PLACE_TRIPS },
    { least: 0.13, lines: 246, name: 'the reviewer’s set, a day for each line', trips: REVIEW_APART },
    { least: 0.12, lines: 246, name: 'the reviewer’s set, all in one day', trips: REVIEW_TOGETHER },
    { least: 0.28, lines: 107, name: 'the later set', trips: LATER_TRIPS },
  ];

  it.each(SETS)('puts no pin in a wrong place, or on a line that names none: $name', ({ lines, trips }) => {
    const all = results(trips);
    expect(all).toHaveLength(lines);
    expect(all.filter(({ result }) => result === 'wrong')).toEqual([]);
  });

  it.each(SETS)('pins nothing but towns, and none wrong, as the app has it: $name', ({ trips }) => {
    const all = results(trips, (destination, ...days) => towns(destination, ...days).pins);
    expect(all.filter(({ result }) => result === 'wrong')).toEqual([]);
    const names = trips.flatMap(({ days, destination }) => [...towns(destination, ...days).pins.values()].map(({ name }) => name));
    expect(names.length).toBeGreaterThan(10);
    expect(names.filter((name) => !db.prepare('SELECT * FROM place WHERE name = ? AND kind = 1').all(name).length)).toEqual([]);
  });

  it.each(SETS)('still places its share of those that name a place: $name', ({ least, trips }) => {
    const all = results(trips);
    const right = all.filter(({ result }) => result === 'right').length;
    const unplaced = all.filter(({ result }) => result === 'unplaced').length;
    expect(right / (right + unplaced)).toBeGreaterThan(least);
  });

  it('never takes the next best when the right place is not in the list', () => {
    const wrong: string[] = [];
    let tried = 0;
    for (const { days, destination } of [...PLACE_TRIPS, ...REVIEW_APART, ...REVIEW_TOGETHER, ...LATER_TRIPS]) {
      const asked = trip(destination, days);
      const names = find(keysOf(asked));
      const lines = new Map(days.flatMap((day, at) => day.map((line, index) => [`${at}-${index}` as string, line] as const)));
      for (const [key, pin] of placeTrip(asked, names, true).pins) {
        tried += 1;
        const without: Names = new Map([...names].map(([name, found]) => [name, found.filter((one) => one.kind === 'area' || kilometres(one, pin) > 0.02)]));
        const other = placeTrip(asked, without, true).pins.get(key);
        const line = lines.get(key)!;
        // The town itself may stand in for what lies in it; its map button still searches the sight.
        if (other && !other.loose && !isRight(other, line)) wrong.push(`${destination}: ${line.words}, ${pin.name} → ${other.name} ${kilometres(pin, other).toFixed(1)} km`);
      }
    }
    expect(tried).toBeGreaterThan(140);
    expect(wrong).toEqual([]);
  });
});

describe('where a trip is', () => {
  const scope = (destination: string) => scopeOf(destination, find(keysOf({ days: [], destination }))).map(({ country, name }) => `${name} ${country}`);

  it('reads the parts of the world a destination names, a tour by its usual name too', () => {
    expect(scope('Japan: Tokyo and Kyoto')).toEqual(['Japan JP', 'Tokyo JP', 'Kyoto JP']);
    expect(scope('Kashmir')).toEqual(['Jammu and Kashmir IN']);
    expect(scope('Golden Triangle')).toEqual(['Delhi IN', 'Agra IN', 'Jaipur IN']);
    expect(scope('Punjab')).toEqual(['Punjab IN']);
  });

  it('places nothing when the destination says nowhere, or somewhere it does not know', () => {
    expect(scope('Annual offsite')).toEqual([]);
    expect(day('Annual offsite', 'Hawa Mahal', 'Taj Mahal')).toEqual([null, null]);
  });

  it('finds a place only in the destination', () => {
    expect(day('Bali', 'Ubud', 'Taj Mahal', 'Goa Gajah')).toEqual(['Ubud', null, 'Goa Gajah']);
  });
});

describe('a line that must have no pin', () => {
  it.each([
    'Free time', 'Free time in Jaipur', 'Breakfast at the hotel', 'Transfer', 'Transfer to the hotel', 'Lunch', 'Gala dinner', 'Rest day in Jaipur', 'Hotel check-in, Jaipur',
    // A name nobody knows beside a town everybody does.
    'Dinner at Zorblax, Jaipur', 'Check-in at Hotel Clarks Amer', 'Jaipur Marriott', 'Drive from Jaipur to Zorblax', 'Meet Mr Udaipur',
    // Seen from somewhere else.
    'View of Nahargarh Fort', 'Jaipur - Ajmer - Jaipur',
  ])('%s', (words) => {
    expect(day('Rajasthan', words)).toEqual([null]);
  });
});

describe('the place a line comes to', () => {
  it('is the town one lands in, not one named for its airport', () => {
    expect(day('Japan: Tokyo and Kyoto', 'Land in Tokyo')).toEqual(['Tokyo']);
    expect(day('Japan: Tokyo and Kyoto', 'Land at Haneda')).toEqual([null]);
  });

  it('is where a journey ends', () => {
    expect(day('Rajasthan', 'Drive from Jaipur to Jodhpur via Ajmer')).toEqual(['Jodhpur']);
  });

  it('forgives a slip of the pen, not another name', () => {
    expect(day('Kashmir', 'Phalgam')).toEqual(['Pahalgam']);
    expect(day('Kashmir', 'Gulmurg')).toEqual(['Gulmarg']);
    expect(day('Kashmir', 'Gulnar')).toEqual([null]);
  });

  it('takes the office’s own words for the map before the line', () => {
    expect(day('Kashmir', { map: 'Nishat Bagh, Srinagar', words: 'Mughal gardens' })).toEqual(['Nishat Bagh']);
  });

  it('tells two places of one name apart by the town beside them, else by the day, else leaves both', () => {
    const palace = (...lines: string[]) => place('Rajasthan', lines).get(`0-${lines.length - 1}`);
    // Two towns of Rajasthan are called Udaipur.
    expect(palace('City Palace, Udaipur')).toBeUndefined();
    expect(palace('City Palace, Jaipur')!.lat).toBeCloseTo(26.926, 1);
    expect(palace('Hawa Mahal, Jaipur', 'City Palace')!.lat).toBeCloseTo(26.926, 1);
    expect(palace('City Palace')).toBeUndefined();
  });

  it('is dropped when it is far from the rest of its day, and not at the end of a journey', () => {
    expect(day('India', 'Hawa Mahal, Jaipur', 'Amber Fort')).toEqual(['Hawa Mahal', 'Amber Fort']);
    expect(day('India', 'Hawa Mahal, Jaipur', 'Amber Fort', 'Charminar')).toEqual(['Hawa Mahal', null, null]);
    // Where the day began is not said.
    expect(day('Rajasthan', 'Hawa Mahal', 'Drive to Bikaner')).toEqual([null, 'Bikaner']);
  });
});

/** The same draws every run. */
function draws(seed: number) {
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
  return { of: <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]!, number: next };
}

describe('any plan at all', () => {
  const DESTINATIONS = ['Kashmir', 'Rajasthan', 'Kerala', 'Japan: Tokyo and Kyoto', 'Bali', 'Dubai', 'Goa', 'India'];
  const PLAIN = ['Breakfast', 'lunch', 'at', 'the', 'hotel', 'Free', 'time', 'Transfer', 'to', 'evening', 'Gala', 'dinner', 'by', 'coach', 'Morning', 'walk', 'and', 'market', 'temple', 'Sunset', 'with', 'team', 'City', 'tour', 'Beach', 'Check-in'];
  const KNOWN = PLACE_TRIPS.flatMap(({ days }) => days.flat().flatMap((line) => (line.at ? [line.words] : [])));
  const UNKNOWN = ['Zorblax', 'Quexley Hall', 'Vrintapore', 'Bistro Moxwell', 'Hotel Yarrowmint'];
  const SHAPES = [(name: string, town: string) => `Dinner at ${name}, ${town}`, (name: string, town: string) => `${name} ${town}`, (name: string, town: string) => `Drive from ${town} to ${name}`, (name: string, town: string) => `${town}, ${name}`];
  const TOWNS = ['Srinagar', 'Jaipur', 'Munnar', 'Ubud', 'Kyoto', 'Udaipur', 'Dubai', 'Agra'];

  it('never pins a line of common words, however they fall', () => {
    const { number, of } = draws(1);
    const pinned: string[] = [];
    for (let turn = 0; turn < 300; turn += 1) {
      const destination = of(DESTINATIONS);
      const lines = Array.from({ length: 6 }, () => Array.from({ length: 1 + Math.floor(number() * 6) }, () => of(PLAIN)).join(' '));
      for (const [key, pin] of place(destination, lines)) pinned.push(`${destination}: ${lines[Number(key.slice(2))]} → ${pin.name}`);
    }
    expect(pinned).toEqual([]);
  });

  it('never pins a town for a name it does not know, wherever that stands', () => {
    const { of } = draws(2);
    const pinned: string[] = [];
    for (let turn = 0; turn < 300; turn += 1) {
      const words = of(SHAPES)(of(UNKNOWN), of(TOWNS));
      for (const destination of ['India', 'Japan', 'Indonesia', 'Dubai']) for (const pin of day(destination, words)) if (pin) pinned.push(`${words} → ${pin}`);
    }
    expect(pinned).toEqual([]);
  });

  it('keeps every pin in the destination, and near something else its day or the days beside it do', () => {
    const { number, of } = draws(3);
    const astray: string[] = [];
    let pins = 0;
    // In a whole country any two of these lines may meet on one day, each with its own town.
    const SMALLER = DESTINATIONS.filter((name) => name !== 'India');
    for (let turn = 0; turn < 120; turn += 1) {
      const asked = trip(of(SMALLER), Array.from({ length: 3 }, () => Array.from({ length: 1 + Math.floor(number() * 4) }, () => of(KNOWN))));
      const names = find(keysOf(asked));
      const scope = scopeOf(asked.destination, names);
      const placed = placeTrip(asked, names, true).pins;
      const known = new Set([...names.values()].flat().map((found: Found) => `${found.name} ${found.lat} ${found.country}`));
      asked.days.forEach((lines) => {
        const points = lines.flatMap((line) => placed.get(line.key) ?? []);
        for (const line of lines) {
          const pin = placed.get(line.key);
          if (!pin) continue;
          pins += 1;
          if (!scope.some((part) => known.has(`${pin.name} ${pin.lat} ${part.country}`))) astray.push(`${asked.destination}: ${line.words} is abroad`);
          // What a line says it goes to may be far from what was seen that morning.
          const others = /drive|arrive|train|trip|ferry|land|day|fly|to |:/i.test(line.words) ? [] : points.filter((point) => point !== pin).map((point) => kilometres(point, pin));
          if (others.length && Math.min(...others) > 160) astray.push(`${asked.destination}: ${line.words} is far from its day`);
        }
      });
    }
    expect(pins).toBeGreaterThan(20);
    expect(astray).toEqual([]);
  });

  it('gives a misspelt name its own place or none', () => {
    const { number, of } = draws(4);
    const wrong: string[] = [];
    const NAMES: readonly (readonly [string, string])[] = [['Kashmir', 'Gulmarg'], ['Kashmir', 'Pahalgam'], ['Rajasthan', 'Hawa Mahal'], ['Rajasthan', 'Mehrangarh Fort'], ['Kerala', 'Munnar'], ['Bali', 'Tanah Lot'], ['Japan', 'Kinkakuji'], ['Dubai', 'Burj Khalifa']];
    for (let turn = 0; turn < 300; turn += 1) {
      const [destination, name] = of(NAMES);
      const at = 1 + Math.floor(number() * (name.length - 2));
      const letter = of([...'aeiourstn']);
      const slip = of([`${name.slice(0, at)}${name.slice(at + 1)}`, `${name.slice(0, at)}${letter}${name.slice(at)}`, `${name.slice(0, at)}${letter}${name.slice(at + 1)}`, `${name.slice(0, at)}${name[at + 1]}${name[at]}${name.slice(at + 2)}`]);
      const own = place(destination, [name]).get('0-0')!;
      const pin = place(destination, [slip]).get('0-0');
      if (pin && kilometres(pin, own) > 12) wrong.push(`${slip} → ${pin.name}`);
    }
    expect(wrong).toEqual([]);
  });
});
