import { act, renderHook } from '@testing-library/react-native';

import { onWipe, type PieceName, type Saved } from './saved-map';
import { useTripPiece } from './trip-piece';

/** Our own server, and what it knows. */
const mockServer = { answer: undefined as unknown, asked: jest.fn(), changed: new Set<() => void>(), key: 'k1' as string | null, refuses: null as Error | null };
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
let mockHas: PieceName | null = null;
let mockSaves: () => Promise<Saved> = async () => 'saved';
const mockSave = jest.fn();
let mockSignal = new AbortController().signal;
jest.mock('./saved-map', () => ({
  onWipe: jest.fn(),
  savedPiece: () => mockHas,
  savePiece: async (tripId: string, squares: string[], name: PieceName, bring: (signal: AbortSignal) => Promise<Uint8Array>) => {
    mockSave(tripId, squares, name);
    try {
      await bring(mockSignal);
    } catch {
      return 'failed';
    }
    const came = await mockSaves();
    if (came === 'saved') mockHas = name;
    return came;
  },
}));
const mockFetch = jest.fn(async (_url: string, _init: { headers: Record<string, string> }) => ({ arrayBuffer: async () => new ArrayBuffer(4), ok: true, status: 200 }));

/** What the app does at a sign-out, as it told the phone's files when it started. */
const wiped = jest.mocked(onWipe).mock.calls[0]![0];

const PLAN = ['12/1/1', '12/1/2'];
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
  for (const status of statuses) mockFetch.mockImplementationOnce(async () => ({ arrayBuffer: async () => new ArrayBuffer(4), ok: status === 200, status }));
};

const before = globalThis.fetch;
beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockFetch.mockReset();
  mockFetch.mockImplementation(async () => ({ arrayBuffer: async () => new ArrayBuffer(4), ok: true, status: 200 }));
  globalThis.fetch = mockFetch as unknown as typeof fetch;
  mockHas = null;
  wiped();
  Object.assign(mockServer, { answer: PIECE, key: 'k1', refuses: null });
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
    expect(mockServer.asked.mock.calls).toEqual([[{ tiles: PLAN, tripId: 'trip 1' }]]);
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
    const kept = mockHas;
    // As when the app starts: nothing in memory, the files there.
    await act(async () => wiped());
    mockHas = kept;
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
    // The first plan again: its piece is no longer the one on the phone.
    mockServer.answer = null;
    await rerender({ asks: true, squares: PLAN });
    expect(result.current.state).toBe('none');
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
});
