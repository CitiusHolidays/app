import type { PlanStep } from '@/features/plan/day-plan';

import { onScreen, type Tile, tileName, tilesOf } from './camera';
import { askedOf, keptView, MAP_OPEN, openingOf, placeOfDay, tilesOfTrip, townsOf, tripToPlace, viewOf, wholeView, wordsOf } from './trip-map';

const DAL = { lat: 34.114, lng: 74.87, name: 'Dal Lake' };
const NISHAT = { lat: 34.125, lng: 74.88, name: 'Nishat Bagh' };
const GULMARG = { lat: 34.05, lng: 74.384, name: 'Gulmarg' };
const text = (day: number, words: string): PlanStep => ({ date: 0, dayLabel: `Day ${day}`, key: `day-${day}-${day - 1}`, state: 'upcoming', text: words });
const STEPS = [text(1, 'Shikara ride on Dal Lake. 15:00 Nishat Bagh.'), text(2, 'Drive to Gulmarg')];
const PLACES = { 'day-1-0-0': DAL, 'day-1-0-1': NISHAT, 'day-2-1-0': GULMARG };

describe('a trip on the map', () => {
  it('asks for each line of each dated day, with the office’s own words for the map only where the server sent them', () => {
    const own: PlanStep = { ...text(3, ''), stops: [{ end: null, key: 'day-3-2-a', mapQuery: 'Nishat Bagh, Srinagar', minutes: null, note: null, place: 'Mughal gardens', stay: false, time: null }], title: 'Srinagar' };
    expect(tripToPlace([{ ...text(0, 'Welcome'), dayLabel: null }, STEPS[1]!, own], 'Kashmir').days).toEqual([
      [{ key: 'day-2-1-0', map: null, words: 'Drive to Gulmarg' }],
      [
        { key: 'day-3-2-title', map: null, title: true, words: 'Srinagar' },
        { key: 'day-3-2-a', map: 'Nishat Bagh, Srinagar', words: 'Mughal gardens' },
      ],
    ]);
  });

  it('puts a day where its title says, else at its first stop with a place', () => {
    expect(placeOfDay(STEPS[0]!, PLACES)).toBe(DAL);
    expect(placeOfDay(STEPS[0]!, { ...PLACES, 'day-1-0-title': GULMARG })).toBe(GULMARG);
    expect(placeOfDay(STEPS[1]!, { 'day-1-0-0': DAL })).toBeNull();
    // Day 1 is not day 11.
    expect(placeOfDay(text(1, ''), { 'day-11-10-0': DAL })).toBeNull();
  });

  it('keeps every file that any card’s map is drawn from, at either size of the pager', () => {
    const width = 370;
    const kept = new Set(tilesOfTrip(STEPS, PLACES, { height: 844, width: 390 }, width).map(tileName));
    for (const group of [[DAL, GULMARG], [DAL, NISHAT], [GULMARG]]) {
      for (const point of group) {
        for (const [height, open] of [[336, MAP_OPEN.usual], [180, MAP_OPEN.low]] as const) {
          for (const tile of tilesOf(viewOf(point, group, { height, open, width }), width, height)) expect(kept).toContain(tileName(tile));
        }
      }
    }
    expect(kept.size).toBeLessThan(80);
  });

  it('takes a changed plan, destination or list of places for a new question', () => {
    const asked = askedOf(tripToPlace(STEPS, 'Kashmir'), 'one');
    expect(askedOf(tripToPlace(STEPS, 'Kashmir'), 'one')).toBe(asked);
    expect(askedOf(tripToPlace(STEPS.slice(1), 'Kashmir'), 'one')).not.toBe(asked);
    expect(askedOf(tripToPlace(STEPS, 'Goa'), 'one')).not.toBe(asked);
    expect(askedOf(tripToPlace(STEPS, 'Kashmir'), 'two')).not.toBe(asked);
  });

  it('holds, with no line, a large map with no hole in it anywhere it can be moved, on any phone and at any text size', () => {
    const holes: string[] = [];
    let closer = 0;
    for (const phone of [{ height: 667, width: 375 }, { height: 844, width: 390 }, { height: 915, width: 412 }, { height: 800, width: 360 }]) {
      const kept = new Set(tilesOfTrip(STEPS, PLACES, phone, phone.width - 32).map(tileName));
      const isKept = (tiles: readonly Tile[]) => tiles.every((tile) => kept.has(tileName(tile)));
      for (const group of [[DAL, GULMARG], [DAL, NISHAT], [GULMARG]]) {
        for (const point of group) {
          for (const foot of [170, 215, 260, 340, 420]) {
            const room = { ...phone, open: phone.height - foot };
            const large = keptView(point, group, room, isKept);
            if (!large) {
              holes.push(`${point.name} on ${phone.width}x${phone.height}: no map`);
              continue;
            }
            if (large.view.zoom > viewOf(point, group, room).zoom) closer += 1;
            const [west, south, east, north] = large.bounds;
            // At the corners of where its middle can go, and closer in, it is drawn from files that are there.
            for (const [lat, lng] of [[south, west], [south, east], [north, west], [north, east], [large.view.lat, large.view.lng]] as const) {
              for (const zoom of [large.view.zoom, large.view.zoom + 2]) if (!isKept(tilesOf({ lat, lng, zoom }, phone.width - 0.01, phone.height - 0.01, large.deepest))) holes.push(`${point.name} on ${phone.width}x${phone.height} with ${foot}`);
            }
          }
        }
      }
    }
    expect(holes).toEqual([]);
    // Nearly always it opens as it does with a line.
    expect(closer).toBeLessThan(20);
  });

  it('opens the town a line is about, and has the maps app look for any other place in the town it is in', () => {
    const near = { lat: DAL.lat, lng: DAL.lng, reach: 20 };
    const town = { ...DAL, loose: true, name: 'Srinagar', said: ['Srinagar', 'Kashmir'] } as const;
    expect(openingOf({ mapQuery: 'Gulmarg' }, GULMARG)).toEqual({ at: GULMARG, query: 'Gulmarg' });
    expect(openingOf({ mapQuery: 'Mughal gardens' }, town)).toEqual({ near, query: 'Mughal gardens, Srinagar, Kashmir' });
    // What the name says already is not said twice, and the town is called as the plan calls it.
    expect(openingOf({ mapQuery: 'Srinagar Golf Club' }, town)).toEqual({ near, query: 'Srinagar Golf Club, Kashmir' });
    expect(openingOf({ mapQuery: 'Zoo, Trivandrum' }, { ...town, name: 'Thiruvananthapuram', said: ['Trivandrum', 'Kerala'] })?.query).toBe('Zoo, Trivandrum, Kerala');
    // In a town that only its day names, it has no search.
    expect(openingOf({ mapQuery: 'Mughal gardens' }, { ...DAL, loose: true, name: 'Srinagar' }, 'ios')).toBeNull();
    // "Breakfast" names nothing to look for.
    expect(openingOf({ mapQuery: null }, town)).toBeNull();
  });

  it('sees every town of the trip in one view, each once, in the open part of the panel, and keeps its files', () => {
    const room = { height: 420, open: MAP_OPEN.usual, width: 370 };
    const places = { ...PLACES, 'day-1-0-1': DAL, 'day-2-1-1': { ...GULMARG, lat: 31.1, lng: 77.17, name: 'Shimla' } };
    const towns = townsOf(STEPS, places);
    expect(towns.map(({ name }) => name)).toEqual(['Dal Lake', 'Gulmarg', 'Shimla']);
    const view = wholeView(towns, room);
    for (const town of towns) {
      const { x, y } = onScreen(town, view, room.width, room.height);
      expect(x).toBeGreaterThan(20);
      expect(x).toBeLessThan(room.width - 20);
      expect(y).toBeGreaterThan(15);
      expect(y).toBeLessThan(room.open - 15);
    }
    const kept = new Set(tilesOfTrip(STEPS, places, { height: 844, width: 390 }, room.width).map(tileName));
    for (const tile of tilesOf(view, room.width, room.height)) expect(kept).toContain(tileName(tile));
  });

  it('offers no search on an iPhone for a place whose town is not certain', () => {
    expect(openingOf({ mapQuery: 'Mehtab Bagh' }, null, 'ios')).toBeNull();
    expect(openingOf({ mapQuery: 'Mehtab Bagh' }, null, 'android')).toEqual({ query: 'Mehtab Bagh' });
  });
});

describe('what the pager writes on its pins', () => {
  // The same draws every run.
  let state = 7;
  const draw = () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };

  it.each([true, false])('numbers every pin in its middle, and writes no name over another name or pin (low: %s)', (low) => {
    const room = { height: low ? 180 : 336, low, width: 370 };
    let written = 0;
    for (let turn = 0; turn < 400; turn += 1) {
      const pins = Array.from({ length: 1 + Math.floor(draw() * 9) }, (_, index) => ({
        key: `${index}`,
        lat: 34.1 + draw() * 0.06,
        lng: 74.8 + draw() * 0.09,
        name: 'Shankaracharya temple on its hill'.slice(0, Math.floor(draw() * 34)),
        number: index + 1,
      }));
      const view = viewOf(pins[0]!, pins, { height: room.height, open: low ? MAP_OPEN.low : MAP_OPEN.usual, width: room.width });
      const words = wordsOf(pins, view, room);
      expect(words.map(({ number }) => number)).toEqual(pins.map(({ number }) => String(number)));
      words.forEach(({ x, y }, index) => expect({ x, y }).toEqual(onScreen(pins[index]!, view, room.width, room.height)));
      expect(words[0]!.name?.text ?? '').toBe(pins[0]!.name);
      const boxes = words.flatMap(({ name }) => {
        if (!name) return [];
        const wide = Math.min(name.width, name.text.length * 7.4);
        const left = low ? name.left : name.left + (name.width - wide) / 2;
        return [{ bottom: name.top + (name.text.length * 7.4 > name.width ? 36 : 18), left, right: left + wide, top: name.top }];
      });
      written += boxes.length;
      boxes.forEach((box, at) => {
        for (const other of boxes.slice(at + 1)) expect(box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top).toBe(true);
        // The page's own name may cross a pin close by; no other name does.
        if (at > 0 || !pins[0]!.name) for (const { x, y } of words) expect(x + 13 <= box.left || box.right <= x - 13 || y + 13 <= box.top || box.bottom <= y - 13).toBe(true);
      });
    }
    expect(written).toBeGreaterThan(500);
  });
});
