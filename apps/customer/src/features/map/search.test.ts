import { Linking } from 'react-native';

import { mapsAppUrl, webMapUrl } from './links';
import { kilometres, type Names } from './place';
import { findNames, namesFrom, placesQuery } from './places-list';
import { aimed, openSearch, searchKeys, type Sought } from './search';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ hash: null }) } }));
jest.mock('expo-file-system', () => ({}));
jest.mock('@/assets/places.db', () => 1, { virtual: true });
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('./places-list', () => ({ ...jest.requireActual('./places-list'), findNames: jest.fn() }));

type Rows = Parameters<typeof namesFrom>[0];
interface Sqlite {
  DatabaseSync: new (path: string, options: { readOnly: boolean }) => { prepare: (query: string) => { all: (...values: string[]) => Rows } };
}
const { DatabaseSync } = jest.requireActual<Sqlite>('node:sqlite');
const db = new DatabaseSync(`${process.cwd()}/assets/places.db`, { readOnly: true });
const find = (keys: readonly string[]): Names => namesFrom(db.prepare(placesQuery(keys.length)).all(...keys));
const aim = (sought: Sought) => aimed(sought, find(searchKeys(sought)));

/** No maps app knows this one. */
const HOTEL = 'Lake View Houseboats';

describe('a search for a place no maps app knows', () => {
  // Towns of one name, in one country and across the world: the trip says which.
  it.each([
    ['Kashmir', 'Srinagar', 34.09, 74.81],
    ['India', 'Srinagar', 34.09, 74.81],
    ['Rajasthan', 'Udaipur', 24.58, 73.69],
    ['Tripura', 'Udaipur', 23.53, 91.49],
    ['Maharashtra', 'Aurangabad', 19.88, 75.33],
    ['Bihar', 'Aurangabad', 24.75, 84.37],
    ['Hyderabad', 'Hyderabad', 17.37, 78.47],
    ['Kerala', 'Kochi', 9.94, 76.26],
    ['Japan', 'Kochi', 33.56, 133.53],
    ['Malaysia', 'Georgetown', 5.41, 100.33],
    ['Guyana', 'Georgetown', 6.8, -58.16],
    ['Canada', 'Victoria', 48.43, -123.37],
    ['Seychelles', 'Victoria', -4.62, 55.45],
    ['California', 'San Jose', 37.33, -121.89],
    ['Costa Rica', 'San Jose', 9.93, -84.08],
  ])('starts in the right town: %s, %s', (destination, city, lat, lng) => {
    for (const sought of [
      { destination, query: HOTEL, said: [city] },
      { destination, query: `${HOTEL}, ${city}`, said: [null] },
      { destination, query: HOTEL, said: [null, `12 Lake Road, ${city}`] },
    ]) {
      const { near, query } = aim(sought);
      expect(kilometres(near!, { lat, lng })).toBeLessThan(6);
      const spot = `${near!.lat.toFixed(5)},${near!.lng.toFixed(5)}`;
      expect(mapsAppUrl('ios', { near, query }, '26.0')).toContain(`&center=${spot}&`);
      expect(mapsAppUrl('ios', { near, query }, '17.0')).toContain(`&sll=${spot}`);
      expect(mapsAppUrl('android', { near, query })).toContain(`geo:${spot}?`);
      // The web map takes no centre: it is told in words.
      const words = decodeURIComponent(webMapUrl({ near, query }));
      expect(words).toContain(city);
      // Beside a name that holds its town already, nothing is added.
      if (sought.query === HOTEL) expect(words).toContain(destination);
    }
  });

  it.each([
    // The hotel's own city, out of the trip: a stopover's, most often.
    ['Kashmir', 'ITC Maurya', 'New Delhi', 28.63, 77.22],
    ['Bali', 'Hilton Orchard', 'Singapore', 1.29, 103.85],
    ['Bali', 'Ibis', 'Bangkok', 13.75, 100.52],
    ['Andhra Pradesh', HOTEL, 'Srinagar', 34.09, 74.81],
  ])('starts in the hotel’s own city when that is out of the trip: %s, %s, %s', (destination, query, city, lat, lng) => {
    const aimedAt = aim({ destination, query, said: [city] });
    expect(kilometres(aimedAt.near!, { lat, lng })).toBeLessThan(6);
    // Not a word of the trip.
    expect(aimedAt.query).toBe(`${query}, ${city}`);
  });

  it.each([
    // The list cannot tell which town this is.
    ['Pakistan', HOTEL, 'Hyderabad'],
    ['United Kingdom', HOTEL, 'Richmond'],
    ['Santorini and Athens', HOTEL, 'Quexley'],
    // A name in letters the list does not have is a city all the same.
    ['कश्मीर', 'होटल हीवन', 'श्रीनगर'],
    ['Rajasthan', 'लेक व्यू होटल', 'उदयपुर'],
  ])('sends the name and its city, to no spot, where the town is not certain: %s, %s, %s', (destination, query, city) => {
    expect(aim({ destination, query, said: [city] })).toEqual({ near: null, query: `${query}, ${city}` });
  });

  it.each([
    ['Japan', 'Kyoto Station', 35.01, 135.77],
    ['Rajasthan and Agra', 'ITC Mughal, Agra', 27.18, 78.02],
    ['Thailand', 'Novotel Bangkok', 13.75, 100.52],
    ['Kerala', 'Taj Hotel, MG Road, Bangalore', 12.98, 77.59],
  ])('adds nothing to a name that holds its town, and starts there: %s, %s', (destination, query, lat, lng) => {
    const aimedAt = aim({ destination, query });
    expect(aimedAt.query).toBe(query);
    expect(kilometres(aimedAt.near!, { lat, lng })).toBeLessThan(6);
  });

  it.each([
    // Of another place, a name alone is no address; nor is a town that is only the hotel's name.
    ['Bali', 'Novotel Bangkok'],
    ['Japan', 'AIIMS New Delhi'],
    ['Himachal Pradesh', 'Hotel Shimla'],
    ['Thailand', 'Mumbai Masala'],
    ['Switzerland and Paris', 'Quexley Tower'],
    // The trip says nothing of where a stop is, not even its one town: it may have left.
    ['Delhi', 'Jama Masjid'],
    ['Dubai', 'Grand Mosque'],
    ['Nepal', 'Janaki Temple'],
    ['India', 'Amer Fort, Rajasthan'],
  ])('leaves words that do not name their town as they were written: %s, %s', (destination, query) => {
    expect(aim({ destination, query })).toEqual({ near: null, query });
  });

  it('says nothing twice, and leaves the plan part of a destination out', () => {
    expect(aim({ destination: 'Japan: Tokyo and Kyoto', query: 'Quexley Inn, Kyoto, Japan', said: ['Kyoto'] }).query).toBe('Quexley Inn, Kyoto, Japan');
    expect(aim({ destination: 'Japan: Tokyo and Kyoto', query: 'Quexley Inn', said: ['Kyoto'] }).query).toBe('Quexley Inn, Kyoto, Japan');
  });
});

describe('the tap', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.runAllTimers();
    jest.useRealTimers();
  });
  const opened = async (sought: Sought) => {
    const openURL = jest.spyOn(Linking, 'openURL').mockClear().mockResolvedValue(undefined);
    const done = openSearch(sought);
    await jest.advanceTimersByTimeAsync(1000);
    await done;
    // The finger is long gone.
    await jest.advanceTimersByTimeAsync(1000);
    return decodeURIComponent(openURL.mock.calls[0]![0]);
  };
  const SOUGHT = { destination: 'Kashmir', query: HOTEL, said: ['Srinagar'] };

  it('opens the maps app at the town', async () => {
    jest.mocked(findNames).mockImplementation(async (keys) => find(keys));
    expect(await opened(SOUGHT)).toMatch(/34\.0911\d,74\.8061\d/);
  });

  it('opens it with the words alone when the list fails, or takes too long', async () => {
    jest.mocked(findNames).mockRejectedValue(new Error('No list of places'));
    expect(await opened(SOUGHT)).toContain(`${HOTEL}, Srinagar`);
    jest.mocked(findNames).mockReturnValue(new Promise(() => undefined));
    expect(await opened(SOUGHT)).toContain(`${HOTEL}, Srinagar`);
  });

  it('opens once for two quick taps, and again for a later one', async () => {
    let answer = (_names: Names) => {};
    jest.mocked(findNames).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const openURL = jest.spyOn(Linking, 'openURL').mockClear().mockResolvedValue(undefined);
    void openSearch(SOUGHT);
    await jest.advanceTimersByTimeAsync(200);
    void openSearch(SOUGHT);
    answer(new Map());
    await jest.advanceTimersByTimeAsync(100);
    void openSearch(SOUGHT);
    await jest.advanceTimersByTimeAsync(1000);
    expect(openURL).toHaveBeenCalledTimes(1);
    void openSearch(SOUGHT);
    await jest.advanceTimersByTimeAsync(1000);
    expect(openURL).toHaveBeenCalledTimes(2);
  });
});
