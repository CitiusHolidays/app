import { act, renderHook } from '@testing-library/react-native';

import { onWipe, type PieceName, type Saved } from './saved-map';
import { useTripPiece } from './trip-piece';

/** Our own server, and what it knows. */
const mockServer = { answer: undefined as unknown, asked: jest.fn(), changed: new Set<() => void>(), key: 'k1' as string | null, refuses: null as Error | null, refusesHeights: null as (() => null) | null };
const mockTokens = jest.fn(async (): Promise<string | null> => 'token');
jest.mock('@/lib/env', () => ({ publicConfig: { ok: true, siteUrl: 'https://site.test' } }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/convex-token', () => ({ freshToken: () => mockTokens() }));
jest.mock('@/lib/clients', () => ({
  clients: {
    convex: {
      mutation: async (_ref: unknown, args: unknown) => {
        mockServer.asked(args);
        if (mockServer.refuses) throw mockServer.refuses;
        if (mockServer.refusesHeights && 'heights' in (args as object)) return mockServer.refusesHeights();
        return mockServer.key && { key: mockServer.key };
      },
      watchQuery: () => ({
        localQueryResult: () => {
          if (mockServer.answer instanceof Error) throw mockServer.answer;
          return mockServer.answer;
        },
        onUpdate: (listener: () => void) => {
          mockServer.changed.add(listener);
          return () => mockServer.changed.delete(listener);
        },
      }),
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
/** The phone: what it has, and how a save goes. */
const mockHas = new Map<string, string>();
/** So many saves go well, and what they wrote is not found: enough to see a fetch without end, and to end it. */
let mockLoses = 0;
let mockNotes = { broken: [] as { at: number; name: string }[], rest: 0, unread: [] as string[] };
let mockSaves: () => Promise<Saved> = async () => 'saved';
const mockSave = jest.fn();
let mockSignal = new AbortController().signal;
jest.mock('./saved-map', () => ({
  choosePiece: () => undefined,
  notePiece: (more: object) => (mockNotes = { ...mockNotes, ...more }),
  onWipe: jest.fn(),
  pieceNotes: () => mockNotes,
  savedPiece: (tripId: string, squares: string) => mockHas.get(`${tripId} ${squares}`) ?? null,
  savePiece: async (tripId: string, squares: string[], name: PieceName, bring: (signal: AbortSignal) => Promise<Uint8Array | null>) => {
    mockSave(tripId, squares, name);
    try {
      if (!(await bring(mockSignal))) return 'stopped';
    } catch {
      return 'failed';
    }
    const came = await mockSaves();
    if (came === 'saved' && mockLoses > 0) mockLoses -= 1;
    else if (came === 'saved') mockHas.set(`${tripId} ${name.squares}`, name.version);
    return came;
  },
}));
/** As large as the server said. */
const mockFile = async () => new ArrayBuffer((mockServer.answer as { bytes: number } | null)?.bytes ?? 0);
const mockFetch = jest.fn(async (_url: string, _init: { headers: Record<string, string> }) => ({ arrayBuffer: mockFile, ok: true, status: 200 }));

/** What the app does at a sign-out, as it told the phone's files when it started. */
const wiped = jest.mocked(onWipe).mock.calls[0]![0];

const PLAN = ['12/1/1', '12/1/2'];
/** What lies under them. */
const HEIGHTS = ['11/0/0', '11/0/1'];
const PIECE = { bytes: 6_640_000, version: 'v1' };
const open = (squares: readonly string[] = PLAN, asks = true, trip = 'trip 1') => renderHook((props: { asks: boolean; squares: readonly string[] }) => useTripPiece(trip, props.squares, props.asks), { initialProps: { asks, squares } });
const wait = (ms = 2100) => act(async () => jest.advanceTimersByTimeAsync(ms));
const say = (answer: unknown) =>
  act(async () => {
    mockServer.answer = answer;
    for (const listener of mockServer.changed) listener();
  });
const goTo = (type: string) =>
  act(async () => {
    mockNet = { isConnected: type !== 'NONE', type };
    for (const listener of mockNetListeners) listener(mockNet);
  });
const answers = (...statuses: number[]) => {
  for (const status of statuses) mockFetch.mockImplementationOnce(async () => ({ arrayBuffer: mockFile, ok: status === 200, status }));
};

const before = globalThis.fetch;
beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockFetch.mockReset();
  mockFetch.mockImplementation(async () => ({ arrayBuffer: mockFile, ok: true, status: 200 }));
  globalThis.fetch = mockFetch as unknown as typeof fetch;
  mockHas.clear();
  mockLoses = 0;
  mockNotes = { broken: [], rest: 0, unread: [] };
  wiped();
  Object.assign(mockServer, { answer: PIECE, key: 'k1', refuses: null, refusesHeights: null });
  mockSaves = async () => 'saved';
  mockSignal = new AbortController().signal;
  await goTo('WIFI');
});
afterEach(() => {
  jest.useRealTimers();
  globalThis.fetch = before;
});

describe('a trip’s map from our own server', () => {
  it('comes by itself on wifi, once the page stands, and once', async () => {
    const { rerender, result } = await open();
    expect(result.current.state).toBe('none');
    await wait(1900);
    expect(mockServer.asked).not.toHaveBeenCalled();
    await wait(300);
    expect(mockServer.asked.mock.calls).toEqual([[{ heights: HEIGHTS, tiles: PLAN, tripId: 'trip 1' }]]);
    expect(result.current.state).toBe('saved');
    expect(mockFetch.mock.calls.map(([url, { headers }]) => [url, headers])).toEqual([['https://site.test/customer/trip-map?trip=trip%201&key=k1', { Authorization: 'Bearer token' }]]);
    // The clock makes the plan anew each minute, and another page of the trip opens.
    for (let minute = 0; minute < 3; minute += 1) {
      await rerender({ asks: true, squares: [...PLAN] });
      await wait(60_000);
    }
    await open();
    await wait();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockServer.asked).toHaveBeenCalledTimes(1);
  });

  it('is never said to be ready on the way to being saved by itself', async () => {
    const states: string[] = [];
    let finish = (_: Saved) => {};
    mockSaves = () => new Promise((resolve) => (finish = resolve));
    await renderHook(() => states.push(useTripPiece('trip 1', PLAN, true).state));
    await wait();
    await act(async () => finish('saved'));
    expect([...new Set(states)]).toEqual(['none', 'saving', 'saved']);
  });

  it('waits on any other line for the traveller, and says how much it is', async () => {
    await goTo('CELLULAR');
    const { result } = await open();
    await wait();
    expect(result.current).toMatchObject({ bytes: 6_640_000, state: 'ready' });
    expect(mockFetch).not.toHaveBeenCalled();
    await act(async () => result.current.save());
    expect(result.current.state).toBe('saved');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('comes when the phone finds wifi, also after the page has closed', async () => {
    await goTo('CELLULAR');
    const { unmount } = await open();
    await wait();
    await unmount();
    await goTo('WIFI');
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect((await open()).result.current.state).toBe('saved');
  });

  it('is waited for while it is cut, also after the page has closed', async () => {
    mockServer.answer = null;
    const { result, unmount } = await open();
    await wait();
    expect(result.current.state).toBe('none');
    await unmount();
    await say(PIECE);
    expect(mockSave).toHaveBeenCalledTimes(1);
  });

  it('offers another try when one asked for by hand fails', async () => {
    await goTo('CELLULAR');
    const { result } = await open();
    await wait();
    answers(503);
    await act(async () => result.current.save());
    expect(result.current.state).toBe('failed');
    await act(async () => result.current.save());
    expect(result.current.state).toBe('saved');
  });

  it('gives up by itself after two, and leaves the button', async () => {
    mockFetch.mockImplementation(async () => Promise.reject(new TypeError('Network request failed')));
    const { result } = await open();
    await wait();
    await say({ ...PIECE });
    await say({ ...PIECE });
    await say({ ...PIECE });
    expect(mockSave).toHaveBeenCalledTimes(2);
    expect(result.current.state).toBe('ready');
  });

  it('gets a new sign-in once for one that has run out, and no more', async () => {
    mockTokens.mockResolvedValueOnce('old').mockResolvedValueOnce('new');
    answers(401, 200);
    const { result } = await open();
    await wait();
    expect(mockFetch.mock.calls.map(([, { headers }]) => headers.Authorization)).toEqual(['Bearer old', 'Bearer new']);
    expect(result.current.state).toBe('saved');
  });

  it.each([404, 503])('is not there when the server says %i, and asks no second time at once', async (status) => {
    await goTo('CELLULAR');
    const { result } = await open();
    await wait();
    answers(status);
    await act(async () => result.current.save());
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('failed');
  });

  it('gives up a fetch that never ends, and one that a sign-out finds under way', async () => {
    const signals: AbortSignal[] = [];
    mockFetch.mockImplementation((_url, init) => {
      signals.push((init as unknown as { signal: AbortSignal }).signal);
      return new Promise(() => {});
    });
    await goTo('CELLULAR');
    const out = new AbortController();
    mockSignal = out.signal;
    const { result } = await open();
    await wait();
    await act(async () => result.current.save());
    expect(result.current.state).toBe('saving');
    await wait(5 * 60_000);
    expect(result.current.state).toBe('failed');
    await act(async () => result.current.save());
    await act(async () => out.abort());
    expect(result.current.state).toBe('failed');
    expect(signals.map(({ aborted }) => aborted)).toEqual([true, true]);
  });

  it('sends nothing without a sign-in', async () => {
    mockTokens.mockResolvedValue(null);
    await open();
    await wait();
    mockTokens.mockResolvedValue('token');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['knows no such question', () => (mockServer.refuses = new Error("[CONVEX M(customerTripMap:ask)] Could not find public function for 'customerTripMap:ask'"))],
    ['refuses the list', () => (mockServer.key = null)],
    ['has not cut it', () => (mockServer.answer = null)],
    ['has not answered', () => (mockServer.answer = undefined)],
    ['no longer knows the second question', () => (mockServer.answer = new Error('Could not find public function'))],
  ])('is nothing to see when the server %s', async (_, set) => {
    set();
    const { logEvent } = jest.requireMock('@/lib/safe-log');
    const { result } = await open();
    await wait();
    expect(result.current.state).toBe('none');
    expect(mockSave).not.toHaveBeenCalled();
    expect(logEvent).not.toHaveBeenCalled();
  });

  it.each([
    // What the app is told of an argument the server does not know: nothing.
    ['does not know the word', () => { throw new Error('[CONVEX M(customerTripMap:ask)] [Request ID: 1a2b] Server Error'); }, 1],
    ['refuses the heights', () => null, 0],
  ])('is asked for once more without heights when the server %s, and is saved, flat', async (_, answer, logged) => {
    mockServer.refusesHeights = answer;
    const { logEvent } = jest.requireMock('@/lib/safe-log');
    const { result } = await open();
    await wait();
    expect(mockServer.asked.mock.calls).toEqual([[{ heights: HEIGHTS, tiles: PLAN, tripId: 'trip 1' }], [{ tiles: PLAN, tripId: 'trip 1' }]]);
    expect(result.current.state).toBe('saved');
    expect(logEvent).toHaveBeenCalledTimes(logged);
    await wait(60_000);
    expect(mockServer.asked).toHaveBeenCalledTimes(2);
  });

  it('is asked for twice and no more when the server refuses both', async () => {
    mockServer.refuses = new Error('Server Error');
    await open();
    await wait(60_000);
    expect(mockServer.asked).toHaveBeenCalledTimes(2);
  });

  it('is not fetched again only for its heights', async () => {
    // Saved by an app that knew of none, from the same map of the world.
    const { result: before } = await open();
    await wait();
    const saved = new Map(mockHas);
    wiped();
    for (const [plan, version] of saved) mockHas.set(plan, version);
    mockFetch.mockClear();
    const { result } = await open();
    await wait(60_000);
    expect([before.current.state, result.current.state]).toEqual(['saved', 'saved']);
    expect(mockServer.asked).toHaveBeenLastCalledWith({ heights: HEIGHTS, tiles: PLAN, tripId: 'trip 1' });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('is nothing to see when its file is of a kind this app cannot read', async () => {
    mockSaves = async () => 'unknown';
    const { result } = await open();
    await wait();
    expect(result.current.state).toBe('none');
    await say({ ...PIECE });
    expect(mockSave).toHaveBeenCalledTimes(1);
  });

  it('asks nothing without a line, a sign-in or a plan, and still says what is on the phone', async () => {
    await open(PLAN, false);
    await open([]);
    await wait();
    expect(mockServer.asked).not.toHaveBeenCalled();
    wiped();
    await open();
    await wait();
    mockServer.asked.mockClear();
    const { result } = await open(PLAN, false);
    expect(result.current.state).toBe('saved');
  });

  it('knows from the first frame what an earlier start of the app has saved', async () => {
    await open();
    await wait();
    // As when the app starts: nothing in memory, the files there.
    await act(async () => wiped());
    const states: string[] = [];
    await renderHook(() => states.push(useTripPiece('trip 1', PLAN, true).state));
    expect(new Set(states)).toEqual(new Set(['saved']));
  });

  it('is no longer whole once the plan has changed, until the new piece is there', async () => {
    const { rerender, result } = await open();
    await wait();
    mockServer.answer = null;
    await rerender({ asks: true, squares: [...PLAN, '12/9/9'] });
    expect(result.current.state).toBe('none');
    await wait();
    await say(PIECE);
    expect(result.current.state).toBe('saved');
    // The first plan again: its piece is still on the phone.
    mockServer.answer = null;
    await rerender({ asks: true, squares: PLAN });
    expect(result.current.state).toBe('saved');
    await wait();
    expect(result.current.state).toBe('saved');
    expect(mockSave).toHaveBeenCalledTimes(2);
  });

  it('brings a newer cut of the same squares unseen', async () => {
    const { result } = await open();
    await wait();
    let finish = (_: Saved) => {};
    mockSaves = () => new Promise((resolve) => (finish = resolve));
    await say({ bytes: 7_000_000, version: 'v2' });
    expect(mockSave).toHaveBeenCalledTimes(2);
    expect(result.current.state).toBe('saved');
    await act(async () => finish('failed'));
    // The old one is still good.
    expect(result.current.state).toBe('saved');
  });

  it('forgets all of it at a sign-out, and says nothing of a save it found under way', async () => {
    let finish = (_: Saved) => {};
    mockSaves = () => new Promise((resolve) => (finish = resolve));
    const { result } = await open();
    await wait();
    expect(result.current.state).toBe('saving');
    expect(mockServer.changed.size).toBe(1);
    await act(async () => wiped());
    expect(mockServer.changed.size).toBe(0);
    await act(async () => finish('failed'));
    expect(result.current.state).toBe('none');
  });

  /** An answer whose body comes a part at a time, when `more` is called; `null`: that was all. */
  const inParts = () => {
    let more = (_part: Uint8Array | null) => {};
    const read = () => new Promise((resolve) => (more = (part) => resolve(part ? { done: false, value: part } : { done: true, value: undefined })));
    mockFetch.mockImplementationOnce((async () => ({ body: { getReader: () => ({ read }) }, ok: true, status: 200 })) as never);
    return (part: Uint8Array | null) => act(async () => more(part));
  };

  it('gives a slow line as long as it needs while bytes come, and gives up after five minutes without one', async () => {
    mockServer.answer = { bytes: 40, version: 'v1' };
    const more = inParts();
    const { result } = await open();
    await wait();
    // An hour and more, for 40 bytes.
    for (let part = 0; part < 20; part += 1) {
      await wait(4 * 60_000);
      expect(result.current.state).toBe('saving');
      await more(new Uint8Array(2));
    }
    await more(null);
    expect(result.current.state).toBe('saved');

    wiped();
    mockHas.clear();
    const less = inParts();
    const again = await open(PLAN, true, 'trip 2');
    await wait();
    await less(new Uint8Array(2));
    await wait(5 * 60_000 - 1);
    expect(again.result.current.state).toBe('saving');
    await wait(1);
    expect(again.result.current.state).toBe('ready');
  });

  it.each([
    ['shorter', 30],
    ['longer', 50],
  ])('is not taken when it is %s than the size that was shown', async (_, size) => {
    mockServer.answer = { bytes: 40, version: 'v1' };
    await goTo('CELLULAR');
    const { result } = await open();
    await wait();
    // Whole, and in parts.
    mockFetch.mockImplementationOnce(async () => ({ arrayBuffer: async () => new ArrayBuffer(size), ok: true, status: 200 }));
    await act(async () => result.current.save());
    expect(result.current.state).toBe('failed');
    const more = inParts();
    await act(async () => result.current.save());
    await more(new Uint8Array(size));
    await more(null);
    expect(result.current.state).toBe('failed');
    await act(async () => result.current.save());
    expect(result.current.state).toBe('saved');
  });

  it('is fetched once, not at every opening or start, when this app cannot read it, and again in a newer version', async () => {
    mockSaves = async () => 'unknown';
    for (let opening = 0; opening < 5; opening += 1) {
      const page = await open();
      await wait();
      expect(page.result.current.state).toBe('none');
      await page.unmount();
      // As when the app starts anew.
      if (opening > 2) wiped();
    }
    expect(mockSave).toHaveBeenCalledTimes(1);
    mockSaves = async () => 'saved';
    const { result } = await open();
    await wait();
    await say({ ...PIECE, version: 'v2' });
    expect(result.current.state).toBe('saved');
  });

  it.each([['while the app runs', false], ['after a new start', true]])('is fetched once more a day after it proved broken, under the same name, %s', async (_, starts) => {
    mockSaves = async () => 'broken';
    const visit = async () => {
      const page = await open();
      await wait();
      const { state } = page.result.current;
      await page.unmount();
      if (starts) wiped();
      return state;
    };
    expect(await visit()).toBe('none');
    // Still broken a day later, it is let be for another.
    await wait(23 * 60 * 60_000);
    expect([await visit(), mockFetch.mock.calls.length]).toEqual(['none', 1]);
    await wait(60 * 60_000);
    expect([await visit(), mockFetch.mock.calls.length]).toEqual(['none', 2]);
    expect([await visit(), mockFetch.mock.calls.length]).toEqual(['none', 2]);
    await wait(24 * 60 * 60_000);
    // Put right on the server, which says nothing of it.
    mockSaves = async () => 'saved';
    expect([await visit(), mockFetch.mock.calls.length]).toEqual(['saved', 3]);
  });

  it('of a later kind is still let be after a day', async () => {
    mockSaves = async () => 'unknown';
    const page = await open();
    await wait();
    await page.unmount();
    await wait(48 * 60 * 60_000);
    await open();
    await wait();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each(['broken', 'unknown'] as const)('is said not to be saved when it was asked for by hand and proves %s, until its pages are left', async (came) => {
    mockSaves = async () => came;
    await goTo('CELLULAR');
    const under = await open();
    const page = await open();
    await wait();
    await act(async () => page.result.current.save());
    expect(page.result.current).toMatchObject({ bytes: PIECE.bytes, state: 'failed' });
    // Whatever the server says again, and with wifi, it stands, and nothing is fetched by itself.
    await say({ ...PIECE });
    await goTo('WIFI');
    await wait(60_000);
    expect(page.result.current.state).toBe('failed');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    // The button does what it says.
    await act(async () => page.result.current.save());
    expect(mockFetch).toHaveBeenCalledTimes(2);
    await page.unmount();
    expect(under.result.current.state).toBe('failed');
    await under.unmount();
    const { result } = await open();
    expect(result.current.state).toBe('none');
    await wait();
    expect(result.current.state).toBe('none');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('is saved by another tap once a broken file has been put right', async () => {
    mockSaves = async () => 'broken';
    await goTo('CELLULAR');
    const { result } = await open();
    await wait();
    await act(async () => result.current.save());
    mockSaves = async () => 'saved';
    await act(async () => result.current.save());
    expect(result.current.state).toBe('saved');
  });

  it('is not fetched by itself until the next day once the server says it is enough, and says nothing of what nobody asked for', async () => {
    jest.setSystemTime(new Date(2026, 11, 7, 22));
    answers(429);
    const { result } = await open();
    await wait();
    expect(result.current.state).toBe('ready');
    await goTo('CELLULAR');
    await goTo('WIFI');
    // Another trip, and another start of the app.
    await open(PLAN, true, 'trip 2');
    await wait();
    wiped();
    await open();
    await wait();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    jest.setSystemTime(new Date(2026, 11, 8, 0, 1));
    const tomorrow = await open();
    await wait();
    expect(tomorrow.result.current.state).toBe('saved');
  });

  it('is tried again the same day after trouble that passes, twice and no more until a page opens', async () => {
    answers(503, 503, 503);
    const { result } = await open();
    await wait();
    expect([result.current.state, mockNotes.rest]).toEqual(['ready', 0]);
    await say({ ...PIECE });
    await say({ ...PIECE });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    await open();
    await wait();
    await say({ ...PIECE });
    expect(mockFetch).toHaveBeenCalledTimes(4);
    expect(result.current.state).toBe('saved');
  });

  it('is not fetched, nor offered, when it is said to be larger than the server makes any', async () => {
    mockServer.answer = { bytes: 20_000_001, version: 'v1' };
    const { result } = await open();
    await wait();
    await act(async () => result.current.save());
    expect(result.current.state).toBe('none');
    expect(mockFetch).not.toHaveBeenCalled();
    await say({ bytes: 20_000_000, version: 'v1' });
    expect(result.current.state).toBe('saved');
  });

  it('counts a save that is not found afterwards as a try that failed, and is not fetched without end', async () => {
    mockLoses = 25;
    const { result } = await open();
    await wait(60_000);
    for (let turn = 0; turn < 5; turn += 1) await say({ ...PIECE });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(result.current.state).toBe('ready');
    // By hand it is one more, and the button says that it did not come.
    await act(async () => result.current.save());
    await wait(60_000);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(result.current.state).toBe('failed');
    mockLoses = 0;
    await act(async () => result.current.save());
    expect(result.current.state).toBe('saved');
  });

  it('is not fetched without end when only an older one is found after the save of a newer', async () => {
    const { result } = await open();
    await wait();
    mockLoses = 25;
    await say({ bytes: 7_000_000, version: 'v2' });
    for (let turn = 0; turn < 5; turn += 1) await say({ bytes: 7_000_000, version: 'v2' });
    await wait(60_000);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    // The old one is still good.
    expect(result.current.state).toBe('saved');
  });

  it.each(['failed', 'stopped', 'unknown'] as const)('is not said to be on the phone once the save of another has cleared it away, though that one %s', async (came) => {
    const page = await open();
    await wait();
    expect(page.result.current.state).toBe('saved');
    // Making room comes first, and then the other does not.
    mockSaves = async () => {
      for (const kept of [...mockHas.keys()]) if (kept.startsWith('trip 1 ')) mockHas.delete(kept);
      await goTo('CELLULAR');
      return came;
    };
    await open(PLAN, true, 'trip 2');
    await wait();
    expect(mockSave).toHaveBeenLastCalledWith('trip 2', PLAN, expect.anything());
    expect(page.result.current.state).toBe('ready');
  });

  it('says of one asked for by hand on such a day that it is not saved, with no other try, until its pages are left', async () => {
    await goTo('CELLULAR');
    const page = await open();
    await wait();
    answers(429);
    await act(async () => page.result.current.save());
    expect(page.result.current.state).toBe('refused');
    await say({ ...PIECE });
    await goTo('WIFI');
    await wait(60_000);
    expect([page.result.current.state, mockFetch.mock.calls.length]).toEqual(['refused', 1]);
    await page.unmount();
    expect((await open()).result.current.state).toBe('ready');
  });

  it('comes the next day to a page that stood open through the night', async () => {
    jest.setSystemTime(new Date(2026, 11, 7, 22));
    await goTo('CELLULAR');
    const { result } = await open();
    await wait();
    answers(429);
    await act(async () => result.current.save());
    await wait(60 * 60_000);
    expect(result.current.state).toBe('refused');
    await wait(60 * 60_000);
    expect(result.current.state).toBe('ready');
    await act(async () => result.current.save());
    expect(result.current.state).toBe('saved');
  });

  it('can still be asked for by hand on that day', async () => {
    answers(429);
    const { result } = await open();
    await wait();
    await act(async () => result.current.save());
    expect(result.current.state).toBe('saved');
  });

  it('is asked for again when the server has it no more', async () => {
    await goTo('CELLULAR');
    const { result } = await open();
    await wait();
    expect(mockServer.asked).toHaveBeenCalledTimes(1);
    await say(null);
    expect(mockServer.asked).toHaveBeenCalledTimes(2);
    expect(result.current.state).toBe('none');
    await say(PIECE);
    expect(result.current.state).toBe('ready');
    // One that does so over and over is not asked for ever, but by each page that opens.
    await say(null);
    await say(PIECE);
    await say(null);
    expect(mockServer.asked).toHaveBeenCalledTimes(2);
    await open();
    await wait();
    expect(mockServer.asked).toHaveBeenCalledTimes(3);
    expect(mockServer.changed.size).toBe(1);
  });

  it('is asked for again when the server says it is there, and then that it is not', async () => {
    answers(404);
    const { result } = await open();
    await wait();
    expect(mockServer.asked).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(result.current.state).toBe('saved');
    expect(mockServer.changed.size).toBe(1);
  });
});
