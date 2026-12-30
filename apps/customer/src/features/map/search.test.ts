import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { mapsAppUrl, webMapUrl } from './links';
import { kilometres, type Names } from './place';
import { findNames, namesFrom, placesQuery } from './places-list';
import { aimed, searchKeys, type Sought, useHotelSearch, useSearches } from './search';
import { openingOf } from './trip-map';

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
    ['India', 'Jaipur', 26.92, 75.82],
    ['Rajasthan', 'Jodhpur', 26.29, 73.03],
    ['Tripura', 'Udaipur', 23.53, 91.49],
    ['Maharashtra', 'Aurangabad', 19.88, 75.33],
    ['Bihar', 'Aurangabad', 24.75, 84.37],
    ['Hyderabad', 'Hyderabad', 17.37, 78.47],
    ['Kerala', 'Kochi', 9.94, 76.26],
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
    // A town outside the trip, only with its state or country beside it.
    ['Kashmir', 'ITC Maurya', ['New Delhi', 'Sardar Patel Marg, New Delhi, Delhi'], 28.63, 77.22],
    ['Bali', 'Ibis', ['Bangkok', 'Sukhumvit, Bangkok, Thailand'], 13.75, 100.52],
    ['Andhra Pradesh', HOTEL, ['Srinagar', 'Boulevard Road, Srinagar, Kashmir 190001'], 34.09, 74.81],
    ['Kerala', HOTEL, ['Srinagar', 'NH 7, Srinagar, Uttarakhand'], 30.22, 78.79],
    ['Delhi', 'Radisson Blu', ['Dwarka', 'Dwarka, Gujarat'], 22.24, 68.97],
  ])('starts in the hotel’s own city out of the trip when its state or country is written: %s, %s, %s', (destination, query, said, lat, lng) => {
    const aimedAt = aim({ destination, query, said });
    expect(kilometres(aimedAt.near!, { lat, lng })).toBeLessThan(6);
    // Not a word of the trip.
    expect(aimedAt.query).toBe(`${query}, ${said[0]}`);
  });

  it.each([
    ['Kashmir', 'ITC Maurya', 'New Delhi'],
    ['Bali', 'Hilton Orchard', 'Singapore'],
    // Dwarka is a part of Delhi too, and Boston is in England.
    ['Delhi', 'Radisson Blu', 'Dwarka'],
    ['Delhi, Agra, Jaipur', 'Radisson Blu', 'Dwarka'],
    ['England', 'Hotel', 'Boston'],
  ])('starts nowhere for a town outside the trip by its name alone: %s, %s, %s', (destination, query, city) => {
    expect(aim({ destination, query, said: [city] })).toEqual({ near: null, query: `${query}, ${city}` });
    expect(aim({ destination, query: `${query}, ${city}` })).toEqual({ near: null, query: `${query}, ${city}` });
  });

  it.each(['India', 'North India', 'Delhi', 'Gujarat'])('starts nowhere when an address names two towns far from each other: %s', (destination) => {
    expect(aim({ destination, query: 'Radisson Blu', said: ['Dwarka', 'Sector 13, Dwarka, New Delhi 110075'] })).toEqual({ near: null, query: 'Radisson Blu, Dwarka' });
  });

  it('starts at the town that a sight’s own name holds', () => {
    expect(kilometres(aim({ destination: 'Japan', query: 'Kyoto Station' }).near!, { lat: 35.01, lng: 135.77 })).toBeLessThan(6);
    expect(aim({ destination: 'Bali', query: 'Kyoto Station' }).near).toBeNull();
  });

  it('goes by the last town of an address, and by no other when that one is not certain', () => {
    // Dwarka of Gujarat is in this trip; this one is a part of Delhi.
    expect(aim({ destination: 'Gujarat', query: 'Radisson Blu, Dwarka, New Delhi' }).near).toBeNull();
    expect(aim({ destination: 'Gujarat', query: 'Radisson Blu, Dwarka, Delhi' }).near).toBeNull();
    expect(kilometres(aim({ destination: 'Gujarat', query: 'Hotel Dwarkadhish, Dwarka' }).near!, { lat: 22.24, lng: 68.97 })).toBeLessThan(6);
  });

  it.each([
    // The list cannot tell which town this is.
    ['Pakistan', HOTEL, 'Hyderabad'],
    ['United Kingdom', HOTEL, 'Richmond'],
    // Several towns of the country have the name.
    ['India', HOTEL, 'Srinagar'],
    ['Rajasthan', HOTEL, 'Udaipur'],
    ['North India', HOTEL, 'Chamba'],
    ['England', HOTEL, 'Newport'],
    ['Japan', HOTEL, 'Kochi'],
    ['North India', HOTEL, 'Bilaspur'],
    ['Santorini and Athens', HOTEL, 'Quexley'],
    // A name in letters the list does not have is a city all the same.
    ['कश्मीर', 'होटल हीवन', 'श्रीनगर'],
    ['Rajasthan', 'लेक व्यू होटल', 'उदयपुर'],
  ])('sends the name and its city, to no spot, where the town is not certain: %s, %s, %s', (destination, query, city) => {
    expect(aim({ destination, query, said: [city] })).toEqual({ near: null, query: `${query}, ${city}` });
  });

  it.each([
    ['Rajasthan and Agra', 'ITC Mughal, Agra', 27.18, 78.02],
    ['Thailand', 'Bangkok Hospital, Pattaya', 12.95, 100.89],
    ['Kerala', 'Taj Hotel, MG Road, Bangalore, Karnataka', 12.98, 77.59],
  ])('adds nothing to a name that holds its town, and starts there: %s, %s', (destination, query, lat, lng) => {
    const aimedAt = aim({ destination, query });
    expect(aimedAt.query).toBe(query);
    expect(kilometres(aimedAt.near!, { lat, lng })).toBeLessThan(6);
  });

  it.each([
    // A town in a name is no address, of the trip or not.
    ['Italy: Florence', 'Trattoria Napoli'],
    ['Italy', 'Trattoria Napoli'],
    ['Thailand', 'Novotel Bangkok'],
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

describe('the buttons of a page', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });
  const HOSPITAL: Sought = { destination: 'Kashmir', query: 'SMHS Hospital, Srinagar' };
  const buttons = async (places: Parameters<typeof useSearches>[0]) => (await renderHook(() => useSearches(places))).result;
  /** A hotel's button, once the list has answered. */
  const hotel = async (destination: string, query: string, city: string | null, address: string | null) => {
    const { result } = await renderHook(() => useHotelSearch({ destination, query, said: [city, address] }));
    await act(async () => undefined);
    return result.current;
  };

  describe.each(['ios', 'android'] as const)('on %s', (phone) => {
    beforeEach(() => {
      Platform.OS = phone;
      jest.mocked(findNames).mockImplementation(async (keys) => find(keys));
    });

    it('start in the town that is written of a hospital or a sight', async () => {
      const found = await buttons([HOSPITAL, { destination: 'Rajasthan and Agra', query: 'Mehtab Bagh, Agra' }]);
      await waitFor(() => expect(found.current[0]).toMatchObject({ near: { lat: 34.0911 }, query: 'SMHS Hospital, Srinagar' }));
      expect(found.current.slice(1)).toMatchObject([{ near: { lat: 27.18 }, query: 'Mehtab Bagh, Agra' }]);
    });

    it('are not there where no town is certain, which a maps app may look for anywhere', async () => {
      const found = await buttons([HOSPITAL, { destination: 'Kashmir', query: 'City Hospital' }, { destination: 'Rajasthan and Agra', query: 'Mehtab Bagh' }, null, { ...HOSPITAL, query: ' ' }]);
      await waitFor(() => expect(found.current[0]).not.toBeNull());
      expect(found.current.slice(1)).toEqual([null, null, null, null]);
    });

    it('are not there until the list has answered, nor when it fails', async () => {
      jest.mocked(findNames).mockReturnValue(new Promise(() => undefined));
      expect((await buttons([HOSPITAL])).current).toEqual([null]);
      jest.mocked(findNames).mockRejectedValue(new Error('No list of places'));
      expect((await buttons([HOSPITAL])).current).toEqual([null]);
    });

    it('start in a hotel’s own town where that is certain', async () => {
      const near = { lat: 34.0911, lng: 74.8061, reach: 20 };
      expect(await hotel('Kashmir', 'Lake View Houseboats', 'Srinagar', null)).toEqual({ near, query: 'Lake View Houseboats, Srinagar, Kashmir' });
      expect(await hotel('Kashmir', 'Lake View Houseboats', null, 'Boulevard Road, Srinagar 190001')).toMatchObject({ near });
    });

    it.each([
      ['Delhi', 'Radisson Blu', 'Dwarka', 'Sector 13, Dwarka, New Delhi 110075', 'Radisson Blu, Sector 13, Dwarka, New Delhi 110075'],
      ['Kashmir', 'ITC Maurya', 'New Delhi', 'Sardar Patel Marg, New Delhi', 'ITC Maurya, Sardar Patel Marg, New Delhi'],
      // The number a post office gives says more than the town, a line break ends a part, and so does a comma after one.
      ['North India', 'Hotel Sagar', 'Bilaspur', 'Bilaspur,\nHimachal Pradesh 174001', 'Hotel Sagar, Bilaspur, Himachal Pradesh 174001'],
      ['Rajasthan', 'Hotel Lake View', 'Udaipur', '12 Lake Road\nUdaipur 313001', 'Hotel Lake View, 12 Lake Road, Udaipur 313001'],
      // The address stays whole, whatever the name says of it, and the city may be said anywhere in it.
      ['Delhi', 'Vivanta New Delhi, Dwarka', 'New Delhi', 'Metro Station Complex, Sector 21, Dwarka, New Delhi, Delhi 110075', 'Vivanta New Delhi, Dwarka, Metro Station Complex, Sector 21, Dwarka, New Delhi, Delhi 110075'],
      ['USA', 'The Nines, Portland', 'Portland', '525 SW Morrison, Portland, OR 97204', 'The Nines, Portland, 525 SW Morrison, Portland, OR 97204'],
      ['North India', 'Hotel Sagar', 'Bilaspur', 'Jagmal Chowk, Bilaspur Chhattisgarh 495001', 'Hotel Sagar, Jagmal Chowk, Bilaspur Chhattisgarh 495001'],
      ['North India', 'Hotel Sagar', 'Bilaspur', 'Boulevard, Dal Lake Bilaspur-190001', 'Hotel Sagar, Boulevard, Dal Lake Bilaspur-190001'],
      // The city is added where only the name says it, not the address, and never for a part of a word.
      ['Rajasthan', 'Udaipur Inn', 'Udaipur', '12 Lake Road', 'Udaipur Inn, 12 Lake Road, Udaipur'],
      ['Himachal Pradesh', 'Hotel Sagar', 'Bilaspur', '9 Bilaspuri Road', 'Hotel Sagar, 9 Bilaspuri Road, Bilaspur'],
      ['Punjab', 'होटल सिटी पार्क', 'अमृतसर', 'माल रोड, अमृतसर १४३००१', 'होटल सिटी पार्क, माल रोड, अमृतसर १४३००१'],
      ['पंजाब', 'होटल सिटी पार्क', 'अमृतसर', 'माल रोड', 'होटल सिटी पार्क, माल रोड, अमृतसर'],
    ])('search for a hotel in no certain town by its own words, where it has a street or a number: %s, %s, %s, %s', async (destination, query, city, address, words) => {
      expect(await hotel(destination, query, city, address)).toEqual({ query: words });
    });

    it.each([
      ['Rajasthan', 'Hotel Lake View', 'Udaipur', null, 'Hotel Lake View, Udaipur'],
      ['North India', 'Hotel Sagar', 'Bilaspur', 'Bilaspur, Himachal Pradesh', 'Hotel Sagar, Bilaspur, Himachal Pradesh'],
      ['Delhi', 'Radisson Blu, Dwarka', 'Dwarka', null, 'Radisson Blu, Dwarka'],
      ['Punjab', 'होटल सिटी पार्क', 'अमृतसर', null, 'होटल सिटी पार्क, अमृतसर'],
      ['North India', 'Hotel Sagar', null, 'Bilaspur\nHimachal Pradesh', 'Hotel Sagar, Bilaspur, Himachal Pradesh'],
    ])('search for a hotel in no certain town by its name and town, where no more is written: %s, %s, %s, %s', async (destination, query, city, address, words) => {
      expect(await hotel(destination, query, city, address)).toEqual({ query: words });
    });

    it('are not there for a hotel with neither a city nor an address, nor without words for a map', async () => {
      expect(await hotel('Rajasthan', 'Hotel Lake View', null, null)).toBeNull();
      expect(await hotel('Rajasthan', 'Hotel Lake View', ' ', '')).toBeNull();
      expect(await hotel('Rajasthan', ' ', 'Udaipur', '12 Lake Road')).toBeNull();
    });

    it('wait for the list for a hotel too, and have its own words when that fails', async () => {
      jest.mocked(findNames).mockReturnValue(new Promise(() => undefined));
      expect(await hotel('Kashmir', 'Lake View Houseboats', 'Srinagar', 'Boulevard Road 9')).toBeNull();
      jest.mocked(findNames).mockRejectedValue(new Error('No list of places'));
      expect(await hotel('Kashmir', 'Lake View Houseboats', 'Srinagar', 'Boulevard Road 9')).toEqual({ query: 'Lake View Houseboats, Boulevard Road 9, Srinagar' });
    });

    it('let no stop, sight or hospital by with a hotel’s own words, whatever is handed over with it', async () => {
      const like = { destination: 'Rajasthan', query: 'Hotel Lake View', said: ['Udaipur', '12 Lake Road, Udaipur 313001'] };
      const found = await buttons([like, HOSPITAL]);
      await waitFor(() => expect(found.current[1]).not.toBeNull());
      expect(found.current[0]).toBeNull();
      expect(openingOf({ mapQuery: '12 Lake Road, Udaipur 313001' }, null)).toBeNull();
    });
  });
});
