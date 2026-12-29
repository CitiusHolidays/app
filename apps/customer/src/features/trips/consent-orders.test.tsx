import { type ConsentState, CUSTOMER_ERRORS, PARENTAL_CONSENT_TEXT_VERSION, type TripDetail } from '@citius/backend/customer';
import { createMemoryStore, LiveStore } from '@citius/data';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { ConvexError } from 'convex/values';
import { Alert } from 'react-native';

import { FamilyCard } from '@/components/family-card';
import { renderWithTheme, themed } from '@/test/render';

import type { ConsentAction } from './consent-row';
import { ConsentRuntime } from './consent-runtime';
import { dropConsentChoices } from './consent-send';
import { AppConnection, ConsentLine, ConsentServer, type Flight } from './consent-server-for-tests';

/**
 * A parent's consent choices for two children, driven through random orders of what the parent, the network, the phone,
 * a second phone and another person can do: the real card, the real work behind it and the real store, against a small
 * server written from the contract.
 *
 * (a) a choice never overrides a newer one; (b) "could not" is shown only when the server refused the choice for good;
 * (c) every open choice ends once a line stays; (d) the screen shows the newest the phone was told, and at rest what
 * the server has; (e) each child has exactly the line that is true of their last choice, for as long as it is; (f) nothing
 * goes out as anyone else, and nothing of it stays for the next person.
 */

const mockApp: { live: LiveStore } = { live: new LiveStore(createMemoryStore()) };
const mockSession = { live: true, user: 'parent' as string | null };
/** The wording of the app that is installed. */
const mockApplication = { wording: '' };
let mockLine: ConsentLine;
let mockConnection = new AppConnection();
let mockIds = 0;

jest.mock('@citius/backend/customer', () => {
  const real = jest.requireActual('@citius/backend/customer');
  return new Proxy(real, { get: (target, name) => (name === 'PARENTAL_CONSENT_TEXT_VERSION' && mockApplication?.wording) || target[name] });
});
jest.mock('expo-crypto', () => ({ randomUUID: () => `phone-one-request-${(mockIds += 1)}` }));
jest.mock('@citius/core', () => ({ createAppConvexClient: () => mockLine.connect() }));
jest.mock('@/lib/env', () => ({ publicConfig: { convexUrl: 'https://choices.convex.cloud', ok: true } }));
jest.mock('@/lib/clients', () => ({
  clients: {
    auth: {
      $store: { atoms: { session: { get: () => ({ data: mockSession.user ? { session: { id: `s-${mockSession.user}` }, user: { id: mockSession.user } } : null }) } } },
      convex: { token: async () => ({ data: mockSession.user ? { token: mockSession.user } : null }) },
    },
    get convex() {
      return mockConnection;
    },
  },
}));
jest.mock('@/lib/app-store', () => ({ useAppStore: () => mockApp }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ live: mockLine.up && mockSession.live, offline: !mockLine.up }) }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/i18n/i18n', () => {
  const words = jest.requireActual('@/i18n/locales/en').en;
  return { useI18n: () => ({ t: (key: string) => words[key] as string }) };
});

const STATE_WORDS: Record<ConsentState, string> = { granted: 'Consent given', none: 'Consent not given yet', withdrawn: 'Consent withdrawn' };
const LINES = {
  contact: 'Consent is still on. Contact Citius Holidays to withdraw it.',
  notGiven: 'Your consent could not be saved. Try again.',
  notWithdrawn: 'Your consent could not be withdrawn. Try again.',
  stillOn: 'Consent is still on. Withdraw it again if you still want to.',
  unknown: 'We don’t know yet if this was saved. We’ll check again when you’re connected.',
  update: 'Update the app to give consent.',
} as const;
type Line = keyof typeof LINES;
const ANY_LINE = new RegExp(Object.values(LINES).map((words) => words.replaceAll('.', '\\.')).join('|'));
const NEW_WORDING = '2027-01-01';

const CHILDREN = ['ravi', 'meera'] as const;
type ChildId = (typeof CHILDREN)[number];

const STEPS = {
  accessBack: 'the parent may choose for the children again',
  accessGone: 'the trip is paused, access to it ends, or the parent is no longer the guardian',
  answer: 'the call arrives and is answered',
  appConnected: 'the app’s own connection is back after an outage nobody noticed',
  close: 'the trip page is closed or opened',
  diskFull: 'the parent taps, and the phone cannot save it',
  lateCall: 'a call held up on the way arrives',
  lineDown: 'the line goes',
  lineUp: 'the line is back',
  loseAnswer: 'the call arrives, its answer is lost',
  loseCall: 'the call is lost',
  newWords: 'the server takes another wording from now on',
  oldApp: 'a phone with an old app chooses',
  oldTrip: 'an older reading of the trip comes in',
  otherPerson: 'someone else signs in over the parent, and later the parent again',
  otherPhone: 'the other phone chooses',
  otherPhoneLate: 'the other phone chooses, and its call is held up',
  otherPhoneCloses: 'the other phone closes a choice',
  overLimit: 'no answer comes within the limit; the calls are held up on the way',
  read: 'the trip is read',
  restart: 'the app is restarted, what was on its way is held up',
  serverError: 'the server fails',
  signOut: 'the parent signs out and in again',
  tap: 'the parent taps',
  updateApp: 'the app is updated',
  wait: 'half a minute goes by',
} as const;
type Step = keyof typeof STEPS;

/** The parent's last choice for a child, as the phone was told of it. */
interface Tap {
  action: ConsentAction;
  /** How many taps on this phone came before. */
  number: number;
  /** Why the server refused it, once the phone was told. */
  refused: 'guardian' | { wording: string } | null;
  requestId: string;
  /** What the server said became of it, and the turn it said so at. */
  verdict: { counted: boolean; turn: number } | null;
  /** The card has shown a newer choice, or what the parent wanted: there is nothing more to tell. */
  past: boolean;
}

/** One child: Citius' side, and what the phone knows. */
class Child {
  /** The newest turn an answer told the phone; -1 before the first. */
  answered = -1;
  readonly server = new ConsentServer();
  tap: Tap | null = null;

  get isOpen() {
    return this.tap !== null && !this.tap.verdict;
  }

  forget() {
    this.answered = -1;
    this.tap = null;
  }
}

interface Trip {
  live: boolean;
  turns: Record<ChildId, number>;
}

const pickOne = <T,>(list: readonly T[], roll: () => number) => list[Math.floor(roll() * list.length)]!;

async function world(roll: () => number, linesSeen: Set<Line>) {
  mockApplication.wording = '';
  const children: Record<ChildId, Child> = { meera: new Child(), ravi: new Child() };
  const servers = CHILDREN.map((id) => children[id].server);
  const disk = createMemoryStore();
  mockLine = new ConsentLine();
  mockConnection = new AppConnection();
  Object.assign(mockSession, { live: true, user: 'parent' });
  mockApp.live = new LiveStore(disk);
  dropConsentChoices();
  const faults: string[] = [];
  /** Calls the phone no longer waits for, and the other phone's: they can still arrive. */
  let late: (() => void)[] = [];
  const now = (): Trip => ({ live: true, turns: { meera: children.meera.server.state.consentTurn, ravi: children.ravi.server.state.consentTurn } });
  /** The trip on the screen: as it was read last, from the server or the copy on the phone. */
  let trip = now();
  let saved = trip;
  const readings = [trip];
  let pageOpen = true;
  /** The trip read last does not have the children: there is no card. */
  let listed = true;
  let taps = 0;
  /** For each request of this phone: its number, and the turn the parent was looking at. */
  const made = new Map<string, { number: number; seen: number }>();
  let others = 0;

  const away = () => servers[0]!.away;
  const setAway = (gone: boolean) => servers.forEach((server) => (server.away = gone));
  /** The turn the screen shows: the newest of the trip and the answers. */
  const shownTurn = (id: ChildId) => Math.max(trip.turns[id], children[id].answered);
  const consentAt = (id: ChildId, turn: number) => children[id].server.history[turn]!;

  const arrive = ({ args, name }: Pick<Flight, 'args' | 'name'>) => {
    const { server } = children[args.minorTravellerId as ChildId];
    const before = server.counted.length;
    const answer = name === 'setParentalConsent' ? server.choose(args) : server.close(args);
    const one = server.counted[before];
    const mine = one?.requestId ? made.get(one.requestId) : undefined;
    if (one && mine) {
      // (a) What it replaced is what the parent was looking at, and no later tap of this phone counted before it.
      if (mine.seen !== one.turn - 1) faults.push(`a choice made at turn ${mine.seen} replaced turn ${one.turn - 1}`);
      const later = server.counted.slice(0, before).some(({ requestId }) => requestId && (made.get(requestId)?.number ?? 0) > mine.number);
      if (later) faults.push('an older tap counted after a newer one');
    }
    return answer!;
  };
  mockLine.onFlight = ({ args, as, name }) => {
    const requestId = args.choice?.requestId ?? args.requestId;
    // (f)
    if (as !== 'parent') faults.push(`a call went out as ${as || 'nobody'}`);
    if (mockSession.user !== 'parent') faults.push('a call left the phone while the parent was not signed in');
    if (name === 'getMyTrip') return;
    if (name === 'setParentalConsent' && mockLine.flights.filter((flight) => flight.name === name && flight.args.choice.requestId === requestId).length > 1) faults.push('a choice was sent twice');
    const row = mockApp.live.snapshot(`consent:choice:t1:${args.minorTravellerId}`)?.value as { requestId?: string } | undefined;
    if (row?.requestId !== requestId) faults.push('a choice was sent before it was saved');
  };

  const hasCard = () => pageOpen && listed && mockSession.user === 'parent';
  const elements = () => (
    <>
      <ConsentRuntime />
      {hasCard() ? (
        <FamilyCard
          detail={{ minors: CHILDREN.map((id) => ({ consent: consentAt(id, trip.turns[id]), consentTurn: trip.turns[id], fullName: id, travellerId: id })) } as unknown as TripDetail}
          live={trip.live}
          tripId="t1"
        />
      ) : null}
    </>
  );
  const settle = (ms = 0) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
  const redraw = async () => {
    await screen.rerender(themed(elements()));
    await settle();
  };
  const start = async () => {
    await renderWithTheme(elements());
    await settle();
  };
  await start();

  const waiting = () => mockLine.flights.filter(({ open }) => open);
  const flying = () => pickOne(waiting(), roll);
  /** The part of the card that is about one child. */
  const part = (id: ChildId) => within(screen.getByText(id).parent!.parent!);
  const button = (id: ChildId) => (hasCard() ? part(id).queryByRole('button', { name: /consent$/ }) : null);
  const canTap = (id: ChildId) => button(id)?.props.accessibilityState.disabled === false;
  const ready = () => CHILDREN.filter(canTap);

  const press = async (id: ChildId, diskFull: boolean) => {
    const child = children[id];
    if (diskFull) jest.spyOn(disk, 'setJSON').mockRejectedValueOnce(new Error('full'));
    const calls = mockLine.flights.length;
    taps += 1;
    const seen = shownTurn(id);
    const action: ConsentAction = consentAt(id, seen) === 'granted' ? 'withdrawn' : 'granted';
    const number = mockIds + 1;
    const requestId = `phone-one-request-${number}`;
    made.set(requestId, { number: taps, seen });
    await fireEvent.press(button(id)!);
    await settle();
    if (diskFull) {
      child.tap = null;
      if (mockLine.flights.length !== calls) faults.push('a choice went out that the phone could not save');
      if (!part(id).queryByText(/could not/)) faults.push('nothing says that the choice could not be saved');
    } else {
      if (mockIds !== number) faults.push('a tap made no choice');
      child.tap = { action, number: taps, past: false, refused: null, requestId, verdict: null };
    }
  };
  /** The call arrives, and nobody hears what the server says. */
  const unheard = (call: () => unknown) => () => {
    try {
      call();
    } catch (error) {
      if (!(error instanceof ConvexError)) throw error;
    }
  };
  const holdUp = (flight: Flight) => void late.push(unheard(() => arrive(flight)));
  const holdUpAll = () => waiting().forEach(holdUp);
  const respond = (flight: Flight) => {
    const child = children[flight.args.minorTravellerId as ChildId];
    const mine = child.tap?.requestId === (flight.args.choice?.requestId ?? flight.args.requestId) ? child.tap : null;
    try {
      const answer = arrive(flight);
      child.answered = Math.max(child.answered, answer.consentTurn);
      if (mine) mine.verdict = { counted: answer.outcome === 'counted', turn: answer.consentTurn };
      flight.resolve(answer);
    } catch (error) {
      if (!(error instanceof ConvexError)) throw error;
      if (mine && error.data === CUSTOMER_ERRORS.consentNotGuardian) mine.refused = 'guardian';
      if (mine && error.data === CUSTOMER_ERRORS.consentTextVersion) mine.refused = { wording: flight.args.textVersion };
      flight.reject(error);
    }
  };
  /** Another phone sees a child's state as it is now, and wants the opposite. */
  const other = () => {
    others += 1;
    const { server } = children[pickOne(CHILDREN, roll)];
    const { consent, consentTurn } = server.state;
    const action: ConsentAction = consent === 'granted' ? 'withdrawn' : 'granted';
    return { choice: { action, choice: { requestId: `phone-two-request-${others}`, seenTurn: consentTurn }, textVersion: server.textVersion }, server };
  };
  const read = async () => {
    listed = !away();
    if (listed) {
      trip = now();
      saved = trip;
      readings.push(trip);
    }
    await redraw();
  };
  const restart = async () => {
    holdUpAll();
    // The old app is gone: a run it had asked for must not start in the new one.
    mockSession.live = false;
    await redraw();
    dropConsentChoices();
    await screen.unmount();
    await settle();
    mockSession.live = true;
    mockApp.live = new LiveStore(disk);
    trip = { ...saved, live: false };
    pageOpen = true;
    await start();
  };
  /** The parent is no longer signed in on this phone; `next` is. Then the parent signs in again. */
  const leave = async (next: string | null) => {
    holdUpAll();
    // The session changes first; the screens and the wipe follow, at once or after the next look at what waits.
    mockSession.user = next;
    await settle(roll() < 0.5 ? 0 : 30_000);
    mockSession.live = false;
    await redraw();
    await act(async () => dropConsentChoices());
    await settle(3000);
    await act(async () => mockApp.live.wipe());
    if ((await disk.keys('')).length) faults.push('something of the parent was left on the phone');
    if (next) {
      mockSession.live = true;
      await redraw();
      await settle(60_000);
      if ((await disk.keys('')).length) faults.push('something of the parent was written for the next person');
    }
    CHILDREN.forEach((id) => children[id].forget());
    Object.assign(mockSession, { live: true, user: 'parent' });
    // Signing in again needs a trip to look at.
    setAway(false);
    pageOpen = true;
    await read();
  };

  const happen: Record<Step, () => Promise<unknown> | unknown> = {
    accessBack: () => setAway(false),
    accessGone: () => setAway(true),
    answer: () => respond(flying()),
    appConnected: async () => {
      const before = mockLine.flights.length;
      const forgotten = () =>
        CHILDREN.filter((id) => {
          const { isOpen, tap } = children[id];
          return isOpen && !mockLine.flights.some(({ args, open }, at) => (open || at >= before) && (args.choice?.requestId ?? args.requestId) === tap?.requestId);
        });
      await act(async () => mockConnection.comeBack());
      await settle();
      // Asked about at once, or as soon as a question that was already under way has ended: 20 s at most.
      if (forgotten().length) await happen.overLimit();
      if (forgotten().length) faults.push('the connection is back, and an open choice is not asked about');
    },
    close: async () => {
      pageOpen = !pageOpen;
      await redraw();
    },
    diskFull: () => press(pickOne(ready(), roll), true),
    lateCall: () => late.shift()!(),
    lineDown: async () => {
      mockLine.up = false;
      trip = { ...trip, live: false };
      holdUpAll();
      await act(async () => waiting().forEach((flight) => flight.drop()));
      await redraw();
    },
    lineUp: async () => {
      mockLine.up = true;
      await redraw();
    },
    loseAnswer: () => {
      const flight = flying();
      unheard(() => arrive(flight))();
      flight.drop();
    },
    loseCall: () => flying().drop(),
    newWords: () => servers.forEach((server) => (server.textVersion = NEW_WORDING)),
    oldApp: unheard(() => {
      const { server } = children[pickOne(CHILDREN, roll)];
      server.choose({ action: server.state.consent === 'granted' ? 'withdrawn' : 'granted', textVersion: server.textVersion });
    }),
    oldTrip: async () => {
      trip = { ...pickOne(readings, roll), live: true };
      saved = trip;
      listed = true;
      await redraw();
    },
    otherPerson: () => leave('someone else'),
    otherPhone: unheard(() => {
      const { choice, server } = other();
      server.choose(choice);
    }),
    otherPhoneCloses: () => {
      const { choice, server } = other();
      server.close(choice.choice);
    },
    otherPhoneLate: () => {
      const { choice, server } = other();
      late.push(unheard(() => server.choose(choice)));
    },
    overLimit: async () => {
      holdUpAll();
      await settle(20_000);
    },
    read,
    restart,
    serverError: () => flying().reject(new Error('Server Error')),
    signOut: () => leave(null),
    tap: () => press(pickOne(ready(), roll), false),
    updateApp: async () => {
      mockApplication.wording = NEW_WORDING;
      await restart();
    },
    wait: () => settle(30_000),
  };

  const next = (): Step[] => {
    const { up } = mockLine;
    const flight = waiting().length > 0;
    const tappable = ready().length > 0;
    const newWording = servers[0]!.textVersion === NEW_WORDING;
    const can: Record<Step, boolean> = {
      accessBack: away(),
      accessGone: !away(),
      answer: flight,
      appConnected: up,
      close: true,
      diskFull: tappable,
      lateCall: late.length > 0,
      lineDown: up,
      lineUp: !up,
      loseAnswer: flight,
      loseCall: flight,
      newWords: !newWording,
      oldApp: true,
      oldTrip: up,
      otherPerson: up,
      otherPhone: true,
      otherPhoneCloses: true,
      otherPhoneLate: true,
      overLimit: flight,
      read: up,
      restart: true,
      serverError: flight,
      signOut: up,
      tap: tappable,
      updateApp: newWording && mockApplication.wording !== NEW_WORDING,
      wait: true,
    };
    return (Object.keys(can) as Step[]).filter((step) => can[step]);
  };

  /** The one line that is true of a choice the server has answered for; null for none. */
  const lineOf = (id: ChildId, { action, past, refused, verdict }: Tap): Line | null => {
    if (past || verdict?.counted !== false) return null;
    if (action === 'withdrawn') return refused === 'guardian' && children[id].answered > trip.turns[id] ? 'contact' : 'stillOn';
    return typeof refused === 'object' && refused?.wording === PARENTAL_CONSENT_TEXT_VERSION ? 'update' : 'notGiven';
  };
  const checkChild = (id: ChildId) => {
    const child = children[id];
    const { tap } = child;
    const turn = shownTurn(id);
    const consent = consentAt(id, turn);
    // (d)
    if (!part(id).queryByText(STATE_WORDS[consent])) faults.push(`the screen does not show "${STATE_WORDS[consent]}", the newest the phone was told`);
    const drawn = part(id).queryAllByText(ANY_LINE);
    const line = (Object.keys(LINES) as Line[]).find((name) => part(id).queryByText(LINES[name])) ?? null;
    if (line) linesSeen.add(line);
    if (drawn.length > 1) faults.push('one child has two lines');
    // The last choice never left the phone, which said so.
    if (!tap) return;
    if (child.isOpen) {
      if (line && line !== 'unknown') faults.push(`"${LINES[line]}" is said of a choice nobody has answered for`);
      if (canTap(id)) faults.push('a second choice can be made while the first is open');
      return;
    }
    const { action, verdict } = tap;
    if (turn > verdict!.turn || consent === action) tap.past = true;
    // (b)
    if (line && line !== 'unknown' && child.server.has(tap.requestId)) faults.push('the app says no of a choice that counted');
    // (e)
    const due = lineOf(id, tap);
    if (line !== due) faults.push(`the line is ${line ? `"${LINES[line]}"` : 'missing'}, not ${due ? `"${LINES[due]}"` : 'none'}`);
    if (due === 'contact' && button(id)) faults.push('a withdrawal that cannot work is offered');
  };
  const check = () => {
    if (hasCard()) CHILDREN.forEach(checkChild);
  };

  /** The line stays: every call is answered, and time goes by. */
  const rest = async () => {
    pageOpen = true;
    if (!mockLine.up) await happen.lineUp();
    await redraw();
    const anyOpen = () => CHILDREN.some((id) => children[id].isOpen);
    // Longer than the longest wait between two tries, and every call answered well within its limit.
    for (let at = 0; at < 31 * 60_000 && (at === 0 || waiting().length || anyOpen()); at += 10_000) {
      while (waiting().length) {
        const flight = waiting()[0]!;
        await act(async () => respond(flight));
        await settle();
      }
      await settle(10_000);
    }
    check();
    // (c)
    if (anyOpen()) faults.push('a choice is still open though the line stayed');
    setAway(false);
    await read();
    for (const arrives of late.splice(0)) arrives();
    await read();
    if (ready().length !== CHILDREN.length) faults.push('nothing can be chosen for a child though the line stayed');
    for (const id of CHILDREN) {
      const { consent } = children[id].server.state;
      if (!part(id).queryByText(STATE_WORDS[consent])) faults.push(`at rest the screen does not show "${STATE_WORDS[consent]}", which the server has`);
    }
    check();
  };

  return {
    end: async () => {
      await screen.unmount();
      dropConsentChoices();
      jest.clearAllTimers();
    },
    next,
    rest: async () => {
      await rest();
      return faults[0] ?? null;
    },
    take: async (step: Step) => {
      const own: ReadonlySet<Step> = new Set(['appConnected', 'close', 'diskFull', 'lineDown', 'lineUp', 'oldTrip', 'otherPerson', 'overLimit', 'read', 'restart', 'signOut', 'tap', 'updateApp', 'wait']);
      if (own.has(step)) await happen[step]();
      else await act(async () => void happen[step]());
      await settle();
      check();
      return faults[0] ?? null;
    },
  };
}

/** The same numbers on every run, so an order that fails can be followed again. */
function dice(start: number) {
  let at = start;
  return () => (at = (at * 48271) % 2147483647) / 2147483647;
}

/** How likely each step is beside the others that can happen then. */
const WEIGHT: Partial<Record<Step, number>> = {
  accessBack: 0.7,
  accessGone: 0.5,
  answer: 4,
  lateCall: 2,
  newWords: 0.3,
  oldTrip: 0.7,
  otherPerson: 0.3,
  read: 1.5,
  signOut: 0.3,
  tap: 7,
};

function pick(can: readonly Step[], roll: () => number) {
  let at = roll() * can.reduce((sum, step) => sum + (WEIGHT[step] ?? 1), 0);
  return can.find((step) => (at -= WEIGHT[step] ?? 1) < 0) ?? can[0]!;
}

const ORDERS = Number(process.env.CONSENT_ORDERS ?? 400);
const SEED = Number(process.env.CONSENT_SEED ?? 7);
const LENGTH = 22;

beforeEach(() => {
  // With these two faked as well, an interval cleared at the moment it is due never ends (@sinonjs/fake-timers 15.4).
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, actions) => actions?.[1]?.onPress?.());
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it(`keeps the rules in ${ORDERS} random orders of ${LENGTH} steps`, async () => {
  const roll = dice(SEED);
  const taken = new Set<Step>();
  const linesSeen = new Set<Line>();
  let failed = 0;
  let first: string | null = null;
  for (let run = 0; run < ORDERS; run += 1) {
    const one = await world(roll, linesSeen);
    const order: Step[] = [];
    let fault: string | null = null;
    while (order.length < LENGTH && !fault) {
      const step = pick(one.next(), roll);
      order.push(step);
      taken.add(step);
      fault = await one.take(step);
    }
    fault ??= await one.rest();
    await one.end();
    if (fault) {
      failed += 1;
      first ??= `${fault}, after: ${order.map((step) => STEPS[step]).join('; ')}`;
    }
  }
  expect({ failed, first }).toEqual({ failed: 0, first: null });
  // Not passing for want of trying: every step was taken, and every line was on the screen.
  if (ORDERS >= 100) expect({ lines: [...linesSeen].sort(), steps: [...taken].sort() }).toEqual({ lines: Object.keys(LINES).sort(), steps: Object.keys(STEPS).sort() });
}, 300_000);
