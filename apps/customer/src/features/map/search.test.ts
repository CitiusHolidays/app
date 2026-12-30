import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { mapsAppUrl } from './links';
import { kilometres, type Names } from './place';
import { findNames, namesFrom, placesQuery } from './places-list';
import { aimed, hasPostCode, searchKeys, type Sought, useHotelSearch, useSearches } from './search';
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
      expect(query).toBe(sought.query);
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
  });

  it.each([
    ['Kashmir', 'ITC Maurya', 'New Delhi'],
    ['Bali', 'Hilton Orchard', 'Singapore'],
    // Dwarka is a part of Delhi too, and Boston is in England.
    ['Delhi', 'Radisson Blu', 'Dwarka'],
    ['Delhi, Agra, Jaipur', 'Radisson Blu', 'Dwarka'],
    ['England', 'Hotel', 'Boston'],
  ])('starts nowhere for a town outside the trip by its name alone: %s, %s, %s', (destination, query, city) => {
    expect(aim({ destination, query, said: [city] })).toEqual({ near: null, query });
    expect(aim({ destination, query: `${query}, ${city}` })).toEqual({ near: null, query: `${query}, ${city}` });
  });

  it.each(['India', 'North India', 'Delhi', 'Gujarat'])('starts nowhere when an address names two towns far from each other: %s', (destination) => {
    expect(aim({ destination, query: 'Radisson Blu', said: ['Dwarka', 'Sector 13, Dwarka, New Delhi 110075'] })).toEqual({ near: null, query: 'Radisson Blu' });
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
  ])('starts nowhere where the town is not certain: %s, %s, %s', (destination, query, city) => {
    expect(aim({ destination, query, said: [city] })).toEqual({ near: null, query });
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
});

describe('a postal code in an address', () => {
  it.each([
    'Sector 21, Dwarka, New Delhi, Delhi 110075', 'Sector 13 110075', 'Jalna Road, Aurangabad 431 003', 'Dal Lake Srinagar-190001', '525 SW Morrison, Portland, OR 97204', 'Portland, OR 97204-1234',
    '1 Horse Guards, London SW1A 1AA', 'Coldra Woods, Newport NP201DW', 'माल रोड, अमृतसर १४३००१', 'Fort Road, Agra 282001. Tel 98200 00000',
    'Mumbai 400001\n022 25000001', 'Mumbai 400001\r\n022 25000001', 'Mumbai 400001 (022 25000001)', '022 25000001\nMumbai 400001', 'Tel 022 25000001\n400001 Mumbai',
  ])('is there: %s', (address) => {
    expect(hasPostCode(address)).toBe(true);
  });

  it.each([
    'Taj Road, Agra', 'Plot 4, Agra', 'Flat A1 4th Floor, Agra', 'Khasra 1234567, Agra', '-', '',
    'Taj Road, Agra. Tel 98200 00000', 'Taj Road, Agra 98200 00000', 'Taj Road +91 98200-00000', 'Taj Road, +91 562 223 1234', 'Taj Road (0562) 223456', 'Taj Road, Phone: 223456', 'Taj Road, Tel. no. 223 456', 'Taj Road, ९८२०० ०००००', 'Taj Road, 9820000000',
    'NO B12 2ND FLOOR, MG ROAD, UDAIPUR', 'FLAT C4 5TH CROSS', 'SHOP E1 1ST FLOOR', 'SHOP E1 3RD FLOOR', 'Taj Road, Tel 0562 (223456)', 'Taj Road 0562 (223456)', 'Taj Road (98200 00000)',
  ])('is not, nor is a telephone number one: %s', (address) => {
    expect(hasPostCode(address)).toBe(false);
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

    const AT = { agra: [27.18, 78.02], aurangabad: [19.88, 75.32], aurangabadBihar: [24.75, 84.37], jaipur: [26.915, 75.82], jodhpur: [26.2944, 73.0278], kalka: [30.83, 76.93], kochi: [9.9667, 76.2833], kumily: [9.6167, 77.15], niagara: [43.0939, -79.0169], niagaraOntario: [43.1167, -79.0667], singapore: [1.2868, 103.855], srinagar: [34.0911, 74.8061] } as const;
    it.each([
      ['Kashmir', 'Lake View Houseboats', 'Srinagar', 'Boulevard Road', 'Lake View Houseboats, Boulevard Road, Srinagar', AT.srinagar],
      ['Kashmir', 'Lake View Houseboats', 'Srinagar', 'Boulevard Road\nSrinagar', 'Lake View Houseboats, Boulevard Road, Srinagar', AT.srinagar],
      ['Rajasthan and Agra', 'ITC Mughal', 'Agra', 'Taj Ganj', 'ITC Mughal, Taj Ganj, Agra', AT.agra],
      ['Rajasthan', 'Hotel Sagar', 'Jodhpur', 'Fort Road, Jodhpur, Rajasthan', 'Hotel Sagar, Fort Road, Jodhpur, Rajasthan', AT.jodhpur],
      ['Rajasthan', 'Hotel Agra Palace', null, 'Agra Road, Jaipur', 'Hotel Agra Palace, Agra Road, Jaipur', AT.jaipur],
      ['Singapore', 'Hilton Orchard', 'Singapore', 'Orchard Road', 'Hilton Orchard, Orchard Road, Singapore', AT.singapore],
      ['Kerala', 'Hotel Sagar', 'Cochin', 'MG Road, Kochi, Kerala', 'Hotel Sagar, MG Road, Kochi, Kerala, Cochin', AT.kochi],
      // Near a border, and with another of the name over it.
      ['Munnar & Thekkady', 'Spice Village', 'Kumily', 'Thekkady Road', 'Spice Village, Thekkady Road, Kumily', AT.kumily],
      ['Munnar & Thekkady', 'Spice Village', 'Kumily', 'Thekkady Road, Kumily, Kerala', 'Spice Village, Thekkady Road, Kumily, Kerala', AT.kumily],
      ['Himachal Pradesh', 'Hotel Sagar', 'Kalka', 'Railway Road', 'Hotel Sagar, Railway Road, Kalka', AT.kalka],
      ['Himachal Pradesh', 'Hotel Sagar', 'Kalka', 'Railway Road, Kalka, Haryana', 'Hotel Sagar, Railway Road, Kalka, Haryana', AT.kalka],
      ['USA & Canada', 'Hilton', null, '6755 Fallsview Blvd, Niagara Falls', 'Hilton, 6755 Fallsview Blvd, Niagara Falls', AT.niagara],
      ['USA & Canada', 'Hilton', 'Niagara Falls', '6755 Fallsview Blvd, Niagara Falls, Ontario', 'Hilton, 6755 Fallsview Blvd, Niagara Falls, Ontario', AT.niagaraOntario],
      ['Maharashtra', 'Hotel Sagar', 'Aurangabad', 'Station Road', 'Hotel Sagar, Station Road, Aurangabad', AT.aurangabad],
      ['Bihar', 'Hotel Sagar', 'Aurangabad', 'Station Road', 'Hotel Sagar, Station Road, Aurangabad', AT.aurangabadBihar],
      // The address may mean another place than the list: no start.
      ['Maharashtra', 'Hotel Sagar', 'Aurangabad', 'Station Road, Aurangabad, Bihar', 'Hotel Sagar, Station Road, Aurangabad, Bihar', null],
      ['Bihar', 'Hotel Sagar', 'Aurangabad', 'Station Road, Aurangabad Maharashtra', 'Hotel Sagar, Station Road, Aurangabad Maharashtra, Aurangabad', null],
      ['Maharashtra', 'Hotel Sagar', 'Aurangabad', 'Station Road, Aurangabad Bihar', 'Hotel Sagar, Station Road, Aurangabad Bihar, Aurangabad', null],
      ['Maharashtra', 'Hotel Sagar', 'Aurangabad', 'Station Road Bihar', 'Hotel Sagar, Station Road Bihar, Aurangabad', null],
      ['USA & Canada', 'Hilton', 'Niagara Falls', '6755 Fallsview Blvd, Niagara Falls, ON L2G 3W7', 'Hilton, 6755 Fallsview Blvd, Niagara Falls, ON L2G 3W7', null],
      ['India', 'Hotel Sagar', 'Aurangabad', 'Station Road', 'Hotel Sagar, Station Road, Aurangabad', null],
      ['USA & Canada', 'Hilton', 'Niagara Falls, ON', '6755 Fallsview Blvd', 'Hilton, 6755 Fallsview Blvd, Niagara Falls, ON', null],
      ['USA & Canada', 'Hilton', 'Niagara Falls', '6755 Fallsview Blvd, ON', 'Hilton, 6755 Fallsview Blvd, ON, Niagara Falls', null],
      ['Uttarakhand', 'Hotel Sagar', 'Srinagar, Jammu & Kashmir', 'Boulevard Road', 'Hotel Sagar, Boulevard Road, Srinagar, Jammu & Kashmir', null],
      ['Uttarakhand', 'Hotel Sagar', null, 'Station Road, J&K, Srinagar', 'Hotel Sagar, Station Road, J&K, Srinagar', null],
      ['Chhattisgarh', 'Hotel Sagar', 'Bilaspur', 'Station Road, HP', 'Hotel Sagar, Station Road, HP, Bilaspur', null],
      ['Chhattisgarh', 'Hotel Sagar', 'Bilaspur', 'Station Road HP', 'Hotel Sagar, Station Road HP, Bilaspur', null],
      ['USA', 'Hilton', 'Boston', 'High Street, Lincolnshire', 'Hilton, High Street, Lincolnshire, Boston', null],
      ['England', 'Hilton', 'London (ON)', '325 Dundas Street', 'Hilton, 325 Dundas Street, London (ON)', null],
      // Streets, and the town's own state before it or beside the city.
      ['Kashmir', 'Hotel Sagar', 'Srinagar, Jammu and Kashmir', 'Boulevard Road, Ward 3', 'Hotel Sagar, Boulevard Road, Ward 3, Srinagar, Jammu and Kashmir', AT.srinagar],
      ['Uttarakhand', 'Hotel Sagar', null, 'Station Road, Kashmir, Srinagar', 'Hotel Sagar, Station Road, Kashmir, Srinagar', AT.srinagar],
    ] as const)('search for a hotel by the office’s words alone, from its town where the address leaves no other: %s, %s, %s, %s', async (destination, query, city, address, words, at) => {
      const open = await hotel(destination, query, city, address);
      expect(open?.query).toBe(words);
      expect(open?.near && [open.near.lat, open.near.lng]).toEqual(at && [expect.closeTo(at[0], 2), expect.closeTo(at[1], 2)]);
    });

    it.each(['14 MG Road Udaipur', '14 MG Road, Fateh Sagar Udaipur', 'Sector 17 Chandigarh', '3 Lake Road New Delhi'])('read the town at the end of an address without a comma: %s', async (address) => {
      for (const destination of ['Rajasthan', 'India']) expect(await hotel(destination, 'Hotel Raj', null, address)).toEqual({ near: null, query: `Hotel Raj, ${address}` });
    });

    it('search for a hotel with a postal code by its name and address alone, in a certain town too', async () => {
      expect(await hotel('Kashmir', 'Lake View Houseboats', 'Srinagar', 'Boulevard Road, Srinagar 190001')).toEqual({ near: null, query: 'Lake View Houseboats, Boulevard Road, Srinagar 190001' });
    });

    it.each([
      ['Delhi', 'Radisson Blu', 'Dwarka', 'Sector 13, Dwarka, New Delhi 110075', 'Radisson Blu, Sector 13, Dwarka, New Delhi 110075'],
      ['Delhi', 'Radisson Blu', 'New Delhi', 'Sector 13, Dwarka, New Delhi', 'Radisson Blu, Sector 13, Dwarka, New Delhi'],
      ['Kashmir', 'ITC Maurya', 'New Delhi', 'Sardar Patel Marg, New Delhi', 'ITC Maurya, Sardar Patel Marg, New Delhi'],
      ['Rajasthan', 'Hotel Lake View', 'Udaipur', 'Station Road', 'Hotel Lake View, Station Road, Udaipur'],
      // No city beside it: a town in the address does, or a postal code.
      ['Rajasthan', 'Hotel Lake View', null, 'Station Road, Udaipur', 'Hotel Lake View, Station Road, Udaipur'],
      ['Rajasthan', 'Hotel Lake View', null, 'Station Road 313001', 'Hotel Lake View, Station Road 313001'],
      // A line break is a comma.
      ['North India', 'Hotel Sagar', 'Bilaspur', 'Bilaspur,\nHimachal Pradesh 174001', 'Hotel Sagar, Bilaspur, Himachal Pradesh 174001'],
      ['Rajasthan', 'Hotel Lake View', 'Udaipur', '12 Lake Road\nUdaipur 313001', 'Hotel Lake View, 12 Lake Road, Udaipur 313001'],
      // The address stays whole, whatever the name says of it.
      ['Delhi', 'Vivanta New Delhi, Dwarka', 'New Delhi', 'Metro Station Complex, Sector 21, Dwarka, New Delhi, Delhi 110075', 'Vivanta New Delhi, Dwarka, Metro Station Complex, Sector 21, Dwarka, New Delhi, Delhi 110075'],
      ['USA', 'The Nines, Portland', 'Portland', '525 SW Morrison, Portland, OR 97204', 'The Nines, Portland, 525 SW Morrison, Portland, OR 97204'],
      ['North India', 'Hotel Sagar', 'Bilaspur', 'Jagmal Chowk, Bilaspur Chhattisgarh 495001', 'Hotel Sagar, Jagmal Chowk, Bilaspur Chhattisgarh 495001, Bilaspur'],
      ['Delhi and Jaipur', 'Hotel Sagar', 'Bilaspur', 'Plot #4, Bilaspur-Delhi Road 495001', 'Hotel Sagar, Plot #4, Bilaspur-Delhi Road 495001, Bilaspur'],
      ['North India', 'Hotel Sagar', 'Bilaspur', 'Boulevard, Dal Lake Bilaspur-190001', 'Hotel Sagar, Boulevard, Dal Lake Bilaspur-190001'],
      // The city is added unless a part of the address is it, or ends in it.
      ['Rajasthan', 'Udaipur Inn', 'Udaipur', '12 Lake Road 313001', 'Udaipur Inn, 12 Lake Road 313001, Udaipur'],
      ['Himachal Pradesh', 'Hotel Sagar', 'Bilaspur', '9 Bilaspuri 174001', 'Hotel Sagar, 9 Bilaspuri 174001, Bilaspur'],
      ['Punjab', 'होटल सिटी पार्क', 'अमृतसर', 'माल रोड, अमृतसर १४३००१', 'होटल सिटी पार्क, माल रोड, अमृतसर १४३००१'],
      // Nothing in this plan is in letters the list has.
      ['पंजाब', 'होटल सिटी पार्क', 'अमृतसर', 'माल रोड १४३००१', 'होटल सिटी पार्क, माल रोड १४३००१, अमृतसर'],
    ])('search for a hotel with an address in no certain town by its own words, with nothing of the trip: %s, %s, %s, %s', async (destination, query, city, address, words) => {
      expect(await hotel(destination, query, city, address)).toEqual({ near: null, query: words });
    });

    it.each([
      // In a town that is certain, and in one that is not.
      ['Goa', 'Taj Exotica', 'Benaulim', null],
      ['USA', 'Hilton', 'Newport', ''],
      ['India', 'Radisson Blu', 'Dwarka', null],
      ['India', 'Radisson Blu, Dwarka', null, null],
      ['Rajasthan', 'Hotel Lake View', 'Udaipur', null],
      ['Punjab', 'होटल सिटी पार्क', 'अमृतसर', null],
      // The city again, or nothing, is no address.
      ['Goa', 'Taj Exotica', 'Benaulim', ' benaulim. '],
      ['Goa', 'Taj Exotica', 'Benaulim', 'Benaulim,\nBenaulim'],
      ['Goa', 'Taj Exotica', 'Benaulim', '-'],
      ['Goa', 'Taj Exotica', null, 'Benaulim'],
    ])('are not there for a hotel without an address: %s, %s, %s, %s', async (destination, query, city, address) => {
      expect(await hotel(destination, query, city, address)).toBeNull();
    });

    it.each(['Udaipur', '14 Udaipur', 'Lake View', '14 Lake View', '14 Gandhi Nagar', '14 Sabzi Mandi', 'Call Udaipur', 'Call Udaipur 98200 00000', 'Ask Milan', 'Station Road', 'Station Road, Old Town', 'Station Road, Rajasthan', 'Station Road. Tel 98200 00000', 'Call reception', '-'])('are not there for a hotel whose address says no town, with no city beside it: %s', async (address) => {
      for (const destination of ['Rajasthan', 'Jaipur']) expect(await hotel(destination, 'Hotel Lake View', null, address)).toBeNull();
    });

    it('are not there for a hotel with neither a city nor an address, nor without words for a map', async () => {
      expect(await hotel('Rajasthan', 'Hotel Lake View', null, null)).toBeNull();
      expect(await hotel('Rajasthan', 'Hotel Lake View', ' ', '')).toBeNull();
      expect(await hotel('Rajasthan', ' ', 'Udaipur', '12 Lake Road 313001')).toBeNull();
    });

    it('wait for the list for a hotel too', async () => {
      jest.mocked(findNames).mockReturnValue(new Promise(() => undefined));
      expect(await hotel('Kashmir', 'Lake View Houseboats', 'Srinagar', 'Boulevard Road 190001')).toBeNull();
    });

    it('have a hotel’s own words and no more when the list fails, and none where only the list could tell the town', async () => {
      jest.mocked(findNames).mockRejectedValue(new Error('No list of places'));
      expect(await hotel('Kashmir', 'Lake View Houseboats', 'Srinagar', 'Boulevard Road')).toEqual({ near: null, query: 'Lake View Houseboats, Boulevard Road, Srinagar' });
      expect(await hotel('Kashmir', 'Lake View Houseboats', null, 'Boulevard Road, Srinagar 190001')).toEqual({ near: null, query: 'Lake View Houseboats, Boulevard Road, Srinagar 190001' });
      expect(await hotel('Kashmir', 'Lake View Houseboats', null, 'Boulevard Road, Srinagar')).toBeNull();
      expect(await hotel('Kashmir', 'Lake View Houseboats', 'Srinagar', null)).toBeNull();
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
