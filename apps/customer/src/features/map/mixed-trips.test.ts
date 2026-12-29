import { kilometres, keysOf, type Names, placeTrip } from './place';
import { MIXED_TRIPS, type ReviewedLine, SECOND_REVIEW, THIRD_REVIEW } from './place-lines-mixed';
import { namesFrom, placesQuery } from './places-list';
import { aimed, searchKeys, type Sought } from './search';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ hash: null }) } }));
jest.mock('expo-file-system', () => ({}));
jest.mock('@/assets/places.db', () => 1, { virtual: true });
jest.mock('./links', () => ({ openPlace: jest.fn() }));

type Rows = Parameters<typeof namesFrom>[0];
interface Row {
  area: string;
  country: string;
  lat: number;
  lng: number;
  name: string;
  rank: number;
}
interface Sqlite {
  DatabaseSync: new (path: string, options: { readOnly: boolean }) => { prepare: (query: string) => { all: (...values: (number | string)[]) => unknown[] } };
}
const { DatabaseSync } = jest.requireActual<Sqlite>('node:sqlite');
const db = new DatabaseSync(`${process.cwd()}/assets/places.db`, { readOnly: true });
const find = (keys: readonly string[]): Names => {
  const rows: Rows[number][] = [];
  for (let from = 0; from < keys.length; from += 400) rows.push(...(db.prepare(placesQuery(keys.slice(from, from + 400).length)).all(...keys.slice(from, from + 400)) as Rows));
  return namesFrom(rows);
};
/** `without`: a town the list is made to lack, so that nobody knows it. */
const place = (destination: string, days: readonly (readonly string[])[], without?: { lat: number; lng: number; name: string }, sights = true) => {
  const trip = { days: days.map((day, at) => day.map((words, index) => ({ key: `${at}-${index}`, map: null, words }))), destination };
  const names = find(keysOf(trip));
  if (!without) return placeTrip(trip, names, sights).pins;
  return placeTrip(trip, new Map([...names].map(([key, found]) => [key, found.filter((one) => one.kind === 'sight' || kilometres(one, without) > 40)])), sights).pins;
};
const aim = (sought: Sought) => aimed(sought, find(searchKeys(sought)));

/** Lines that the tables have no place for, looked at one by one: each is where the pin is. */
const LOOKED_AT = new Set(['Rajasthan: Ajmer', 'Rajasthan: Ajmer Sharif Dargah']);

describe('the reviewer’s lines', () => {
  const lineOf = (line: ReviewedLine) => (typeof line === 'string' ? { at: null, within: 0, words: line } : { at: { lat: line[1], lng: line[2] }, within: line[3], words: line[0] });
  it.each([
    ['878 plan lines, 704 of them new', SECOND_REVIEW, 878, 470],
    ['104 of trips to a region and a place outside it', MIXED_TRIPS, 104, 68],
    ['507 of the third review, 184 of them made to go wrong', THIRD_REVIEW, 507, 230],
  ] as const)('%s: no pin beyond 1 km of a sight or 3 km of a town, but for those the table names', (_, trips, count, least) => {
    const wrong: string[] = [];
    let lines = 0;
    let right = 0;
    for (const [destination, days] of trips) {
      const pins = place(destination, days.map((day) => day.map((line) => lineOf(line).words)));
      days.forEach((day, at) =>
        day.forEach((line, index) => {
          const { at: truth, within, words } = lineOf(line);
          const pin = pins.get(`${at}-${index}`);
          lines += 1;
          if (!pin) return;
          if (truth ? kilometres(pin, truth) <= within + 0.05 : LOOKED_AT.has(`${destination}: ${words}`)) right += 1;
          else wrong.push(`${destination}: ${words} → ${pin.name} ${pin.lat},${pin.lng}`);
        }),
      );
    }
    expect(lines).toBe(count);
    expect(wrong).toEqual([]);
    expect(right).toBeGreaterThanOrEqual(least);
  });
});

const SEED = 303;
/** The same draws every run. */
function draws(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}
const NEAR = `SELECT * FROM place WHERE country = ? AND kind = 2 AND rank >= 8 AND abs(lat - ?) < 700 AND abs(lng - ?) < 700 ORDER BY rank DESC LIMIT 12`;
const REGIONS: readonly (readonly [name: string, country: string, area: string | null])[] = [
  ['Kashmir', 'IN', '12'], ['Rajasthan', 'IN', '24'], ['Kerala', 'IN', '13'], ['Himachal Pradesh', 'IN', '11'], ['Uttarakhand', 'IN', '39'], ['Goa', 'IN', '33'], ['Gujarat', 'IN', '09'], ['Tamil Nadu', 'IN', '25'],
  ['Bali', 'ID', '02'], ['Japan', 'JP', null], ['Switzerland', 'CH', null], ['Malaysia', 'MY', null], ['Thailand', 'TH', null], ['Italy', 'IT', null], ['Nepal', 'NP', null], ['Vietnam', 'VN', null], ['Sri Lanka', 'LK', null], ['Turkey', 'TR', null],
];

describe('any trip to a region and a town outside it', () => {
  const next = draws(SEED);
  const of = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
  const real = (row: Row) => ({ ...row, lat: row.lat / 1e4, lng: row.lng / 1e4 });
  const sightBy = (town: Row) => {
    const near = db.prepare(NEAR).all(town.country, town.lat, town.lng) as Row[];
    return near.length ? real(of(near)) : null;
  };
  const insideOf = new Map(
    REGIONS.map(([name, country, area]) => [name, db.prepare(`SELECT * FROM place WHERE kind = 1 AND rank >= 30 AND country = ? ${area ? "AND ' ' || area || ' ' LIKE ?" : ''} ORDER BY rank DESC LIMIT 25`).all(...(area ? [country, `% ${area} %`] : [country])) as Row[]]),
  );
  const outside = db.prepare("SELECT * FROM place WHERE kind = 1 AND rank >= 90 AND country IN ('IN','AE','SG','TH','JP','FR','GB','IT','TR','VN','MY','ID','NP','LK','CH','KR','ES','GR','EG') ORDER BY rank DESC LIMIT 160").all() as Row[];
  /** A region, a town in it, a town far outside it, and a sight by each. */
  const trips = Array.from({ length: 260 }, () => {
    const [region, country, area] = of(REGIONS);
    const town = of(insideOf.get(region)!);
    const away = of(outside.filter((row) => (area ? row.country !== country || !` ${row.area} `.includes(` ${area} `) : row.country !== country) && kilometres(real(row), real(town)) > 200));
    return { away: real(away), awaySight: sightBy(away), region, town: real(town), townSight: sightBy(town) };
  });
  const off = (pin: { lat: number; lng: number } | undefined, truth: Row, most: number) => pin !== undefined && kilometres(pin, truth) > most;

  it.each([
    ['named after it', (region: string, town: string, join: string) => `${region}${join}${town}`, true],
    ['named before it', (region: string, town: string, join: string) => `${town}${join}${region}`, true],
    ['not named: a stopover', (region: string) => region, false],
  ] as const)('pins and searches nothing in the wrong one of them, %s', (_, name, named) => {
    const wrong: string[] = [];
    let pinned = 0;
    let aimedThere = 0;
    trips.forEach(({ away, awaySight, region, town, townSight }, turn) => {
      const destination = name(region, away.name, [' and ', ' & ', ' with ', ', '][turn % 4]!);
      const home = [`Arrive in ${town.name}`, ...(townSight ? [townSight.name] : [])];
      const there = [`Fly to ${away.name}`, ...(awaySight ? [awaySight.name] : [])];
      // A stopover on the way there, or on the way home.
      const first = turn % 2 === 0;
      const days = first ? [there, home] : [home, there];
      const pins = place(destination, days);
      const [h, a] = first ? [1, 0] : [0, 1];
      const check = (key: string, truth: Row | null, most: number, allowed: boolean) => {
        const pin = pins.get(key);
        if (!pin || !truth) return;
        pinned += 1;
        if (!allowed || off(pin, truth, most)) wrong.push(`${destination} | ${days.map((day) => day.join('; ')).join(' / ')} | ${truth.name} → ${pin.name} ${kilometres(pin, truth).toFixed(1)} km`);
      };
      check(`${h}-0`, town, 3, true);
      check(`${h}-1`, townSight, 1, true);
      check(`${a}-0`, away, 3, named);
      check(`${a}-1`, awaySight, 1, named);
      // The buttons: the hotel of each town by its city, in the trip or not, and by its name.
      const buttons: (readonly [Sought, Row, boolean, number])[] = [
        [{ destination, query: 'Quexley Inn', said: [away.name] }, away, true, 3],
        [{ destination, query: `Novotel ${away.name}` }, away, named, 3],
        [{ destination, query: 'Quexley Inn', said: [town.name] }, town, true, 3],
      ];
      for (const [sought, truth, inTrip, most] of buttons) {
        const { near, query } = aim(sought);
        if (near) aimedThere += 1;
        const extra = !inTrip && query.includes(region) && !sought.query.includes(region) && !truth.name.includes(region);
        if ((near && (!inTrip || off(near, truth, most))) || extra) wrong.push(`${destination} | ${JSON.stringify(sought)} → ${query} [${days.map((day) => day.join("; ")).join(" / ")}] ${near ? `${near.lat},${near.lng}` : ''}`);
      }
    });
    expect(wrong).toEqual([]);
    expect(pinned).toBeGreaterThan(named ? 450 : 250);
    expect(aimedThere).toBeGreaterThan(named ? 400 : 150);
  });
});

describe('any trip to one town that leaves it', () => {
  const next = draws(SEED + 1);
  const of = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
  const real = (row: Row) => ({ ...row, lat: row.lat / 1e4, lng: row.lng / 1e4 });
  const known = (db.prepare("SELECT * FROM place WHERE kind = 1 AND rank >= 80 AND country IN ('IN','AE','SG','TH','JP','FR','GB','IT','TR','VN','MY','ID','NP','LK','CH','KR','ES','GR','EG','HR','PT') ORDER BY rank DESC LIMIT 300").all() as Row[]).map((row) => ({ sights: (db.prepare(NEAR).all(row.country, row.lat, row.lng) as Row[]).map(real), town: real(row) })).filter(({ sights }) => sights.length > 2);
  const trips = Array.from({ length: 300 }, () => {
    const home = of(known);
    const near = known.filter(({ town }) => town !== home.town && kilometres(town, home.town) > 30);
    // Most often one of the same country, as day trips are.
    const same = near.filter(({ town }) => town.country === home.town.country);
    const other = of(same.length && next() < 0.7 ? same : near);
    return { also: of(home.sights), home, other, sight: of(other.sights), sound: of(['Grand Mosque', 'National Museum', 'Botanical Garden', 'Old Town', 'City Palace', 'Cathedral', 'Chinatown', 'Jama Masjid', 'Royal Palace']) };
  });

  it.each([
    ['by its bare name', (town: string) => town, false],
    ['by a journey', (town: string) => `Drive to ${town}`, false],
    ['for a town nobody knows, by its bare name', (town: string) => town, true],
    ['for a town nobody knows, by a journey', (town: string) => `Drive to ${town}`, true],
  ] as const)('pins nothing of the one in the other, %s', (_, goes, unknown) => {
    const wrong: string[] = [];
    let pinned = 0;
    let there = 0;
    let namesakes = 0;
    for (const { also, home, other, sight, sound } of trips) {
      const days = [[home.town.name, home.sights[0]!.name], [goes(other.town.name), sight.name, sound], [sound, sight.name], [`Back in ${home.town.name}`, also.name]];
      const pins = place(home.town.name, days, unknown ? other.town : undefined);
      const say = (key: string, truth: { lat: number; lng: number; name: string }, most: number) => {
        const pin = pins.get(key);
        if (!pin) return;
        pinned += 1;
        if (key.startsWith('1-')) there += 1;
        if (kilometres(pin, truth) > most) wrong.push(`${home.town.name} | ${days.map((day) => day.join('; ')).join(' / ')} | ${key} → ${pin.name} ${kilometres(pin, truth).toFixed(1)} km`);
      };
      say('0-0', home.town, 3);
      say('0-1', home.sights[0]!, 1);
      // Madrid has a Salamanca of its own: with the known one missing, nothing tells that the quarter is not meant.
      const namesake = unknown && pins.has('1-0') && kilometres(pins.get('1-0')!, home.town) < 150;
      if (namesake) {
        namesakes += 1;
        continue;
      }
      say('1-0', other.town, 3);
      say('1-1', sight, 1);
      // Whichever it is, it is by the town of that day; and on a day that names no town, nobody knows where.
      say('1-2', other.town, 30);
      if (pins.has('2-0')) wrong.push(`${home.town.name} | ${days.map((day) => day.join('; ')).join(' / ')} | 2-0 → ${pins.get('2-0')!.name}`);
      say('2-1', sight, 1);
      say('3-1', also, 1);
    }
    expect(wrong).toEqual([]);
    // None in this many trips while the list has the town.
    expect(namesakes).toBeLessThanOrEqual(unknown ? 5 : 0);
    expect(pinned).toBeGreaterThan(700);
    if (!unknown) expect(there).toBeGreaterThan(30);
  });
});
