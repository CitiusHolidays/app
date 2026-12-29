import { CUSTOMER_ERRORS, type ConsentState, PARENTAL_CONSENT_TEXT_VERSION, type TripDetail } from '@citius/backend/customer';
import { createMemoryStore, LiveStore } from '@citius/data';
import { customerTheme } from '@citius/ui';
import { contrast } from '@citius/ui/src/contrast-for-tests';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { ConvexError } from 'convex/values';
import { AccessibilityInfo, Alert, AppState, Dimensions, Linking, Platform, StyleSheet } from 'react-native';

import { FamilyCard } from '@/components/family-card';
import { en } from '@/i18n/locales/en';
import { hi } from '@/i18n/locales/hi';
import { darkTheme, lightColoursDrawn, renderWithTheme, themed } from '@/test/render';

import { consentRowKey, type SavedConsent } from './consent-row';
import { ConsentRuntime } from './consent-runtime';
import { CONSENT_LIMIT_MS, dropConsentChoices } from './consent-send';
import { AppConnection, ConsentLine, ConsentServer, type Flight } from './consent-server-for-tests';

/**
 * The children's consent on the real card, with the real work behind it and the phone's store on a disk that outlives
 * the app, against a server that numbers choices.
 */

const mockApp: { live: LiveStore } = { live: new LiveStore(createMemoryStore()) };
const mockSession = { language: 'en' as 'en' | 'hi', live: true, offline: false, user: 'parent' as string | null };
const mockToken = jest.fn();
/** The wording of the app that is installed. */
const mockApplication = { wording: '' };
let mockLine: ConsentLine;
/** The app's own connection, which can notice an outage that the phone does not. */
let mockConnection = new AppConnection();
let mockIds = 0;

jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String((mockIds += 1)).padStart(12, '0')}` }));
jest.mock('@citius/backend/customer', () => {
  const real = jest.requireActual('@citius/backend/customer');
  return new Proxy(real, { get: (target, name) => (name === 'PARENTAL_CONSENT_TEXT_VERSION' && mockApplication?.wording) || target[name] });
});
jest.mock('@citius/core', () => ({ createAppConvexClient: () => mockLine.connect() }));
jest.mock('@/lib/env', () => ({ publicConfig: { convexUrl: 'https://choices.convex.cloud', ok: true } }));
jest.mock('@/lib/clients', () => ({
  clients: {
    auth: {
      $store: { atoms: { session: { get: () => ({ data: mockSession.user ? { session: { id: `s-${mockSession.user}` }, user: { id: mockSession.user } } : null }) } } },
      convex: { token: () => mockToken() },
    },
    get convex() {
      return mockConnection;
    },
  },
}));
jest.mock('@/lib/app-store', () => ({ useAppStore: () => mockApp }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ live: mockSession.live, offline: mockSession.offline }) }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/i18n/i18n', () => {
  const words = { en: jest.requireActual('@/i18n/locales/en').en, hi: jest.requireActual('@/i18n/locales/hi').hi };
  const t = (key: string, vars: Record<string, string> = {}) =>
    (words[mockSession.language][key] as string).replace(/\{(\w+)\}/g, (_match: string, name: string) => vars[name] ?? '');
  return { useI18n: () => ({ t }) };
});

const UNKNOWN = 'We don’t know yet if this was saved. We’ll check again when you’re connected.';
const STILL_ON = 'Consent is still on. Withdraw it again if you still want to.';
const CONTACT = 'Consent is still on. Contact Citius Holidays to withdraw it.';
const NOT_SAVED = 'Your consent could not be saved. Try again.';
const NOT_WITHDRAWN = 'Your consent could not be withdrawn. Try again.';
const UPDATE = 'Update the app to give consent.';
const OFFLINE_LINE = 'You’re offline. Connect to the internet to give or withdraw consent.';
const ANY_LINE = /know yet|could not|still on|Update the app/;

let server: Record<'meera' | 'ravi', ConsentServer>;
let disk: ReturnType<typeof createMemoryStore>;
/** The trip on the screen, and whether it is the server's own. */
let trip: { live: boolean; minors: Partial<Record<'meera' | 'ravi', { consent: ConsentState; consentTurn?: number }>> };

const elements = () => {
  const detail = { minors: Object.entries(trip.minors).map(([travellerId, state]) => ({ ...state, fullName: `${travellerId} Testguest`, travellerId })) } as unknown as TripDetail;
  return (
    <>
      <ConsentRuntime />
      <FamilyCard detail={detail} live={trip.live} tripId="t1" />
    </>
  );
};
const pass = (ms = 0) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const redraw = async () => {
  await screen.rerender(themed(elements()));
  await pass();
};
const open = async () => {
  await renderWithTheme(elements());
  await pass();
};
/** The app's own connection brings the trip as the server has it. */
const read = async () => {
  trip = { live: true, minors: { ravi: server.ravi.state, meera: server.meera.state } };
  await redraw();
};
const line = async (up: boolean) => {
  mockLine.up = up;
  Object.assign(mockSession, { live: up, offline: !up });
  trip = { ...trip, live: up };
  await redraw();
};
/** The app is closed and opened again: what is on the disk stays, and the trip is the saved copy. */
const restart = async () => {
  await screen.unmount();
  dropConsentChoices();
  mockApp.live = new LiveStore(disk);
  trip = { ...trip, live: false };
  await open();
};
const row = (child = 'ravi') => disk.getJSON<SavedConsent>(consentRowKey('t1', child));
const button = (child: 'meera' | 'ravi' = 'ravi') => screen.getAllByRole('button')[child === 'ravi' ? 0 : 1]!;
const buttonState = (child: 'meera' | 'ravi' = 'ravi') => button(child).props.accessibilityState as { busy: boolean; disabled: boolean };
const tap = async (child: 'meera' | 'ravi' = 'ravi') => {
  await fireEvent.press(button(child));
  await pass();
};
const ON = { busy: false, disabled: false };
const OFF = { busy: false, disabled: true };
const BUSY = { busy: true, disabled: true };

const waiting = () => mockLine.flights.filter((flight) => flight.open);
const names = () => mockLine.flights.map(({ name }) => name);
/** The call reaches the server; what it says is given back. */
function reach({ args, name }: Flight) {
  const child = server[args.minorTravellerId as 'ravi'];
  return name === 'setParentalConsent' ? child.choose(args) : child.close(args);
}
const answer = (flight = waiting()[0]!) =>
  act(async () => {
    try {
      flight.resolve(reach(flight));
    } catch (error) {
      flight.reject(error);
    }
    await jest.advanceTimersByTimeAsync(0);
  });
const refuse = (error: unknown, flight = waiting()[0]!) =>
  act(async () => {
    flight.reject(error);
    await jest.advanceTimersByTimeAsync(0);
  });
const drop = (flight = waiting()[0]!) =>
  act(async () => {
    flight.drop();
    await jest.advanceTimersByTimeAsync(0);
  });

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 24, 9).getTime() });
  dropConsentChoices();
  mockLine = new ConsentLine();
  mockApplication.wording = '';
  mockConnection = new AppConnection();
  server = { meera: new ConsentServer(), ravi: new ConsentServer() };
  disk = createMemoryStore();
  mockApp.live = new LiveStore(disk);
  Object.assign(mockSession, { language: 'en', live: true, offline: false, user: 'parent' });
  mockToken.mockReset().mockImplementation(async () => ({ data: { token: mockSession.user } }));
  trip = { live: true, minors: { ravi: server.ravi.state, meera: server.meera.state } };
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, actions) => actions?.[1]?.onPress?.());
});
afterEach(() => {
  dropConsentChoices();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** Consent is given elsewhere, and the open page hears of it. */
const givenElsewhere = async () => {
  server.ravi.choose({ action: 'granted', textVersion: server.ravi.textVersion });
  await read();
};
/** Consent was given and is on the screen. */
const given = async () => {
  server.ravi.choose({ action: 'granted', textVersion: server.ravi.textVersion });
  trip.minors.ravi = server.ravi.state;
  await open();
};

describe('a consent choice for a server that numbers them', () => {
  it('is on the disk before it is sent, with the turn on the screen, and shows what the answer says without a second read', async () => {
    let onDisk: SavedConsent | null | undefined;
    let write: () => void = () => undefined;
    const setJSON = disk.setJSON;
    jest.spyOn(disk, 'setJSON').mockImplementationOnce((key, value) => new Promise((resolve) => (write = () => resolve(setJSON(key, value)))));
    await open();
    mockLine.onFlight = () => void row().then((saved) => (onDisk = saved));
    await tap();
    expect(buttonState()).toEqual(BUSY);
    expect(mockLine.made).toBe(0);
    await act(async () => write());
    await pass();
    const [flight] = waiting();
    expect(flight?.args).toEqual({ action: 'granted', choice: { requestId: expect.any(String), seenTurn: 0 }, minorTravellerId: 'ravi', textVersion: '2026-11-07', tripId: 't1' });
    expect(onDisk).toMatchObject({ action: 'granted', by: 'parent', kind: 'open', requestId: flight?.args.choice.requestId, seenTurn: 0 });
    await answer();
    expect(names()).toEqual(['setParentalConsent']);
    // The card's own trip is still the old one.
    expect(screen.getByText('Consent given')).toBeOnTheScreen();
    expect(buttonState()).toEqual(ON);
  });

  it.each([
    ['none', 'Give consent', NOT_SAVED],
    ['granted', 'Withdraw consent', NOT_WITHDRAWN],
  ] as const)('that the phone cannot save is not sent, and the app says so (consent %s)', async (before, name, words) => {
    if (before === 'granted') await given();
    else await open();
    jest.spyOn(disk, 'setJSON').mockRejectedValueOnce(new Error('disk full'));
    await tap();
    expect(mockLine.made).toBe(0);
    expect(screen.getByText(words)).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name })[0]!.props.accessibilityState).toEqual(ON);
    // The next one can be saved.
    await tap();
    await answer();
    expect(screen.queryByText(ANY_LINE)).toBeNull();
    expect(server.ravi.counted).toHaveLength(before === 'granted' ? 2 : 1);
  });

  it('gets a new request id and the new turn at every tap', async () => {
    await open();
    await tap();
    await answer();
    await tap();
    await answer();
    const [first, second] = mockLine.flights.map(({ args }) => args.choice);
    expect(second).toEqual({ requestId: expect.any(String), seenTurn: 1 });
    expect(second?.requestId).not.toBe(first?.requestId);
    expect(server.ravi.state).toEqual({ consent: 'withdrawn', consentTurn: 2 });
  });

  it('is made at the turn the question was asked at, not one that came in while it was open', async () => {
    let yes: (() => void) | undefined;
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, actions) => (yes = actions?.[1]?.onPress as () => void));
    await given();
    await fireEvent.press(button());
    server.ravi.choose({ action: 'withdrawn', textVersion: '' });
    server.ravi.choose({ action: 'granted', textVersion: server.ravi.textVersion });
    await read();
    await act(async () => yes!());
    await pass();
    expect(waiting()[0]?.args.choice.seenTurn).toBe(1);
    await answer();
    expect(screen.getByText(STILL_ON)).toBeOnTheScreen();
  });

  describe('that did not count', () => {
    it('says that consent is still on, with the withdraw button there, and sends nothing by itself', async () => {
      await given();
      // Another phone of the same parent closed a choice: consent stands, at a newer turn.
      server.ravi.close({ requestId: 'another-phone-0001', seenTurn: 1 });
      await tap();
      await answer();
      expect(screen.getByText(STILL_ON)).toBeOnTheScreen();
      expect(screen.getByText('Consent given')).toBeOnTheScreen();
      expect(screen.getAllByRole('button', { name: 'Withdraw consent' })[0]!.props.accessibilityState).toEqual(ON);
      await pass(60 * 60_000);
      expect(names()).toEqual(['setParentalConsent']);
      await tap();
      await answer();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
      expect(server.ravi.state.consent).toBe('withdrawn');
    });

    it('is told of after a restart too, until the consent is what the parent wanted, and then never again', async () => {
      await given();
      server.ravi.close({ requestId: 'another-phone-0001', seenTurn: 1 });
      await tap();
      await answer();
      await restart();
      expect(screen.getByText(STILL_ON)).toBeOnTheScreen();
      server.ravi.choose({ action: 'withdrawn', textVersion: '' });
      await read();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
      server.ravi.choose({ action: 'granted', textVersion: server.ravi.textVersion });
      await read();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
    });

    it('is shown as done when a withdrawal finds consent withdrawn already', async () => {
      await given();
      server.ravi.choose({ action: 'withdrawn', textVersion: '' });
      await tap();
      await answer();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
      expect(screen.getByText('Consent withdrawn')).toBeOnTheScreen();
    });

    it.each(['granted', 'withdrawn'] as const)('is told of no more once newer choices were made elsewhere, the page closed meanwhile, whatever they left (%s)', async (last) => {
      await open();
      if (last === 'granted') await givenElsewhere();
      const { action, line: words } = last === 'granted' ? { action: 'withdrawn' as const, line: STILL_ON } : { action: 'granted' as const, line: NOT_SAVED };
      await tap();
      await drop();
      await answer();
      expect(screen.getByText(words)).toBeOnTheScreen();
      // Still true at the same turn, also when the trip is read.
      await read();
      expect(screen.getByText(words)).toBeOnTheScreen();
      await screen.unmount();
      server.ravi.choose({ action, textVersion: server.ravi.textVersion });
      server.ravi.choose({ action: last, textVersion: server.ravi.textVersion });
      await open();
      await read();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
      expect(await row()).toMatchObject({ kind: 'settled', missed: null });
      expect(buttonState()).toEqual(ON);
    });

    it('says that giving was not saved, and shows what stands', async () => {
      await open();
      server.ravi.choose({ action: 'withdrawn', textVersion: '' });
      await tap();
      await answer();
      expect(screen.getByText(NOT_SAVED)).toBeOnTheScreen();
      expect(screen.getByText('Consent withdrawn')).toBeOnTheScreen();
      expect(buttonState()).toEqual(ON);
    });
  });

  describe('that this account may not make now', () => {
    /** The withdrawal is refused, and the close says that consent stands. */
    const refused = async () => {
      await given();
      server.ravi.away = true;
      await tap();
      await answer();
    };
    const offered = () => screen.queryByRole('button', { name: 'Withdraw consent' });

    it('says to contact Citius, with the way there in place of the withdraw button, once and after a restart too', async () => {
      const system = jest.replaceProperty(Platform, 'OS', 'ios');
      const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
      const mail = jest.spyOn(Linking, 'openURL').mockImplementation(async () => undefined);
      try {
        await refused();
        await answer();
        for (const again of [false, true]) {
          if (again) await restart();
          expect(screen.getByText(CONTACT)).toBeOnTheScreen();
          expect(screen.getByText('Consent given')).toBeOnTheScreen();
          expect(offered()).toBeNull();
          expect(say.mock.calls).toEqual(Array.from({ length: again ? 2 : 1 }, () => [CONTACT]));
        }
        await fireEvent.press(screen.getByRole('button', { name: 'Email Citius Holidays' }));
        expect(mail.mock.calls).toEqual([['mailto:info@citiusholidays.com']]);
        expect(names()).toEqual(['setParentalConsent', 'closeParentalConsentChoice']);
      } finally {
        system.restore();
      }
    });

    it.each([
      ['had no answer at first', () => drop()],
      ['was still on its way', () => undefined],
    ])('knows why after a restart, when the close %s', async (_when, happens) => {
      await refused();
      await happens();
      await restart();
      await answer();
      expect(screen.getByText(CONTACT)).toBeOnTheScreen();
      expect(offered()).toBeNull();
    });

    it('can be made again once a newer trip lists the child, and a trip from before does not count', async () => {
      await refused();
      await answer();
      await redraw();
      expect(screen.getByText(CONTACT)).toBeOnTheScreen();
      server.ravi.away = false;
      await read();
      expect(screen.queryByText(CONTACT)).toBeNull();
      expect(screen.getByText(STILL_ON)).toBeOnTheScreen();
      await tap();
      await answer();
      expect(screen.getByText('Consent withdrawn')).toBeOnTheScreen();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
    });

    it('is told of no more once the trip says that consent was withdrawn', async () => {
      await refused();
      await answer();
      server.ravi.away = false;
      server.ravi.choose({ action: 'withdrawn', textVersion: '' });
      await read();
      expect(screen.getByText('Consent withdrawn')).toBeOnTheScreen();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
      expect(buttonState()).toEqual(ON);
    });

    it('offers the withdrawal when the close is refused as well, but the trip read then lists the child', async () => {
      await refused();
      await refuse(new ConvexError(CUSTOMER_ERRORS.consentNotGuardian));
      await act(async () => waiting()[0]!.resolve({ minors: [{ ...server.ravi.state, consentTurn: 2, travellerId: 'ravi' }] }));
      await pass();
      expect(screen.getByText(STILL_ON)).toBeOnTheScreen();
      expect(offered()).toBeOnTheScreen();
    });

    it('keeps the words for giving consent as they are', async () => {
      await open();
      server.ravi.away = true;
      await tap();
      await answer();
      await answer();
      expect(screen.getByText(NOT_SAVED)).toBeOnTheScreen();
      expect(buttonState()).toEqual(ON);
    });
  });

  it('that counted and was changed since shows the consent as it is now, and says nothing', async () => {
    await open();
    await tap();
    const [flight] = waiting();
    reach(flight!);
    server.ravi.choose({ action: 'withdrawn', textVersion: '' });
    await answer();
    expect(screen.queryByText(ANY_LINE)).toBeNull();
    expect(screen.getByText('Consent withdrawn')).toBeOnTheScreen();
  });

  describe('that got no answer', () => {
    it.each([
      ['had landed', true, 'Consent given', null],
      ['had not', false, 'Consent not given yet', NOT_SAVED],
    ] as const)('is closed at once, and that says whether it %s', async (_name, landed, state, words) => {
      await open();
      await tap();
      const [flight] = waiting();
      if (landed) reach(flight!);
      await drop();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
      expect(buttonState()).toEqual(BUSY);
      const { choice, minorTravellerId, tripId } = flight!.args;
      expect(waiting().map(({ args, name }) => [name, args])).toEqual([['closeParentalConsentChoice', { ...choice, minorTravellerId, tripId }]]);
      await answer();
      expect(screen.getAllByText(state)[0]).toBeOnTheScreen();
      expect(screen.queryByText(ANY_LINE)?.props.children ?? null).toBe(words);
      expect(buttonState()).toEqual(ON);
      // Arriving now, it changes nothing.
      const before = server.ravi.state;
      reach(flight!);
      expect(server.ravi.state).toEqual(before);
    });

    it('within the limit of 20 seconds is closed too', async () => {
      await open();
      await tap();
      await pass(CONSENT_LIMIT_MS);
      expect(names()).toEqual(['setParentalConsent', 'closeParentalConsentChoice']);
    });

    it.each(['ios', 'android'] as const)('is not known yet the moment 20 seconds have passed, while the close goes on, and each line is told once (%s)', async (os) => {
      const system = jest.replaceProperty(Platform, 'OS', os);
      const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
      const told = (...lines: string[]) => expect(say.mock.calls.flat()).toEqual(os === 'ios' ? lines : []);
      try {
        await open();
        await tap();
        await pass(CONSENT_LIMIT_MS - 1000);
        expect(buttonState()).toEqual(BUSY);
        expect(screen.queryByText(ANY_LINE)).toBeNull();
        await pass(1000);
        // The close is still on its way.
        expect(waiting().map(({ name }) => name)).toEqual(['closeParentalConsentChoice']);
        expect(screen.getByText(UNKNOWN).props.accessibilityLiveRegion).toBe('polite');
        expect([buttonState('ravi'), buttonState('meera')]).toEqual([OFF, ON]);
        await pass(CONSENT_LIMIT_MS / 2);
        told(UNKNOWN);
        await answer();
        expect(screen.queryByText(UNKNOWN)).toBeNull();
        expect(screen.getByText(NOT_SAVED).props.accessibilityLiveRegion).toBe('polite');
        expect(buttonState()).toEqual(ON);
        told(UNKNOWN, NOT_SAVED);
      } finally {
        system.restore();
      }
    });

    it('is not known yet 20 seconds after the tap, also when the line dropped before that', async () => {
      await open();
      await tap();
      await pass(5000);
      const [flight] = waiting();
      reach(flight!);
      await drop();
      await pass(14_000);
      expect(buttonState()).toEqual(BUSY);
      await pass(1000);
      expect(screen.getByText(UNKNOWN)).toBeOnTheScreen();
      expect(buttonState()).toEqual(OFF);
      await answer();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
      expect(screen.getByText('Consent given')).toBeOnTheScreen();
    });

    it('counts the 20 seconds of each tap by itself', async () => {
      await open();
      await tap();
      await pass(5000);
      await answer();
      await tap();
      await pass(CONSENT_LIMIT_MS - 1000);
      expect(buttonState()).toEqual(BUSY);
      await pass(1000);
      expect(screen.getByText(UNKNOWN)).toBeOnTheScreen();
    });

    it.each([
      ['a refusal', () => refuse(new ConvexError(CUSTOMER_ERRORS.consentNotGuardian))],
      ['a server error', () => refuse(new Error('Server Error'))],
    ])('but %s is closed as well: an earlier copy may have landed', async (_name, happens) => {
      await open();
      await tap();
      reach(waiting()[0]!);
      await happens();
      await answer();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
      expect(screen.getByText('Consent given')).toBeOnTheScreen();
    });

    it('asks for an app update when the server no longer takes this wording, also when the close gets no answer at first', async () => {
      await open();
      server.ravi.textVersion = '2027-01-01';
      await tap();
      await answer();
      await drop();
      expect(screen.getByText(UNKNOWN)).toBeOnTheScreen();
      await restart();
      await answer();
      expect(screen.getByText(UPDATE)).toBeOnTheScreen();
      expect(server.ravi.counted).toEqual([]);
    });

    it('asks for an app update only until the app is updated; then it says that the choice was not saved', async () => {
      await open();
      server.ravi.textVersion = '2027-01-01';
      await tap();
      await answer();
      await answer();
      await restart();
      expect(screen.getByText(UPDATE)).toBeOnTheScreen();
      mockApplication.wording = '2027-01-01';
      await restart();
      expect(screen.queryByText(UPDATE)).toBeNull();
      expect(screen.getByText(NOT_SAVED)).toBeOnTheScreen();
      await line(true);
      await tap();
      await answer();
      expect(screen.getByText('Consent given')).toBeOnTheScreen();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
    });

    it('nor to its close is not known yet: no "could not", both ways off, the other child left alone, and longer waits each time', async () => {
      await open();
      await tap();
      await drop();
      await drop();
      expect(screen.getByText(UNKNOWN)).toBeOnTheScreen();
      expect([buttonState('ravi'), buttonState('meera')]).toEqual([OFF, ON]);
      await tap();
      expect(names()).toHaveLength(2);
      const asked: number[] = [];
      const start = Date.now();
      mockLine.onFlight = ({ name }) => {
        expect(name).toBe('closeParentalConsentChoice');
        asked.push(Math.round((Date.now() - start) / 60_000));
      };
      for (let at = 0; at < 4 * 60; at += 1) {
        await pass(30_000);
        if (waiting().length) await drop();
      }
      // 30 s, 1, 2, 4, 8, 16 and then 30 minutes apart.
      expect(asked.length).toBeGreaterThan(6);
      expect(asked.length).toBeLessThan(10);
      mockLine.onFlight = () => undefined;
      await tap('meera');
      await answer(waiting().find(({ args }) => args.minorTravellerId === 'meera'));
      expect(server.meera.state.consent).toBe('granted');
      expect(screen.getAllByText(ANY_LINE)).toHaveLength(1);
    });

    it('is closed the moment the line is back, before anything else can be chosen', async () => {
      await open();
      await tap();
      await drop();
      await line(false);
      await pass(CONSENT_LIMIT_MS);
      await pass(60 * 60_000);
      expect(names()).toEqual(['setParentalConsent', 'closeParentalConsentChoice']);
      expect(screen.getByText(UNKNOWN)).toBeOnTheScreen();
      expect(screen.getByText(OFFLINE_LINE)).toBeOnTheScreen();
      await line(true);
      expect(buttonState()).toEqual(OFF);
      expect(names().at(-1)).toBe('closeParentalConsentChoice');
      await answer();
      expect(buttonState()).toEqual(ON);
      expect(screen.getByText(NOT_SAVED)).toBeOnTheScreen();
    });

    it('is closed the moment the app’s own connection is back after an outage the phone did not notice', async () => {
      await open();
      await tap();
      await drop();
      await drop();
      for (let at = 0; at < 8; at += 1) {
        await pass(30_000);
        if (waiting().length) await drop();
      }
      // The next look would be in 3 minutes.
      const tries = names().length;
      await act(async () => mockConnection.tell());
      await pass(30_000);
      expect(names()).toHaveLength(tries);
      await act(async () => mockConnection.comeBack());
      await pass();
      expect(names()).toHaveLength(tries + 1);
      await answer();
      expect(screen.queryByText(UNKNOWN)).toBeNull();
      expect(buttonState()).toEqual(ON);
    });

    it.each(['the tap’s own close', 'a later one'])('is asked about again at once, and once, when the connection came back during %s', async (which) => {
      await open();
      await tap();
      await drop();
      if (which === 'a later one') {
        await drop();
        await pass(30_000);
      }
      const tries = names().length;
      await act(async () => mockConnection.comeBack());
      await pass();
      expect(names()).toHaveLength(tries);
      await drop();
      await pass();
      expect(names()).toHaveLength(tries + 1);
      // Still no answer: a connection that came back once is no reason to go on without a pause, which starts afresh.
      await drop();
      await pass(20_000);
      expect(names()).toHaveLength(tries + 1);
      await pass(30_000);
      expect(names()).toHaveLength(tries + 2);
      expect(screen.getByText(UNKNOWN)).toBeOnTheScreen();
    });

    it('is closed on coming back to the app when its wait is over', async () => {
      const listeners: ((state: string) => void)[] = [];
      jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (state: string) => void) => {
        listeners.push(listener);
        return { remove: () => undefined };
      }) as never);
      await open();
      await tap();
      await drop();
      await drop();
      const before = names().length;
      // Asleep: the clock moves on, the timers do not.
      jest.setSystemTime(Date.now() + 30_000);
      await act(async () => listeners.at(-1)!('active'));
      await pass();
      expect(names()).toHaveLength(before + 1);
    });

    it('survives a restart: it is closed first, never sent again, on any screen', async () => {
      await open();
      await tap();
      const [flight] = waiting();
      await screen.unmount();
      dropConsentChoices();
      mockApp.live = new LiveStore(disk);
      trip = { ...trip, live: false };
      // Another screen: the trip's page is not open.
      await renderWithTheme(<ConsentRuntime />);
      await pass();
      expect(names()).toEqual(['setParentalConsent', 'closeParentalConsentChoice']);
      await answer();
      await screen.unmount();
      await open();
      expect(screen.getByText(NOT_SAVED)).toBeOnTheScreen();
      expect(reach(flight!)).toMatchObject({ outcome: 'not_counted' });
    });

    it.each([
      ['UNAUTHORIZED', new ConvexError('UNAUTHORIZED')],
      ['AUTH_IDENTITY_CONFLICT', new ConvexError('AUTH_IDENTITY_CONFLICT')],
      ['a server error', new Error('Server Error')],
    ])('keeps the choice when its close is refused with %s', async (_name, error) => {
      await open();
      await tap();
      await drop();
      await refuse(error);
      expect(screen.getByText(UNKNOWN)).toBeOnTheScreen();
      expect(await row()).toMatchObject({ attempts: 1, kind: 'open' });
    });

    it.each([CUSTOMER_ERRORS.consentNotGuardian, CUSTOMER_ERRORS.accountDeleted, CUSTOMER_ERRORS.consentChoiceInvalid, CUSTOMER_ERRORS.consentRequestReused])(
      'ends with %s, and the trip is read',
      async (code) => {
        await given();
        await tap();
        await drop();
        await refuse(new ConvexError(code));
        expect(names().at(-1)).toBe('getMyTrip');
        expect(screen.queryByText(ANY_LINE)).toBeNull();
        await act(async () => waiting()[0]!.resolve({ minors: [{ ...server.ravi.state, travellerId: 'ravi' }] }));
        await pass();
        expect(screen.getByText(STILL_ON)).toBeOnTheScreen();
        expect(buttonState()).toEqual(ON);
      }
    );

    it('is forgotten when the trip has no such child any more', async () => {
      await open();
      await tap();
      await drop();
      await refuse(new ConvexError(CUSTOMER_ERRORS.consentNotGuardian));
      await act(async () => waiting()[0]!.resolve(null));
      await pass();
      expect(await row()).toBeNull();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
    });
  });

  describe('and the trip', () => {
    it('never puts an older state back: not an older reading, not the copy saved on the phone', async () => {
      await open();
      const old = trip;
      await tap();
      await answer();
      await redraw();
      expect(screen.getByText('Consent given')).toBeOnTheScreen();
      await restart();
      expect(trip.minors).toEqual(old.minors);
      expect(screen.getByText('Consent given')).toBeOnTheScreen();
      // The next choice is made at the newer turn.
      await tap();
      expect(waiting()[0]?.args.choice.seenTurn).toBe(1);
    });

    it('shows the trip when that is the newer one', async () => {
      await open();
      await tap();
      await answer();
      server.ravi.choose({ action: 'withdrawn', textVersion: '' });
      await read();
      expect(screen.getByText('Consent withdrawn')).toBeOnTheScreen();
    });

    it('waits for the server’s own trip when the saved copy has no turn, and leaves the call without a choice to a server that has none', async () => {
      trip = { live: false, minors: { ravi: { consent: 'none' }, meera: { consent: 'none' } } };
      await open();
      expect([buttonState('ravi'), buttonState('meera')]).toEqual([OFF, OFF]);
      await tap();
      expect(mockLine.made).toBe(0);
      trip = { ...trip, live: true };
      await redraw();
      expect(buttonState()).toEqual(ON);
      await tap();
      expect(waiting()[0]?.args).toEqual({ action: 'granted', minorTravellerId: 'ravi', textVersion: '2026-11-07', tripId: 't1' });
      expect(await row()).toBeNull();
      await screen.unmount();
      dropConsentChoices();
      await open();
      await read();
      await tap();
      expect(waiting().at(-1)?.args.choice).toEqual({ requestId: expect.any(String), seenTurn: 0 });
    });
  });

  describe('at sign-out', () => {
    it.each([
      ['while it is saved', 'save'],
      ['while it is sent', 'send'],
      ['while it is closed', 'close'],
      ['while it waits', 'wait'],
    ] as const)('ends %s: nothing is written, shown or sent after it', async (_name, at) => {
      let write: () => void = () => undefined;
      const setJSON = disk.setJSON;
      if (at === 'save') jest.spyOn(disk, 'setJSON').mockImplementationOnce((key, value) => new Promise((resolve) => (write = () => resolve(setJSON(key, value)))));
      await open();
      await tap();
      if (at === 'close' || at === 'wait') await drop();
      if (at === 'wait') await drop();
      const [flight] = waiting();
      const sent = names().length;
      // As the session does: at once, then the wipe, however long the server takes to end the session.
      await act(async () => dropConsentChoices());
      mockSession.live = false;
      await screen.rerender(themed(<ConsentRuntime />));
      await act(async () => write());
      if (flight) await answer(flight);
      await pass(CONSENT_LIMIT_MS);
      expect(names()).toHaveLength(sent);
      await act(async () => mockApp.live.wipe());
      const left = await disk.keys('');
      expect(left).toEqual([]);

      Object.assign(mockSession, { live: true, user: 'next person' });
      await redraw();
      await pass(60 * 60_000);
      expect(screen.queryByText(ANY_LINE)).toBeNull();
      expect(buttonState()).toEqual(ON);
      expect(names()).toHaveLength(sent);
      expect(await disk.keys('')).toEqual([]);
    });

    it('starts no run that was asked for before it', async () => {
      await open();
      await tap();
      await drop();
      await drop();
      await tap('meera');
      await drop();
      await drop();
      await pass(30_000);
      const sent = names().length;
      // Both are being closed, and a change asks for one more run.
      expect(waiting()).toHaveLength(2);
      await act(async () => void mockApp.live.set(consentRowKey('t1', 'third'), { ...(await row())!, attempts: 0, minorTravellerId: 'third', nextAttemptAt: 0 }));
      mockSession.live = false;
      await redraw();
      await act(async () => dropConsentChoices());
      await pass(1000);
      expect(names()).toHaveLength(sent);
    });
  });

  describe('goes out as the person who tapped', () => {
    it('or not at all: neither the choice nor its close goes with someone else’s token', async () => {
      await open();
      mockToken.mockResolvedValue({ data: { token: 'next person' } });
      await tap();
      expect(mockLine.flights).toEqual([]);
      expect(screen.getByText(UNKNOWN)).toBeOnTheScreen();
      mockToken.mockResolvedValue({ data: { token: 'parent' } });
      await pass(30_000);
      expect(waiting().map(({ as, name }) => [as, name])).toEqual([['parent', 'closeParentalConsentChoice']]);
    });

    it('and one left on the phone by someone else is dropped, not closed', async () => {
      await open();
      await tap();
      await drop();
      await drop();
      mockSession.user = 'next person';
      const sent = names().length;
      await restart();
      expect(names()).toHaveLength(sent);
      expect(await row()).toBeNull();
      expect(screen.queryByText(ANY_LINE)).toBeNull();
    });

    it('and is not sent when nobody is known to be signed in', async () => {
      await open();
      mockSession.user = null;
      await tap();
      expect(mockLine.made).toBe(0);
      expect(screen.getByText(NOT_SAVED)).toBeOnTheScreen();
    });
  });

  it.each([
    ['ios', 1],
    ['android', 0],
  ] as const)('tells a screen reader once that it is not known yet: on %s, %i spoken by the app', async (os, spoken) => {
    const system = jest.replaceProperty(Platform, 'OS', os);
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
    try {
      await open();
      await tap();
      await drop();
      await drop();
      // Asked again twice without an answer: the line stands still.
      await pass(30_000);
      await drop();
      await pass(60_000);
      await drop();
      expect(names()).toHaveLength(4);
      expect(say.mock.calls).toEqual(Array.from({ length: spoken }, () => [UNKNOWN]));
      // Android speaks the live region itself.
      expect(screen.getByText(UNKNOWN).props.accessibilityLiveRegion).toBe('polite');
    } finally {
      system.restore();
    }
  });

  it.each([
    ['day', customerTheme],
    ['night', darkTheme],
  ] as const)('keeps red for what went wrong: not known yet stands in the calm box, readable by %s', async (_when, theme) => {
    await renderWithTheme(elements(), theme);
    await pass();
    const box = (words: string) => {
      const text = screen.getByText(words);
      let around = text.parent;
      while (around && !StyleSheet.flatten(around.props.style)?.backgroundColor) around = around.parent;
      const ground = StyleSheet.flatten(around!.props.style).backgroundColor as string;
      expect(contrast(StyleSheet.flatten(text.props.style).color as string, ground)).toBeGreaterThanOrEqual(4.5);
      return ground;
    };
    await tap();
    await pass(CONSENT_LIMIT_MS);
    expect(box(UNKNOWN)).toBe(theme.color.fill);
    await answer();
    expect(box(NOT_SAVED)).toBe(theme.color.dangerSoft);
    await tap();
    await answer();
    await tap();
    await drop();
    await answer();
    expect(box(STILL_ON)).toBe(theme.color.dangerSoft);
  });

  it.each([
    ['en', 'trip.consentUnknown'],
    ['hi', 'trip.consentUnknown'],
    ['en', 'trip.consentStillOn'],
    ['hi', 'trip.consentStillOn'],
    ['en', 'trip.consentContact'],
    ['hi', 'trip.consentContact'],
    ['en', 'trip.consentUpdateApp'],
    ['hi', 'trip.consentUpdateApp'],
  ] as const)('lets its line wrap in full in the dark at the largest text (%s, %s)', async (language, key) => {
    mockSession.language = language;
    const window = Dimensions.get('window');
    const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    const base = { by: 'parent', held: null, minorTravellerId: 'ravi', tripId: 't1' };
    const rows: Record<typeof key, SavedConsent> = {
      'trip.consentContact': { ...base, held: { consent: 'granted', consentTurn: 5 }, kind: 'settled', missed: { action: 'withdrawn', refused: { kind: 'guardian' } } },
      'trip.consentStillOn': { ...base, held: { consent: 'granted', consentTurn: 5 }, kind: 'settled', missed: { action: 'withdrawn', refused: null } },
      'trip.consentUnknown': { ...base, action: 'granted', attempts: 1, kind: 'open', nextAttemptAt: Date.now() + 60_000, refused: null, requestId: 'request-0000000001', seenTurn: 0 },
      'trip.consentUpdateApp': { ...base, kind: 'settled', missed: { action: 'granted', refused: { kind: 'wording', version: PARENTAL_CONSENT_TEXT_VERSION } } },
    };
    await disk.setJSON(consentRowKey('t1', 'ravi'), rows[key]);
    try {
      await textSize(3.1);
      await renderWithTheme(elements(), darkTheme);
      await pass();
      const words = screen.getByText({ en, hi }[language][key]!);
      expect(words.props.numberOfLines).toBeUndefined();
      expect(words.props.maxFontSizeMultiplier).toBeUndefined();
      expect(StyleSheet.flatten(words.props.style)).not.toHaveProperty('height');
      expect(lightColoursDrawn()).toEqual([]);
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });
});
