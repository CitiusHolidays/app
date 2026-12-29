import { Linking } from 'react-native';

import { mapsAppUrl, openPlace, webMapUrl } from './links';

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
});
