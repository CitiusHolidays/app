import { dayPlan, type PlanStep } from '@/features/plan/day-plan';
import { planSchedule } from '@/features/plan/plan-schedule';

import { onScreen, type Tile, tileName, tilesOf } from './camera';
import { askedOf, heightsOf, keptView, LARGEST_PHONE, MAP_OPEN, MOST_HEIGHTS, MOST_SQUARES, openingOf, placeOfDay, squaresOfTrip, tilesOfTrip, townsOf, tripToPlace, viewOf, wholeView, wordsOf } from './trip-map';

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
    expect(openingOf({ mapQuery: 'Mughal gardens' }, { ...DAL, loose: true, name: 'Srinagar' })).toBeNull();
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

  it('shows the region round a trip of one town, never its streets, on any phone, and keeps its files', () => {
    const jaipur = { lat: 26.915, lng: 75.82, loose: true, name: 'Jaipur' } as const;
    const places = { 'day-1-0-0': { lat: 26.9859, lng: 75.8507, name: 'Amber Fort' }, 'day-1-0-1': { lat: 26.924, lng: 75.8267, name: 'Hawa Mahal' }, 'day-1-0-2': jaipur };
    for (const some of [places, { 'day-1-0-0': jaipur }]) {
      // Its sights are no towns of their own.
      const towns = townsOf(STEPS, some);
      expect(towns).toEqual([jaipur]);
      const asked = new Set(squaresOfTrip(STEPS, some));
      for (const width of [288, 370, 408]) {
        for (const open of Object.values(MAP_OPEN)) {
          const view = wholeView(towns, { height: 336, open, width });
          expect(view.zoom).toBe(6);
          expect(onScreen(jaipur, view, width, 336)).toEqual({ x: expect.closeTo(width / 2, 3), y: expect.closeTo(open / 2, 3) });
          for (const tile of tilesOf(view, width, 336)) expect(asked).toContain(tileName(tile));
        }
      }
    }
    // Forty kilometres on is another town.
    expect(townsOf(STEPS, PLACES).length).toBeGreaterThan(1);
  });

  it('offers no search for a place whose town is not certain', () => {
    expect(openingOf({ mapQuery: 'Mehtab Bagh' }, null)).toBeNull();
  });
});

describe('the one list of squares asked of the server', () => {
  /** The same draws every run. */
  const drawsFrom = (seed: number) => {
    let state = seed;
    return () => {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
      return state / 2 ** 32;
    };
  };
  /** A trip anywhere, its stops from next door to a country apart. */
  function anyTrip(draw: () => number, days: number, stops: number) {
    const from = { lat: draw() * 130 - 60, lng: draw() * 360 - 180 };
    const places: Record<string, typeof DAL> = {};
    const steps = Array.from({ length: days }, (_, day) => {
      const at = { lat: from.lat + (draw() - 0.5) * 8, lng: from.lng + (draw() - 0.5) * 8 };
      const spread = 10 ** (-draw() * 3);
      for (let stop = 0; stop < 1 + Math.floor(draw() * stops); stop += 1) places[`day-${day + 1}-${day}-${stop}`] = { lat: at.lat + (draw() - 0.5) * spread, lng: at.lng + (draw() - 0.5) * spread, name: 'Somewhere' };
      return text(day + 1, '');
    });
    return { places, steps };
  }
  // iPhone SE to Pro Max, and Android's usual sizes between.
  const PHONES = [[320, 568], [360, 640], [360, 800], [375, 667], [384, 854], [390, 844], [393, 873], [402, 874], [411, 731], [412, 915], [412, 956], [430, 932], [440, 760], [440, 956]] as const;

  it('holds every square any phone draws from, for any trip, at every text size', () => {
    const draw = drawsFrom(11);
    const missing: string[] = [];
    for (let turn = 0; turn < 150; turn += 1) {
      const { places, steps } = anyTrip(draw, 1 + Math.floor(draw() * 6), 5);
      const asked = new Set(squaresOfTrip(steps, places));
      // And one of any size between.
      const between = [320 + draw() * 120, 568 + draw() * 388] as const;
      for (const [width, height] of [...PHONES, between]) for (const tile of tilesOfTrip(steps, places, { height, width }, width)) if (!asked.has(tileName(tile))) missing.push(`${turn}: ${tileName(tile)} on ${width}x${height}`);
    }
    expect(missing).toEqual([]);
  });

  it('holds the view of the whole trip that a day without a place shows, on any phone at every text size', () => {
    const draw = drawsFrom(23);
    const missing: string[] = [];
    for (let turn = 0; turn < 300; turn += 1) {
      const { places, steps } = anyTrip(draw, 2 + Math.floor(draw() * 6), 3);
      // As many trips lie side by side as one above the other: there the panel's width says how far out it looks.
      const flat = Object.fromEntries(Object.entries(places).map(([key, place]) => [key, turn % 2 ? { ...place, lat: 20 + place.lat / 100 } : place]));
      const asked = new Set(squaresOfTrip(steps, flat));
      for (const phone of [...PHONES.map(([width]) => width), 320 + draw() * 120]) {
        // The panel is a little narrower than the phone (`usePanel`).
        const width = phone - draw() * 40;
        for (const open of Object.values(MAP_OPEN)) {
          const height = open + draw() * (420 - open);
          for (const tile of tilesOf(wholeView(townsOf(steps, flat), { height, open, width }), width, height)) if (!asked.has(tileName(tile))) missing.push(`${turn}: ${tileName(tile)} at ${width} by ${height}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('would not, made for any smaller phone', () => {
    const lacks = ([width, height]: readonly [number, number]) => {
      const draw = drawsFrom(11);
      return Array.from({ length: 150 }, () => anyTrip(draw, 3, 5)).some(({ places, steps }) => {
        const made = new Set(tilesOfTrip(steps, places, { height, width }, width).map(tileName));
        return tilesOfTrip(steps, places, LARGEST_PHONE, LARGEST_PHONE.width).some((tile) => !made.has(tileName(tile)));
      });
    };
    expect(PHONES.filter((phone) => !lacks(phone))).toEqual([[LARGEST_PHONE.width, LARGEST_PHONE.height]]);
  });

  it('is the same whatever order the places were found in, and names squares and nothing else', () => {
    const asked = squaresOfTrip(STEPS, PLACES);
    expect(squaresOfTrip(STEPS, Object.fromEntries(Object.entries(PLACES).reverse()))).toEqual(asked);
    expect(asked.every((name) => /^\d+\/\d+\/\d+$/.test(name))).toBe(true);
    expect(squaresOfTrip(STEPS, {})).toEqual([]);
  });

  it('is the same from the trip’s page and from its plan’s, or each would take the other’s place', () => {
    const content = ['Day 1 (2026-12-06): Arrival. 11:00 Dal Lake, 15:00 Nishat Bagh.', 'Day 2 (2026-12-07): 08:30 Gulmarg; 13:00 Lunch at the hotel'].join('\n');
    const trip = { destination: 'Kashmir', travelEndDate: '2026-12-07', travelStartDate: '2026-12-06' };
    const today = new Date(2026, 11, 7).getTime();
    const { steps } = planSchedule({ content, title: '', updatedAt: 0, version: 1 } as never, trip as never, today);
    const { days } = dayPlan(steps, { destination: trip.destination, minutes: 600, phase: 'ongoing' } as never);
    const keys = tripToPlace(steps, trip.destination).days.flat().map(({ key }) => key);
    expect(tripToPlace(days, trip.destination)).toEqual(tripToPlace(steps, trip.destination));
    const places = Object.fromEntries(keys.map((key, index) => [key, [DAL, NISHAT, GULMARG][index % 3]!]));
    expect(keys.length).toBeGreaterThan(3);
    expect(squaresOfTrip(days, places)).toEqual(squaresOfTrip(steps, places));
  });

  it('stays under what the server cuts, on a long tour by leaving out the far edges of the large map, never a stop', () => {
    const draw = drawsFrom(5);
    // Forty days, each with up to eight stops: far beyond any trip there is.
    const { places, steps } = anyTrip(draw, 40, 8);
    expect(tilesOfTrip(steps, places, LARGEST_PHONE, LARGEST_PHONE.width).length).toBeGreaterThan(MOST_SQUARES);
    const asked = new Set(squaresOfTrip(steps, places));
    expect(asked.size).toBeLessThanOrEqual(MOST_SQUARES);
    // Around each stop, among its day's, there is still a map to see.
    for (const step of steps) {
      const day = Object.keys(places).filter((key) => key.startsWith(`${step.key}-`)).map((key) => places[key]!);
      for (const point of day) for (const tile of tilesOf(viewOf(point, day, { height: 148, open: 148, width: 390 }), 390, 148)) expect(asked).toContain(tileName(tile));
    }
  });
});

describe('the heights that go with the squares', () => {
  it('are one zoom deeper than each square, over the same ground, and never past 12', () => {
    // Around Srinagar: the four quarters of a square, and one height under many deep squares.
    expect(heightsOf(['6/45/25'])).toEqual(['7/90/50', '7/90/51', '7/91/50', '7/91/51']);
    expect(heightsOf(['11/1449/817'])).toEqual(['12/2898/1634', '12/2898/1635', '12/2899/1634', '12/2899/1635']);
    expect(heightsOf(['12/2899/1635'])).toEqual(['12/2899/1635']);
    expect(heightsOf(['14/11596/6540', '14/11599/6543', '13/5798/3270', '12/2899/1635'])).toEqual(['12/2899/1635']);
    expect(heightsOf(['0/0/0'])).toHaveLength(4);
    expect(heightsOf([])).toEqual([]);
  });

  it('are the same list for the same squares, whatever their order', () => {
    const squares = squaresOfTrip(STEPS, PLACES);
    expect(heightsOf([...squares].reverse())).toEqual(heightsOf(squares));
  });

  it('are all the map asks for in any view of the trip: at each zoom those one deeper, to 12', () => {
    const squares = squaresOfTrip(STEPS, PLACES);
    const kept = new Set(heightsOf(squares));
    const missing: string[] = [];
    for (const [width, height] of [[320, 568], [390, 844], [440, 956]] as const) {
      for (const group of [[DAL, GULMARG], [DAL, NISHAT], [GULMARG]]) {
        for (const point of group) {
          for (const open of [height - 170, height - 340]) {
            const view = viewOf(point, group, { height, open, width });
            // Closer in, too, as two fingers bring it.
            for (const closer of [0, 1, 2]) for (const tile of tilesOf({ ...view, zoom: view.zoom + closer }, width, height, Math.min(12, Math.floor(view.zoom + closer) + 1))) if (!kept.has(tileName(tile))) missing.push(tileName(tile));
          }
        }
      }
      const towns = townsOf(STEPS, PLACES);
      const whole = wholeView(towns, { height: 336, open: MAP_OPEN.usual, width: width - 32 });
      for (const tile of tilesOf(whole, width - 32, 336, Math.min(12, Math.floor(whole.zoom) + 1))) if (!kept.has(tileName(tile))) missing.push(tileName(tile));
    }
    expect(missing).toEqual([]);
  });

  it('are never more than the server cuts: a list too long is made of shallower ones, and still lies under every square', () => {
    // As many as there may be, far apart, each with four heights of its own.
    const squares = Array.from({ length: MOST_SQUARES }, (_, index) => `11/${(index % 20) * 8}/${Math.floor(index / 20) * 8}`);
    const heights = heightsOf(squares);
    expect(heights.length).toBeLessThanOrEqual(MOST_HEIGHTS);
    expect(new Set(heights.map((name) => name.split('/')[0]))).toEqual(new Set(['11']));
    expect(new Set(heights)).toEqual(new Set(squares));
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
