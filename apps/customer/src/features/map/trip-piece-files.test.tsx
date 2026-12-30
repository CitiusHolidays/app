import { act, renderHook } from '@testing-library/react-native';

import { heightOf, phoneFiles, pieceOf } from '@/test/phone-files';

import { tilesOf } from './camera';
import { deleteSavedMaps, savedMap, savePiece } from './saved-map';
import { MAP_OPEN, shortOf, squaresOfTrip, townsOf, wholeView } from './trip-map';
import { tellTrips, useTripPiece } from './trip-piece';

/** The piece as it goes from our own server to the phone's files, both sides of it at once: whose line it uses, and that what is said of it is true. */

jest.mock('./seen-maps', () => ({ filesGone: () => undefined, forgetSeenMaps: () => undefined, mapsDown: async () => undefined, wipeDue: () => 1, wipeLeft: () => ({ files: false, store: false }) }));
jest.mock('expo-file-system', () => jest.requireActual('@/test/phone-files'));
jest.mock('@/lib/env', () => ({ publicConfig: { ok: true, siteUrl: 'https://site.test' } }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
const mockTokens = jest.fn(async (): Promise<string | null> => 'token');
jest.mock('@/lib/convex-token', () => ({ freshToken: () => mockTokens() }));
/** The server gives heights too: all but one, which its source did not have. */
let mockHilly = false;
/** The size the server gives for each list of squares it was asked for. */
const mockSizes = new Map<string, number>();
jest.mock('@/lib/clients', () => ({
  clients: {
    convex: {
      mutation: async (_ref: unknown, { heights, tiles }: { heights?: string[]; tiles: string[] }) => ({ key: `${tiles.join('-')}${mockHilly && heights ? '+' : ''}` }),
      watchQuery: (_ref: unknown, { key }: { key: string }) => ({ localQueryResult: () => ({ bytes: mockSizes.get(key), version: 'v1' }), onUpdate: () => () => undefined }),
    },
  },
}));
let mockNet = { isConnected: true, type: 'WIFI' };
const mockNetListeners = new Set<(state: typeof mockNet) => void>();
jest.mock('expo-network', () => ({
  addNetworkStateListener: (listener: (state: typeof mockNet) => void) => mockNetListeners.add(listener),
  getNetworkStateAsync: async () => mockNet,
  NetworkStateType: { WIFI: 'WIFI' },
}));

const PLAN = ['12/1/1', '12/1/2'];
const LONGER = [...PLAN, '12/9/9'];
for (const plan of [PLAN, LONGER]) mockSizes.set(plan.join('-'), pieceOf(plan).length);
const HILLY = { '11/0/0': heightOf('hill') };
const fileOf = (key: string) => (key.endsWith('+') ? pieceOf(key.slice(0, -1).split('-'), 'town', 1, HILLY) : pieceOf(key.split('-')));
mockSizes.set(`${PLAN.join('-')}+`, fileOf(`${PLAN.join('-')}+`).length);
const onPhone = (trip: string, plan = PLAN) =>
  savedMap(
    trip,
    plan.map((name) => {
      const [z, x, y] = name.split('/').map(Number);
      return { x: x!, y: y!, z: z! };
    }),
  ) !== null;

interface Request {
  end: (answer: unknown) => void;
  fail: () => void;
  line: string;
  signal: AbortSignal;
  trip: string;
}
/** Every request made, and whether each is answered at once. */
let requests: Request[] = [];
let answersAtOnce = true;
const fileFor = (url: URL) => ({ arrayBuffer: async () => fileOf(url.searchParams.get('key')!).buffer, ok: true, status: 200 });

const open = (trip = 'trip1', squares: readonly string[] = PLAN) => renderHook((props: { squares: readonly string[] }) => useTripPiece(trip, props.squares, true), { initialProps: { squares } });
const realTimeout = globalThis.setTimeout;
/** Lets the page stand, the squares be asked for, and the file be fetched, unzipped and written. */
const settle = () =>
  act(async () => {
    for (let turn = 0; turn < 60; turn += 1) {
      await jest.advanceTimersByTimeAsync(50);
      if (turn % 20 === 0) await new Promise((resolve) => realTimeout(resolve, 0));
    }
  });
const goTo = (type: string) =>
  act(async () => {
    mockNet = { isConnected: type !== 'NONE', type };
    for (const listener of mockNetListeners) listener(mockNet);
  });

const before = globalThis.fetch;
beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 7, 10) });
  await act(async () => deleteSavedMaps());
  await settle();
  phoneFiles.disk.clear();
  requests = [];
  mockHilly = false;
  answersAtOnce = true;
  mockTokens.mockReset();
  mockTokens.mockResolvedValue('token');
  globalThis.fetch = ((address: string, { signal }: { signal: AbortSignal }) =>
    new Promise((resolve, reject) => {
      const url = new URL(address);
      requests.push({ end: () => resolve(fileFor(url)), fail: () => reject(new TypeError('Network request failed')), line: mockNet.type, signal, trip: url.searchParams.get('trip')! });
      if (answersAtOnce) resolve(fileFor(url));
    })) as unknown as typeof fetch;
  await goTo('CELLULAR');
  await goTo('WIFI');
});
afterEach(() => {
  jest.useRealTimers();
  globalThis.fetch = before;
});

describe('a map nobody asked for', () => {
  it('that waits its turn does not begin once wifi has gone, and does when it is back', async () => {
    answersAtOnce = false;
    const [, second] = [await open('trip1'), await open('trip2')];
    await settle();
    expect(requests.map(({ trip }) => trip)).toEqual(['trip1']);
    await goTo('CELLULAR');
    await settle();
    expect(requests).toHaveLength(1);
    expect(second.result.current.state).toBe('ready');
    answersAtOnce = true;
    await goTo('WIFI');
    await settle();
    expect(requests.map(({ line }) => line)).toEqual(['WIFI', 'WIFI', 'WIFI']);
    expect([onPhone('trip1'), onPhone('trip2')]).toEqual([true, true]);
  });

  it('does not go over mobile data when wifi went while the sign-in was renewed', async () => {
    let give = (_token: string) => {};
    mockTokens.mockImplementation(() => new Promise((resolve) => (give = resolve)));
    const { result } = await open();
    await settle();
    // The phone has not said so yet: it is asked right before the request.
    mockNet = { isConnected: true, type: 'CELLULAR' };
    await act(async () => give('token'));
    await settle();
    expect(requests).toEqual([]);
    expect(result.current.state).toBe('ready');
  });

  it('stops when wifi goes, as often as that happens, and comes in the end', async () => {
    answersAtOnce = false;
    const { result } = await open();
    await settle();
    for (let turn = 0; turn < 4; turn += 1) {
      expect(result.current.state).toBe('saving');
      await goTo('CELLULAR');
      expect(requests.at(-1)!.signal.aborted).toBe(true);
      await settle();
      expect(result.current.state).toBe('ready');
      await goTo('WIFI');
      await settle();
    }
    // None of them counted as a try.
    expect(requests).toHaveLength(5);
    await act(async () => requests.at(-1)!.end(null));
    await settle();
    expect(result.current.state).toBe('saved');
  });

  it('is finished without wifi once its bytes are here', async () => {
    answersAtOnce = false;
    const { result } = await open();
    await settle();
    await act(async () => requests[0]!.end(null));
    await goTo('CELLULAR');
    await settle();
    expect(result.current.state).toBe('saved');
  });
});

describe('a map asked for by hand', () => {
  it('goes on over any line, also one that had begun by itself and stopped', async () => {
    answersAtOnce = false;
    const { result } = await open();
    await settle();
    await goTo('CELLULAR');
    // At once, as the first request is still being given up.
    await act(async () => result.current.save());
    await settle();
    expect(requests.map(({ line, signal }) => [line, signal.aborted])).toEqual([['WIFI', true], ['CELLULAR', false]]);
    await goTo('WIFI');
    await goTo('CELLULAR');
    expect(requests[1]!.signal.aborted).toBe(false);
    expect(result.current.state).toBe('saving');
    await act(async () => requests[1]!.end(null));
    await settle();
    expect(result.current.state).toBe('saved');
    expect(requests).toHaveLength(2);
  });

  it('takes its turn on mobile data when it was waiting for one', async () => {
    answersAtOnce = false;
    await goTo('CELLULAR');
    const first = await open('trip1');
    const second = await open('trip2');
    await settle();
    await act(async () => first.result.current.save());
    await act(async () => second.result.current.save());
    await act(async () => requests[0]!.end(null));
    await settle();
    expect(requests.map(({ line, trip }) => [line, trip])).toEqual([['CELLULAR', 'trip1'], ['CELLULAR', 'trip2']]);
  });
});

describe('a phone with what the last version of the app left', () => {
  it('fetches a trip’s map once, and keeps the one it had, whatever letters lie there', async () => {
    const left = 'file:///app/saved-map';
    for (const font of ['Noto Sans Bold', 'Noto Sans Regular']) phoneFiles.disk.set(`${left}/letters/${font}/0-255.pbf`, new Uint8Array(9));
    phoneFiles.disk.set(`${left}/letters/all-there`, Uint8Array.from([121]));
    const old = `${left}/trips/trip2/1700000000000`;
    for (const square of PLAN) phoneFiles.disk.set(`${old}/${square}.pbf`, new Uint8Array(9));
    phoneFiles.disk.set(`${old}/whole.json`, Uint8Array.from(JSON.stringify({ squares: shortOf(PLAN.join()), version: 'v1' }), (letter) => letter.charCodeAt(0)));
    const pages = [await open('trip1'), await open('trip2')];
    await settle();
    await settle();
    expect(pages.map(({ result }) => result.current.state)).toEqual(['saved', 'saved']);
    expect(requests.map(({ trip }) => trip)).toEqual(['trip1']);
    expect([onPhone('trip1'), onPhone('trip2')]).toEqual([true, true]);
  });
});

describe('a file that is broken', () => {
  it('is fetched once, not at every opening or start', async () => {
    const whole = globalThis.fetch;
    globalThis.fetch = (async (...args: Parameters<typeof fetch>) => ({ arrayBuffer: async () => new Uint8Array((await (await whole(...args)).arrayBuffer()).byteLength).buffer, ok: true, status: 200 })) as unknown as typeof fetch;
    for (let opening = 0; opening < 4; opening += 1) {
      const page = await open();
      await settle();
      expect(page.result.current.state).toBe('none');
      await page.unmount();
      await goTo('CELLULAR');
      await goTo('WIFI');
    }
    expect(requests).toHaveLength(1);
    expect(onPhone('trip1')).toBe(false);
  });
});

describe('a map with hills', () => {
  const tiles = [{ x: 1, y: 1, z: 12 }, { x: 1, y: 2, z: 12 }];

  it('is as large on its button as the whole file, and is saved with the heights there are', async () => {
    mockHilly = true;
    await goTo('CELLULAR');
    const { result } = await open();
    await settle();
    expect(result.current).toMatchObject({ bytes: fileOf(`${PLAN.join('-')}+`).length, state: 'ready' });
    expect(result.current.bytes).toBeGreaterThan(pieceOf(PLAN).length + HILLY['11/0/0'].length);
    await act(async () => result.current.save());
    await settle();
    expect(result.current.state).toBe('saved');
    const { hills } = savedMap('trip1', tiles)!;
    const at = (y: number) => phoneFiles.disk.get(hills!.replace('{z}', '11').replace('{x}', '0').replace('{y}', String(y)));
    expect([at(0), at(1)]).toEqual([HILLY['11/0/0'], undefined]);
  });

  it('is not fetched for its hills where a flat one is saved', async () => {
    const flat = savePiece('trip1', PLAN, { squares: shortOf(PLAN.join()), version: 'v1' }, async () => pieceOf(PLAN));
    await settle();
    expect(await flat).toBe('saved');
    mockHilly = true;
    const { result } = await open();
    await settle();
    expect(result.current.state).toBe('saved');
    expect(requests).toEqual([]);
    expect(savedMap('trip1', tiles)).not.toHaveProperty('hills');
  });
});

describe('“Works without internet”', () => {
  const TRIPS = ['trip1', 'trip2', 'trip3', 'trip4'];
  const trip = (tripId: string, from: string, to: string) => ({ phase: 'upcoming', travelEndDate: to, travelStartDate: from, tripId }) as const;

  it('goes at once from the trip cleared away for a fourth, which comes again only when its own page opens', async () => {
    const pages = [];
    for (const id of TRIPS) {
      pages.push(await open(id));
      await settle();
    }
    expect(pages.map(({ result }) => result.current.state)).toEqual(['ready', 'saved', 'saved', 'saved']);
    expect(TRIPS.map((id) => onPhone(id))).toEqual([false, true, true, true]);
    // Wifi that comes and goes does not have the four push each other out in turn.
    for (let turn = 0; turn < 3; turn += 1) {
      await goTo('CELLULAR');
      await goTo('WIFI');
      await settle();
    }
    expect(requests).toHaveLength(4);
    const again = await open('trip1');
    await settle();
    expect(again.result.current.state).toBe('saved');
    expect(TRIPS.map((id) => onPhone(id))).toEqual([true, false, true, true]);
  });

  it('stays with the trip under way, however many others come', async () => {
    await act(async () => tellTrips([trip('trip1', '2026-12-05', '2026-12-09'), trip('trip2', '2026-12-20', '2026-12-24')]));
    const first = await open('trip1');
    await settle();
    for (const id of ['trip2', 'trip3', 'trip4', 'trip5']) {
      await open(id);
      await settle();
    }
    expect(first.result.current.state).toBe('saved');
    expect(['trip1', 'trip2', 'trip3', 'trip4', 'trip5'].map((id) => onPhone(id))).toEqual([true, false, false, true, true]);
    // Once it is over, it goes as any other.
    jest.setSystemTime(new Date(2026, 11, 10, 10));
    await open('trip6');
    await settle();
    expect(onPhone('trip1')).toBe(false);
  });

  it('is true of the view of the whole trip too, above a day with no place', async () => {
    const places = { 'day-1-0-0': { lat: 34.0911, lng: 74.8061, name: 'Srinagar' }, 'day-3-2-0': { lat: 34.05, lng: 77.58, name: 'Leh' } };
    const steps = [1, 2, 3].map((day) => ({ date: day, dayLabel: `Day ${day}`, key: `day-${day}-${day - 1}`, state: 'upcoming', text: '' }) as const);
    const squares = squaresOfTrip(steps, places);
    const saved = savePiece('trip1', squares, { squares: 'short', version: 'v1' }, async () => pieceOf(squares));
    await settle();
    await saved;
    for (const width of [288, 362, 408]) {
      for (const open of Object.values(MAP_OPEN)) expect(savedMap('trip1', tilesOf(wholeView(townsOf(steps, places), { height: 330, open, width }), width, 330))).not.toBeNull();
    }
  });

  it('is there again for a plan that was changed and changed back, with nothing fetched', async () => {
    const page = await open();
    await settle();
    await page.rerender({ squares: LONGER });
    await settle();
    expect(page.result.current.state).toBe('saved');
    expect(requests).toHaveLength(2);
    await page.rerender({ squares: PLAN });
    expect(page.result.current.state).toBe('saved');
    await settle();
    expect(page.result.current.state).toBe('saved');
    expect(onPhone('trip1')).toBe(true);
    expect(requests).toHaveLength(2);
  });

  it('is not lost to the longer plan’s piece when the plan is changed back while that comes', async () => {
    const page = await open();
    await settle();
    answersAtOnce = false;
    await page.rerender({ squares: LONGER });
    await settle();
    await page.rerender({ squares: PLAN });
    await act(async () => requests[1]!.end(null));
    await settle();
    expect(page.result.current.state).toBe('saved');
    expect(onPhone('trip1')).toBe(true);
    expect(requests).toHaveLength(2);
  });
});
