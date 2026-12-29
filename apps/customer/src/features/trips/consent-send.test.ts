import type { ConsentAnswer, ConsentState } from '@citius/backend/customer';
import { createAppConvexClient } from '@citius/core';
import { createMemoryStore, LiveStore } from '@citius/data';
import { renderHook } from '@testing-library/react-native';

import { logEvent } from '@/lib/safe-log';

import { chooseConsentAtTurn } from './consent-choice';
import { consentRowKey } from './consent-row';
import { chooseConsent, CONSENT_LIMIT_MS, consentKey, dropConsentChoices, useConsentChanges } from './consent-send';
import { ConsentServer } from './consent-server-for-tests';

interface Version {
  identity: number;
  querySet: number;
  ts: string;
}
interface Sent {
  args: { action: 'granted' | 'withdrawn'; choice?: { requestId: string; seenTurn: number }; minorTravellerId: string; requestId: string; seenTurn: number; textVersion: string }[];
  baseVersion: number;
  modifications: { queryId: number; type: 'Add' | 'Remove' }[];
  newVersion: number;
  requestId: number;
  type: string;
  udfPath: string;
  value: string;
}

/** Stands in for Convex under the installed client: its socket protocol, and the consents it holds. */
const mockServer = {
  answers: true,
  consents: {} as Record<string, ConsentState>,
  /** Every choice that reached the server, with the token of its connection. */
  received: [] as string[],
  /** Tokens the server does not accept. */
  refusedTokens: new Set<string>(),
  refuses: false,
  silent: false,
  sockets: [] as FakeSocket[],
  ts: 0,
  /** Set for a server that numbers choices. */
  turns: null as ConsentServer | null,
  up: true,
};
const mockToken = jest.fn();
/** Who is signed in on the phone, as Better Auth's session says. */
let mockSession: { session: { id: string }; user: { id: string } } | null = null;

/** A token as Better Auth's Convex plugin makes them. */
const jwt = (user: string, session: string, secondsLeft: number, mark = '') => {
  const now = Math.floor(Date.now() / 1000);
  const part = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
  return [part({ alg: 'RS256' }), part({ exp: now + secondsLeft, iat: now + secondsLeft - 900, mark, sessionId: session, sub: user }), 'signature'].join('.');
};

/** Convex's own form for a time: eight bytes, the smallest first. These stay under 256. */
const encoded = (ts: number) => btoa(String.fromCharCode(ts, 0, 0, 0, 0, 0, 0, 0));

class FakeSocket {
  static OPEN = 1;
  onclose: ((event: object) => void) | null = null;
  onerror: ((event: object) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onopen: (() => void) | null = null;
  readyState = 0;
  token = '';
  get forChoice() {
    return this.url.includes('choices');
  }

  private queries = new Set<number>();
  private version: Version = { identity: 0, querySet: 0, ts: encoded(0) };

  constructor(private readonly url: string) {
    mockServer.sockets.push(this);
    setTimeout(() => {
      if (this.readyState !== 0) return;
      if (!mockServer.up) return this.drop();
      this.readyState = 1;
      this.onopen?.();
    }, 10);
  }

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    setTimeout(() => this.onclose?.({ code: 1000, reason: '' }), 0);
  }

  /** The network goes: the phone notices at once. */
  drop() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code: 1006, reason: '' });
  }

  send(data: string) {
    const message = JSON.parse(data) as Sent;
    setTimeout(() => {
      if (this.readyState === 1 && !mockServer.silent) this.receive(message);
    }, 10);
  }

  private receive(message: Sent) {
    if (message.type === 'Authenticate') {
      if (mockServer.refusedTokens.has(message.value)) {
        return this.say({ authUpdateAttempted: true, baseVersion: message.baseVersion, error: 'Token expired', type: 'AuthError' });
      }
      this.token = message.value ?? '';
      this.transition({ identity: message.baseVersion + 1 });
    } else if (message.type === 'ModifyQuerySet') {
      for (const { queryId, type } of message.modifications) {
        if (type === 'Add') this.queries.add(queryId);
        else this.queries.delete(queryId);
      }
      this.transition({ querySet: message.newVersion });
    } else if (message.type === 'Mutation') {
      const [args] = message.args;
      const { action, minorTravellerId } = args!;
      mockServer.received.push(`${this.token} ${minorTravellerId} ${action ?? 'close'}`);
      const { requestId } = message;
      if (mockServer.refuses) return this.say({ logLines: [], requestId, result: 'No', success: false, type: 'MutationResponse' });
      let result: ConsentAnswer | null = null;
      if (mockServer.turns) result = action ? mockServer.turns.choose(args!) : mockServer.turns.close(args!);
      else mockServer.consents[minorTravellerId] = action;
      if (!mockServer.answers) return;
      mockServer.ts += 1;
      this.say({ logLines: [], requestId, result, success: true, ts: encoded(mockServer.ts), type: 'MutationResponse' });
      mockServer.sockets.forEach((socket) => socket.transition({}));
    }
  }

  private say(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  transition(change: Partial<Version>) {
    if (this.readyState !== 1) return;
    const minors = Object.entries(mockServer.consents).map(([travellerId, consent]) => ({ consent, travellerId }));
    const startVersion = this.version;
    this.version = { ...startVersion, ...change, ts: encoded(mockServer.ts) };
    this.say({
      endVersion: this.version,
      modifications: [...this.queries].map((queryId) => ({ journal: null, logLines: [], queryId, type: 'QueryUpdated', value: this.token ? { minors } : null })),
      startVersion,
      type: 'Transition',
    });
  }
}

jest.mock('expo-crypto', () => ({ randomUUID: () => 'request-0000000001' }));
jest.mock('@/lib/env', () => ({ publicConfig: { convexUrl: 'https://choices.convex.cloud', ok: true } }));
jest.mock('@/lib/clients', () => ({
  clients: {
    auth: { $store: { atoms: { session: { get: () => ({ data: mockSession }) } } }, convex: { token: (options: unknown) => mockToken(options) } },
    get convex() {
      return mockApp;
    },
  },
}));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
let mockApp: ReturnType<typeof createAppConvexClient>;

const wait = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const give = (minorTravellerId = 'ravi') => chooseConsent({ action: 'granted', minorTravellerId, tripId: 't1' });
const withdraw = (minorTravellerId = 'ravi') => chooseConsent({ action: 'withdrawn', minorTravellerId, tripId: 't1' });
const shown = async (minor = 'ravi') => {
  const { result, unmount } = await renderHook(() => useConsentChanges());
  const change = result.current[consentKey('t1', minor)];
  await unmount();
  return change?.kind;
};
/** A choice's connections that are open or being made. The app's own goes to another address here. */
const openForChoices = () => mockServer.sockets.filter((socket) => socket.forChoice && socket.readyState !== 3).length;
const cutOff = () => {
  mockServer.up = false;
  mockServer.sockets.forEach((socket) => socket.drop());
};

describe('a consent choice on its way', () => {
  const realSocket = globalThis.WebSocket;
  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
    Object.assign(mockServer, { answers: true, consents: { meera: 'none', ravi: 'none' }, received: [], refusedTokens: new Set(), refuses: false, silent: false, sockets: [], ts: 0, turns: null, up: true });
    mockSession = null;
    mockToken.mockReset().mockResolvedValue({ data: { token: 'parent' } });
    mockApp = createAppConvexClient('https://test-app-1.convex.cloud');
    mockApp.setAuth(async () => 'parent');
    await wait(200);
  });
  afterEach(async () => {
    dropConsentChoices();
    void mockApp.close();
    await wait(100);
    jest.useRealTimers();
    jest.restoreAllMocks();
    globalThis.WebSocket = realSocket;
  });

  it('is recorded once, on a connection that closes when the server has answered', async () => {
    give();
    expect(await shown()).toBe('sending');
    await wait(1000);
    expect(mockServer.received).toEqual(['parent ravi granted']);
    expect(await shown()).toBeUndefined();
    expect(openForChoices()).toBe(0);
  });

  it('never leaves the phone when the server does not answer: it fails at the limit, and nothing goes out after the outage', async () => {
    mockServer.silent = true;
    give();
    await wait(CONSENT_LIMIT_MS - 100);
    expect(await shown()).toBe('sending');
    await wait(200);
    expect(await shown()).toBe('failed');
    expect(openForChoices()).toBe(0);
    mockServer.silent = false;
    await wait(5 * 60_000);
    expect(mockServer.received).toEqual([]);
    expect(await shown()).toBe('failed');
  });

  it('never leaves the phone when no connection can be made', async () => {
    cutOff();
    give();
    await wait(CONSENT_LIMIT_MS + 100);
    expect(await shown()).toBe('failed');
    mockServer.up = true;
    await wait(5 * 60_000);
    expect(mockServer.received).toEqual([]);
  });

  it('does not go out late when the phone slept past the limit', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockToken.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    give();
    // The clock moves on, the timers do not.
    jest.setSystemTime(Date.now() + CONSENT_LIMIT_MS);
    answer({ data: { token: 'parent' } });
    await wait(1000);
    expect(mockServer.received).toEqual([]);
    expect(await shown()).toBe('failed');
  });

  it('that the server refuses fails at once', async () => {
    mockServer.refuses = true;
    give();
    await wait(1000);
    expect(await shown()).toBe('failed');
    expect(openForChoices()).toBe(0);
  });

  it('that cannot be signed in fails at once and is not sent', async () => {
    mockToken.mockResolvedValue({ data: null, error: { status: 401 } });
    give();
    await wait(1000);
    expect(await shown()).toBe('failed');
    expect(mockServer.received).toEqual([]);
  });

  it('sent without an answer waits for a new reading of the trip, and goes quiet when the server holds it', async () => {
    mockServer.answers = false;
    give();
    await wait(1000);
    expect(mockServer.received).toHaveLength(1);
    // The app's own connection still says "none" from before; that old answer must not count.
    mockServer.silent = true;
    await wait(CONSENT_LIMIT_MS);
    expect(await shown()).toBe('unanswered');
    expect(openForChoices()).toBe(0);
    mockServer.silent = false;
    cutOff();
    mockServer.up = true;
    await wait(60_000);
    expect(await shown()).toBeUndefined();
    expect(mockServer.received).toHaveLength(1);
  });

  it('asks for the trip with a question the app never asked, so no answer it already had can count', async () => {
    const asked = jest.spyOn(mockApp, 'watchQuery');
    mockServer.answers = false;
    give('ravi');
    give('meera');
    await wait(CONSENT_LIMIT_MS + 100);
    const times = asked.mock.calls.map(([, args]) => (args as { referenceNow: number }).referenceNow);
    expect(times).toHaveLength(2);
    expect(new Set(times).size).toBe(2);
    // The app's own screens ask with whole hours.
    expect(times.every((time) => Math.abs(time - Date.now()) < 1000)).toBe(true);
  });

  it('sent without an answer that the server does not hold fails, with the choice as before', async () => {
    mockServer.answers = false;
    give();
    await wait(1000);
    mockServer.consents.ravi = 'none';
    await wait(CONSENT_LIMIT_MS);
    expect(await shown()).toBe('failed');
  });

  it('is not sent again when its connection drops before the answer', async () => {
    mockServer.answers = false;
    give();
    await wait(1000);
    cutOff();
    expect(await shown()).toBe('unanswered');
    mockServer.up = true;
    await wait(60_000);
    expect(mockServer.received).toHaveLength(1);
    expect(await shown()).toBeUndefined();
  });

  it.each([
    ['a give, then a withdrawal', give, withdraw, 'withdrawn'],
    ['a withdrawal, then a give', withdraw, give, 'granted'],
  ])('gives way to the next one for the same child: %s', async (_name, first, second, last) => {
    first();
    second();
    await wait(1000);
    // The first had not been handed over: only the last is recorded.
    expect(mockServer.received).toEqual([`parent ravi ${last}`]);

    // The first was handed over and is never answered: the last does not wait for it.
    mockServer.received = [];
    mockServer.answers = false;
    first();
    await wait(1000);
    mockServer.answers = true;
    second();
    await wait(1000);
    expect(mockServer.received).toHaveLength(2);
    expect(mockServer.consents.ravi).toBe(last);
    expect(await shown()).toBeUndefined();
    expect(openForChoices()).toBe(0);
  });

  it('leaves another child’s choice alone', async () => {
    mockServer.silent = true;
    give('ravi');
    await wait(CONSENT_LIMIT_MS / 2);
    mockServer.silent = false;
    mockServer.sockets.filter(({ forChoice }) => forChoice).forEach((socket) => socket.drop());
    mockToken.mockReturnValue(new Promise(() => undefined));
    give('meera');
    await wait(5000);
    expect(mockServer.received).toEqual(['parent ravi granted']);
    expect([await shown('ravi'), await shown('meera')]).toEqual([undefined, 'sending']);
    await wait(CONSENT_LIMIT_MS);
    expect([await shown('ravi'), await shown('meera')]).toEqual([undefined, 'failed']);
  });

  it('is dropped at sign-out, before and after it was handed over, and never goes out as the next person', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockToken.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    give();
    await wait(100);
    dropConsentChoices();
    expect(openForChoices()).toBe(0);
    mockToken.mockResolvedValue({ data: { token: 'next person' } });
    answer({ data: { token: 'next person' } });
    await wait(5 * 60_000);
    expect(mockServer.received).toEqual([]);

    mockToken.mockResolvedValue({ data: { token: 'parent' } });
    mockServer.answers = false;
    give();
    await wait(1000);
    dropConsentChoices();
    expect(openForChoices()).toBe(0);
    expect(await shown()).toBeUndefined();
    await wait(5 * 60_000);
    expect(mockServer.received).toEqual(['parent ravi granted']);
  });

  it('asks for one token, so it goes out as whoever tapped', async () => {
    mockToken.mockResolvedValueOnce({ data: { token: 'parent' } }).mockResolvedValue({ data: { token: 'next person' } });
    give();
    await wait(1000);
    expect(mockServer.received).toEqual(['parent ravi granted']);
    expect(mockToken).toHaveBeenCalledTimes(1);
  });

  it('does not touch the app’s own connection or sign-in', async () => {
    const states: boolean[] = [];
    const unsubscribe = mockApp.subscribeToConnectionState(({ isWebSocketConnected }) => states.push(isWebSocketConnected));
    mockToken.mockResolvedValue({ data: null });
    give();
    await wait(CONSENT_LIMIT_MS);
    unsubscribe();
    expect(states).not.toContain(false);
    expect(mockServer.sockets.filter(({ forChoice }) => !forChoice).map((socket) => [socket.readyState, socket.token])).toEqual([[1, 'parent']]);
  });

  describe('with a token the app already holds', () => {
    const never = () => new Promise(() => undefined);
    /** The app's own connection signs in with this token. */
    const appHolds = async (token: string) => {
      mockApp.setAuth(async () => token);
      await wait(200);
      mockToken.mockClear();
    };
    beforeEach(() => {
      mockSession = { session: { id: 's1' }, user: { id: 'parent' } };
      // As on Android after an outage: the request sits on a connection that died.
      mockToken.mockImplementation(never);
    });

    it('is recorded once, without asking for a token', async () => {
      const held = jwt('parent', 's1', 600);
      await appHolds(held);
      give();
      await wait(1000);
      expect(mockServer.received).toEqual([`${held} ravi granted`]);
      expect(mockToken).not.toHaveBeenCalled();
      expect(await shown()).toBeUndefined();
      expect(openForChoices()).toBe(0);
      await wait(5 * 60_000);
      expect(mockServer.received).toHaveLength(1);
      expect(mockToken).not.toHaveBeenCalled();
    });

    it('goes out right after an outage', async () => {
      const held = jwt('parent', 's1', 600);
      await appHolds(held);
      cutOff();
      await wait(20_000);
      mockServer.up = true;
      give();
      await wait(1000);
      expect(mockServer.received).toEqual([`${held} ravi granted`]);
    });

    it.each([
      ['is someone else’s', () => jwt('next person', 's1', 600), () => undefined],
      ['is of another session of the same person', () => jwt('parent', 's0', 600), () => undefined],
      ['has 59 s left', () => jwt('parent', 's1', 59.5), () => undefined],
      ['has run out', () => jwt('parent', 's1', -1), () => undefined],
      ['was cleared by Convex', () => jwt('parent', 's1', 600), () => mockApp.clearAuth()],
      ['is still there while the session is already cleared', () => jwt('parent', 's1', 600), () => void (mockSession = null)],
      ['is not one we can read', () => 'not a token', () => undefined],
    ])('asks for a new one when it %s, and sends nothing with the old', async (_name, token, then) => {
      const held = token();
      await appHolds(held);
      then();
      give();
      await wait(1000);
      expect(mockToken).toHaveBeenCalledTimes(1);
      expect(mockServer.received).toEqual([]);
      dropConsentChoices();

      mockToken.mockResolvedValue({ data: { token: 'new' } });
      give();
      await wait(1000);
      expect(mockServer.received).toEqual(['new ravi granted']);
    });

    it('uses it with a minute left', async () => {
      const held = jwt('parent', 's1', 62);
      await appHolds(held);
      give();
      await wait(1000);
      expect(mockServer.received).toEqual([`${held} ravi granted`]);
    });

    describe('that the server refuses, as with a phone clock that runs behind', () => {
      let held: string;
      beforeEach(async () => {
        held = jwt('parent', 's1', 600);
        await appHolds(held);
        mockServer.refusedTokens.add(held);
      });

      it('asks once for a new one, and is recorded once', async () => {
        const renewed = jwt('parent', 's1', 900, 'renewed');
        mockToken.mockResolvedValue({ data: { token: renewed } });
        give();
        await wait(5000);
        expect(mockServer.received).toEqual([`${renewed} ravi granted`]);
        expect(mockToken).toHaveBeenCalledTimes(1);
        expect(await shown()).toBeUndefined();
        await wait(5 * 60_000);
        expect(mockServer.received).toHaveLength(1);
        expect(mockToken).toHaveBeenCalledTimes(1);
      });

      it('fails when the new one is refused too, and asks no further', async () => {
        const renewed = jwt('parent', 's1', 900, 'renewed');
        mockServer.refusedTokens.add(renewed);
        mockToken.mockResolvedValue({ data: { token: renewed } });
        give();
        await wait(CONSENT_LIMIT_MS - 1000);
        expect(await shown()).toBe('failed');
        expect(mockServer.received).toEqual([]);
        expect(mockToken).toHaveBeenCalledTimes(1);
        expect(openForChoices()).toBe(0);
      });

      it('fails at the limit when no new one comes', async () => {
        give();
        await wait(CONSENT_LIMIT_MS + 100);
        expect(await shown()).toBe('failed');
        expect(mockServer.received).toEqual([]);
        expect(openForChoices()).toBe(0);
      });

      it('writes no token to a log', async () => {
        const renewed = jwt('parent', 's1', 900, 'renewed');
        mockServer.refusedTokens.add(renewed);
        mockToken.mockResolvedValue({ data: { token: renewed } });
        give();
        await wait(CONSENT_LIMIT_MS + 100);
        const written = [console.log, console.error, console.warn, logEvent].flatMap((log) => jest.mocked(log).mock.calls.flat().map(String)).join(' ');
        for (const token of [held, renewed]) expect(written).not.toContain(token.split('.')[1]);
      });
    });

    it.each([
      ['while the server looks at it', false, 0],
      ['while a new one is asked for', true, 1000],
    ])('is dropped at sign-out %s', async (_name, refused, ms) => {
      const held = jwt('parent', 's1', 600);
      await appHolds(held);
      let answer: (value: unknown) => void = () => undefined;
      mockToken.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      if (refused) mockServer.refusedTokens.add(held);
      give();
      await wait(ms);
      expect(mockToken).toHaveBeenCalledTimes(refused ? 1 : 0);
      dropConsentChoices();
      mockSession = { session: { id: 's2' }, user: { id: 'next person' } };
      answer({ data: { token: jwt('next person', 's2', 900) } });
      await wait(5 * 60_000);
      expect(mockServer.received).toEqual([]);
      expect(openForChoices()).toBe(0);
      expect(await shown()).toBeUndefined();
    });

    it('is dropped at sign-out while the server looks at the new one', async () => {
      const held = jwt('parent', 's1', 600);
      await appHolds(held);
      mockServer.refusedTokens.add(held);
      mockToken.mockImplementation(async () => {
        mockServer.silent = true;
        return { data: { token: jwt('parent', 's1', 900, 'renewed') } };
      });
      give();
      await wait(1000);
      expect(mockToken).toHaveBeenCalledTimes(1);
      dropConsentChoices();
      mockServer.silent = false;
      await wait(5 * 60_000);
      expect(mockServer.received).toEqual([]);
      expect(openForChoices()).toBe(0);
    });
  });

  describe('for a server that numbers them, over the installed Convex client', () => {
    let live: LiveStore;
    const choose = () => chooseConsentAtTurn(live, { action: 'granted', minorTravellerId: 'ravi', seenTurn: 0, tripId: 't1' });
    const saved = () => live.snapshot(consentRowKey('t1', 'ravi'))?.value;
    beforeEach(() => {
      live = new LiveStore(createMemoryStore());
      mockServer.turns = new ConsentServer();
      mockSession = { session: { id: 's1' }, user: { id: 'parent' } };
    });

    it('goes out once, as the parent, and is settled by the answer', async () => {
      const token = jwt('parent', 's1', 600);
      mockToken.mockResolvedValue({ data: { token } });
      void choose();
      await wait(1000);
      expect(mockServer.received).toEqual([`${token} ravi granted`]);
      expect(saved()).toMatchObject({ held: { consent: 'granted', consentTurn: 1 }, kind: 'settled', missed: null });
      expect(await shown()).toBeUndefined();
      expect(openForChoices()).toBe(0);
    });

    it('is closed on a connection of its own when no answer came, and not sent again', async () => {
      const token = jwt('parent', 's1', 600);
      mockToken.mockResolvedValue({ data: { token } });
      mockServer.answers = false;
      void choose();
      await wait(1000);
      cutOff();
      Object.assign(mockServer, { answers: true, up: true });
      await wait(1000);
      expect(mockServer.received).toEqual([`${token} ravi granted`, `${token} ravi close`]);
      expect(saved()).toMatchObject({ held: { consent: 'granted', consentTurn: 1 }, kind: 'settled', missed: null });
      await wait(5 * 60_000);
      expect(mockServer.received).toHaveLength(2);
      expect(openForChoices()).toBe(0);
    });

    it('never goes out with a token that is not the parent’s, though the server takes it', async () => {
      mockToken.mockResolvedValue({ data: { token: jwt('next person', 's2', 600) } });
      void choose();
      await wait(5 * 60_000);
      expect(mockServer.received).toEqual([]);
      expect(saved()).toMatchObject({ attempts: 1, kind: 'open' });
      expect(openForChoices()).toBe(0);
    });
  });

  it('is gone when the app was closed: the next start shows no choice and sends none', async () => {
    mockServer.silent = true;
    give();
    await wait(1000);
    const before = mockServer.sockets.length;
    let restarted: typeof import('./consent-send') | undefined;
    const react = jest.requireActual<object>('react');
    jest.isolateModules(() => {
      jest.doMock('react', () => react);
      restarted = jest.requireActual('./consent-send');
    });
    const { result } = await renderHook(() => restarted!.useConsentChanges());
    expect(result.current).toEqual({});
    expect(mockServer.sockets).toHaveLength(before);
  });
});
