import { Linking, Platform } from 'react-native';

import { mapsAppUrl, openHotel, openPlace, webMapUrl } from './links';

jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));

const FORT = { at: { lat: 26.985899, lng: 75.8507 }, query: 'Amber Fort' };

describe('the way into the maps app', () => {
  it('opens a known place at its own spot, with its name on the pin, and searches for any other', () => {
    expect(mapsAppUrl('ios', FORT)).toBe('https://maps.apple.com/?ll=26.98590,75.85070&q=Amber%20Fort');
    expect(mapsAppUrl('android', FORT)).toBe('geo:26.98590,75.85070?q=26.98590,75.85070(Amber%20Fort)');
    expect(mapsAppUrl('ios', { query: 'SMHS Hospital, Srinagar' })).toBe('https://maps.apple.com/?q=SMHS%20Hospital%2C%20Srinagar');
    expect(mapsAppUrl('android', { query: 'SMHS Hospital, Srinagar' })).toBe('geo:0,0?q=SMHS%20Hospital%2C%20Srinagar');
  });

  it('starts a search where the trip is, by the link each phone knows', () => {
    const search = { near: { lat: 34.0911, lng: 74.8061, reach: 20 }, query: 'Lake View, Srinagar' };
    expect(mapsAppUrl('ios', search, '18.4')).toBe('https://maps.apple.com/search?query=Lake%20View%2C%20Srinagar&center=34.09110,74.80610&span=0.36,0.36');
    expect(mapsAppUrl('ios', search, '26.1')).toBe(mapsAppUrl('ios', search, '18.4'));
    expect(mapsAppUrl('ios', search, '18.3.2')).toBe('https://maps.apple.com/?q=Lake%20View%2C%20Srinagar&sll=34.09110,74.80610');
    expect(mapsAppUrl('android', search)).toBe('geo:34.09110,74.80610?z=11&q=Lake%20View%2C%20Srinagar');
    expect(webMapUrl(search)).toBe('https://www.google.com/maps/search/?api=1&query=Lake%20View%2C%20Srinagar');
  });

  it('keeps a bracket in the name from ending the pin’s name early', () => {
    expect(mapsAppUrl('android', { ...FORT, query: 'Amber (Amer) Fort' })).toBe('geo:26.98590,75.85070?q=26.98590,75.85070(Amber%20%20Amer%20%20Fort)');
  });

  it('goes to the web map on a phone with no maps app, and only there', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('No Activity found to handle Intent')).mockResolvedValue(undefined);
    openPlace(FORT);
    await new Promise(process.nextTick);
    expect(openURL.mock.calls.map(([url]) => url)).toEqual([expect.stringContaining('26.98590,75.85070'), webMapUrl(FORT)]);
    expect(webMapUrl(FORT)).toBe('https://www.google.com/maps/search/?api=1&query=26.98590%2C75.85070');
    openURL.mockClear();
    openPlace({ query: 'Kyoto Station' });
    await new Promise(process.nextTick);
    expect(openURL).toHaveBeenCalledTimes(1);
  });

  it('stays put when the phone can open neither', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockClear().mockRejectedValue(new Error('none'));
    openPlace(FORT);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(openURL).toHaveBeenCalledTimes(2);
  });

  describe('for a hotel', () => {
    const before = Platform.OS;
    afterEach(() => {
      Platform.OS = before;
    });
    const near = { lat: 34.0911, lng: 74.8061, reach: 20 };
    const CODED = { near: null, query: 'Radisson Blu, Plot #4 & 5, Dwarka, New Delhi 110075' };
    const IN_TOWN = { near, query: 'Lake View, Srinagar, Jammu and Kashmir' };
    const opened = async (phone: 'android' | 'ios', open: () => void) => {
      Platform.OS = phone;
      const openURL = jest.spyOn(Linking, 'openURL').mockClear().mockResolvedValue(undefined);
      open();
      await new Promise(process.nextTick);
      return openURL.mock.calls.map(([url]) => url);
    };

    it('is Google’s search on an iPhone, with the words and nothing else', async () => {
      expect(await opened('ios', () => openHotel(CODED))).toEqual(['https://www.google.com/maps/search/?api=1&query=Radisson%20Blu%2C%20Plot%20%234%20%26%205%2C%20Dwarka%2C%20New%20Delhi%20110075']);
      expect(await opened('ios', () => openHotel(IN_TOWN))).toEqual(['https://www.google.com/maps/search/?api=1&query=Lake%20View%2C%20Srinagar%2C%20Jammu%20and%20Kashmir']);
      const link = new URL((await opened('ios', () => openHotel(CODED)))[0]!);
      expect([...link.searchParams]).toEqual([['api', '1'], ['query', CODED.query]]);
      expect(link.hash).toBe('');
    });

    it('is the maps app on Android, from the town where there is one', async () => {
      expect(await opened('android', () => openHotel(CODED))).toEqual(['geo:0,0?q=Radisson%20Blu%2C%20Plot%20%234%20%26%205%2C%20Dwarka%2C%20New%20Delhi%20110075']);
      expect(await opened('android', () => openHotel(IN_TOWN))).toEqual(['geo:34.09110,74.80610?z=11&q=Lake%20View%2C%20Srinagar%2C%20Jammu%20and%20Kashmir']);
    });

    it('is tried once on an iPhone, as any web link', async () => {
      Platform.OS = 'ios';
      const openURL = jest.spyOn(Linking, 'openURL').mockClear().mockRejectedValue(new Error('none'));
      openHotel(CODED);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(openURL).toHaveBeenCalledTimes(1);
    });

    it('leaves every other place to Apple’s maps on an iPhone', async () => {
      for (const place of [FORT, IN_TOWN]) expect(await opened('ios', () => openPlace(place))).toEqual([expect.stringMatching(/^https:\/\/maps\.apple\.com\//)]);
    });
  });
});
