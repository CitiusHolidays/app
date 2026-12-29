import { lineWidth } from './name-width';
import { nextName, placeOf } from './next-name';

const photo = (path: string) => ({ path, placeholder: 'x' });
const to = (destination: string, path?: string) => ({ cover: path ? photo(path) : null, destination });
const JAPAN = '/images/destinations/japan.webp';
/** The room beside the front trip on a 402 phone. */
const ROOM = 86;

describe("the next trip's small name", () => {
  it('says the place whole, as in the approved picture, not the start of a longer name', () => {
    expect(nextName(to('Japan: Tokyo and Kyoto', JAPAN), ROOM, 1)).toEqual({ name: 'Japan', size: 27 });
    expect(nextName(to('Japan: Tokyo and Kyoto'), ROOM, 1).name).toBe('Japan');
    expect(nextName(to('जापान: टोक्यो और क्योटो', JAPAN), ROOM, 1).name).toBe('जापान');
  });

  it('takes the place from the photo the trip carries', () => {
    expect(nextName(to('Bali, Indonesia', '/images/event-photo-booth/bali.webp'), ROOM, 1).name).toBe('Bali');
    expect(nextName(to('Santorini and Athens', '/gallery/account/amalfi-santorini/santorini.webp'), ROOM, 1).name).toBe('Santorini');
    expect(placeOf(to('Sri Lanka, Colombo', '/images/destinations/sri-lanka.webp'))).toBe('Sri Lanka');
  });

  it('never names a place the destination does not open with', () => {
    expect(placeOf(to('Tokyo and Kyoto', JAPAN))).toBeNull();
    expect(placeOf(to('Amalfi Coast, Positano and Santorini', '/gallery/account/amalfi-santorini/positano.webp'))).toBeNull();
    expect(placeOf(to('Balinese temples', '/images/event-photo-booth/bali.webp'))).toBeNull();
    expect(placeOf(to('कश्मीर और लद्दाख', '/images/destinations/kashmir.webp'))).toBeNull();
    expect(placeOf(to(': Tokyo', JAPAN))).toBeNull();
    expect(placeOf(to(''))).toBeNull();
  });

  it('takes no group or day before a colon for a place', () => {
    const bali = '/images/event-photo-booth/bali.webp';
    for (const destination of ['Group 2: Bali', 'Day 1: Agra', 'Batch B02: Bali', 'दिन १: आगरा']) expect(placeOf(to(destination, bali))).toBeNull();
    expect(nextName(to('Group 2: Bali', bali), ROOM, 1).name).toBe('Group 2…');
    // The photo still decides.
    expect(placeOf(to('Bali 2027: Ubud', bali))).toBe('Bali');
    expect(placeOf(to('Japan: 8 days', JAPAN))).toBe('Japan');
  });

  it('leaves a name that fits alone', () => {
    for (const name of ['Japan', 'Rishikesh', 'जापान']) expect(nextName(to(name), ROOM, 1).name).toBe(name);
  });

  it('cuts a place that is not known at a word, in English and Hindi', () => {
    expect(nextName(to('Goa and Hampi'), ROOM, 1).name).toBe('Goa and…');
    expect(nextName(to('Coorg, Hampi and Mysuru'), ROOM, 1).name).toBe('Coorg…');
    expect(nextName(to('गोवा और हम्पी'), ROOM, 1).name).toMatch(/^गोवा( और)?…$/);
  });

  it('leaves a first word too long for the room to the phone, which cuts it as before', () => {
    expect(nextName(to('Thiruvananthapuram and Kovalam'), ROOM, 1)).toEqual({ name: 'Thiruvananthapuram and Kovalam', size: 20 });
  });

  it('shows whole words of the destination that fit, or all of it, for every mix of names, rooms and text sizes', () => {
    const names = ['Goa', 'Japan', 'Sri Lanka', 'Abu Dhabi', 'Thiruvananthapuram', 'कश्मीर', 'सेंटोरिनी'];
    const joins = [': ', ', ', ' and ', ' & ', ' - ', ' और ', ' '];
    const covers = [undefined, JAPAN, '/images/destinations/sri-lanka.webp'];
    for (const first of names) for (const second of names) for (const join of joins) for (const cover of covers) for (const room of [68, 86, 126]) for (const scale of [1, 1.1]) {
      const destination = `${first}${join}${second}`;
      const { name, size } = nextName(to(destination, cover), room, scale);
      const said = name.replace(/…$/, '');
      expect(destination.startsWith(said)).toBe(true);
      // It ends where a word ends.
      expect(destination.slice(said.length)).toMatch(/^($|[\s:,&-])/);
      const fits = lineWidth(name) * size * scale <= room;
      // Only where the first word does not fit, dots and all, is it left to the phone.
      if (!fits) expect(lineWidth(`${destination.split(/[\s:,]/)[0]}…`) * size * scale).toBeGreaterThan(room);
    }
  });
});
