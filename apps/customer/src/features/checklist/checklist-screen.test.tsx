import type { TripDetail } from '@citius/backend/customer';
import { createMemoryStore, LiveStore } from '@citius/data';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { ConvexError } from 'convex/values';
import { AppState, Dimensions, Linking, StyleSheet, Text } from 'react-native';

import ChecklistScreen from '@/app/trip/[id]/checklist';
import { createI18n } from '@/i18n/create-i18n';
import { languageFor } from '@/i18n/languages';
import { useTrip } from '@/features/trips/use-trips';
import { seedDetail } from '@/specimens/seed';
import { darkTheme, lightColoursDrawn, renderWithTheme, themed } from '@/test/render';

import { remindersKey } from './reminders';
import { ChecklistRuntime } from './runtime';
import { ChecklistSection } from './section';
import { pageTitle } from './words';
import { TICKS_PREFIX } from './ticks';

const NOW = new Date(2026, 11, 11, 9, 41).getTime();

const mockNet = { failing: false, offline: false, signedIn: true };
const mockApp: { live: LiveStore } = { live: new LiveStore(createMemoryStore()) };
const mockServer = { mutation: jest.fn(), query: jest.fn() };
const mockPush = jest.fn();
let mockAnswer: TripDetail | undefined;

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, push: (...args: unknown[]) => mockPush(...args) },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: 't1' }),
  useRootNavigationState: () => ({ key: 'root' }),
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/app-store', () => {
  const { useLiveValue } = jest.requireActual('@citius/data');
  return { useAppStore: () => mockApp, useStoredValue: (key: string | null, initial: unknown) => useLiveValue(mockApp.live, key, initial) };
});
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const i18n = createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/features/session/session', () => ({
  useCustomerSession: () => ({ gate: { kind: mockNet.signedIn ? 'signedIn' : 'signedOut' }, live: mockNet.signedIn && !mockNet.offline, offline: mockNet.offline }),
}));
jest.mock('@/lib/clients', () => ({ clients: null }));
jest.mock('convex/react', () => ({
  useConvex: () => mockServer,
  useQuery: (_ref: unknown, args: unknown) => {
    // As Convex does: a query that failed throws while drawing.
    if (args !== 'skip' && mockNet.failing) throw new Error('server');
    return args === 'skip' ? undefined : mockAnswer;
  },
}));
jest.mock('@/specimens/use-seeded-data', () => ({ useTripData: (id: string) => ({ offline: mockNet.offline, trip: jest.requireActual('@/features/trips/use-trips').useTrip(id) }) }));

const mockPhone = {
  allowed: { canAskAgain: true, granted: false, status: 'undetermined' },
  held: new Map<string, { content: { body: string; data: { at: number; tripId: string }; title: string }; identifier: string }>(),
  opened: null as ((response: unknown) => void) | null,
  request: jest.fn(),
  /** What the phone already showed and still lists. */
  shown: [] as { request: unknown }[],
};
jest.mock('expo-notifications', () => ({
  addNotificationResponseReceivedListener: (listener: (response: unknown) => void) => {
    mockPhone.opened = listener;
    return { remove: () => undefined };
  },
  AndroidImportance: { DEFAULT: 3 },
  cancelScheduledNotificationAsync: async (id: string) => void mockPhone.held.delete(id),
  clearLastNotificationResponse: () => undefined,
  dismissNotificationAsync: async (id: string) => void (mockPhone.shown = mockPhone.shown.filter(({ request }) => (request as { identifier: string }).identifier !== id)),
  getAllScheduledNotificationsAsync: async () => [...mockPhone.held.values()],
  getLastNotificationResponse: () => null,
  getPermissionsAsync: async () => mockPhone.allowed,
  getPresentedNotificationsAsync: async () => mockPhone.shown,
  requestPermissionsAsync: () => mockPhone.request(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  scheduleNotificationAsync: async (request: { content: never; identifier: string }) => void mockPhone.held.set(request.identifier, request),
  setNotificationChannelAsync: async () => null,
  setNotificationHandler: () => undefined,
}));

/** What the view that holds `text` takes of its row: the nearest one that says so. */
function shareOf(text: ReturnType<typeof screen.getByText>) {
  for (let at = text.parent; at; at = at.parent) {
    const { flex, flexBasis, flexGrow, width } = (StyleSheet.flatten(at.props.style) ?? {}) as Record<string, unknown>;
    if (flex !== undefined || flexGrow !== undefined) return { flex, flexBasis, flexGrow, width };
  }
  return null;
}

/** The example trip, under a real trip's id. */
function trip(change: (detail: TripDetail) => TripDetail = (detail) => detail) {
  const detail = seedDetail('seed-ready', NOW)!;
  return change({ ...detail, trip: { ...detail.trip, tripId: 't1' } });
}
const ticked = (detail: TripDetail, id: string) => ({ ...detail, checklist: detail.checklist!.map((row) => (row.id === id && row.travellerId === 'me' ? { ...row, state: 'done' as const } : row)) });
const settle = () => act(async () => void (await jest.advanceTimersByTimeAsync(50)));

const App = ({ children }: { children?: React.ReactNode }) => (
  <>
    <ChecklistRuntime />
    {children}
  </>
);
const show = async (element = <ChecklistScreen />, theme?: typeof darkTheme) => {
  const view = await renderWithTheme(<App>{element}</App>, theme);
  await settle();
  return view;
};
const briefing = () => screen.getByRole('checkbox', { name: /Read the trip briefing/ });
const heldAt = () => [...mockPhone.held.values()].map(({ content }) => `${new Date(content.data.at).toString().slice(4, 21)} ${content.body}`).sort();

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  mockNet.failing = false;
  mockNet.offline = false;
  mockNet.signedIn = true;
  mockApp.live = new LiveStore(createMemoryStore());
  mockAnswer = trip();
  mockServer.mutation.mockReset().mockImplementation(async (_ref: unknown, { done, itemId }: { done: boolean; itemId: string }) => {
    if (done) mockAnswer = ticked(mockAnswer!, itemId);
    return { state: done ? 'done' : 'todo', updatedAt: NOW };
  });
  mockServer.query.mockReset().mockImplementation(async () => mockAnswer);
  mockPush.mockReset();
  mockPhone.allowed = { canAskAgain: true, granted: false, status: 'undetermined' };
  mockPhone.held.clear();
  mockPhone.shown = [];
  mockPhone.request.mockReset().mockImplementation(async () => (mockPhone.allowed = { canAskAgain: true, granted: true, status: 'granted' }));
});
afterEach(() => jest.useRealTimers());

describe('the checklist screen', () => {
  it('has a tick for the traveller’s own rows alone, and says where Citius’s stand', async () => {
    await show();
    expect(screen.getByLabelText('6 of 13 ready')).toBeOnTheScreen();
    expect(screen.getAllByRole('checkbox')).toHaveLength(5);
    expect(screen.queryByRole('checkbox', { name: /Passport|Visa|Ticket|insurance/ })).toBeNull();
    expect(screen.getByText('Not needed')).toBeOnTheScreen();
    // Mira's passport, and the insurance.
    expect(screen.getAllByText('Not confirmed yet')).toHaveLength(2);
    expect(screen.getByRole('header', { name: 'Mira Rao' })).toBeOnTheScreen();
    // The passport Citius still waits for, and no other row, rings the tour manager.
    expect(screen.getAllByRole('button', { name: 'Call Rahul Mehta' })).toHaveLength(1);
  });

  it('keeps a tick made offline, through a restart, and sends it once', async () => {
    const disk = createMemoryStore();
    mockApp.live = new LiveStore(disk);
    const online = await show();
    await online.unmount();
    mockNet.offline = true;
    const offline = await show();
    await fireEvent.press(briefing());
    await settle();
    expect(briefing().props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByText('Sends when you’re online')).toBeOnTheScreen();
    expect(screen.getByLabelText('7 of 13 ready')).toBeOnTheScreen();
    await offline.unmount();

    mockApp.live = new LiveStore(disk);
    const restarted = await show();
    expect(briefing().props.accessibilityState).toEqual({ checked: true });
    expect(mockServer.mutation).not.toHaveBeenCalled();
    await restarted.unmount();

    mockNet.offline = false;
    await show();
    await act(async () => void (await jest.advanceTimersByTimeAsync(120_000)));
    expect(mockServer.mutation).toHaveBeenCalledTimes(1);
    expect(mockServer.mutation).toHaveBeenCalledWith(expect.anything(), { done: true, itemId: 'briefing', travellerId: 'me', tripId: 't1' });
    expect(briefing().props.accessibilityState).toEqual({ checked: true });
    expect(await disk.keys(TICKS_PREFIX)).toEqual([]);
  });

  it('sends a tick from anywhere in the app, and the saved trip then says it too', async () => {
    await (await show(<></>)).unmount();
    await mockApp.live.set('trips:detail:t1', { savedAt: 1, shape: 1, value: trip() });
    await mockApp.live.set(`${TICKS_PREFIX}t1:me:briefing`, { attempts: 0, done: true, itemId: 'briefing', nextAttemptAt: 0, travellerId: 'me', tripId: 't1' });
    await (await show(<></>)).unmount();
    mockNet.offline = true;
    // Read as `useTrip` reads it, so the two agree on where a trip is kept.
    const Saved = () => <>{useTrip('t1').data?.checklist?.find((row) => row.id === 'briefing')?.state === 'done' ? <ChecklistScreen /> : null}</>;
    await show(<Saved />);
    expect(briefing().props.accessibilityState).toEqual({ checked: true });
    expect(screen.queryByText('Sends when you’re online')).toBeNull();
  });

  it('says a tick is not through yet while Citius’s server keeps failing, then sends it the moment the connection is back', async () => {
    mockServer.mutation.mockReset().mockRejectedValue(new Error('server'));
    const view = await show();
    await fireEvent.press(briefing());
    await settle();
    await act(async () => void (await jest.advanceTimersByTimeAsync(3_600_000)));
    expect(screen.getByText('Not sent yet. We’ll try again')).toBeOnTheScreen();
    expect(briefing().props.accessibilityLabel).toMatch(/Not sent yet/);
    const again = async (offline: boolean) => {
      mockNet.offline = offline;
      await view.rerender(themed(<App><ChecklistScreen /></App>));
      await settle();
    };
    await again(true);
    mockServer.mutation.mockReset().mockResolvedValue({ state: 'done', updatedAt: NOW });
    await again(false);
    expect(mockServer.mutation).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Not sent yet/)).toBeNull();
  });

  it('shows a late row by its mark and says "Late" to a screen reader', async () => {
    await show();
    const [line] = screen.getAllByText(/^Was due /);
    expect(line!.props.accessibilityLabel).toMatch(/^Late, was due /);
    expect(screen.queryByText(/^Late/)).toBeNull();
    expect(screen.getAllByRole('checkbox', { name: /Late, was due / }).length).toBeGreaterThan(0);
  });

  it('puts a refused tick back and reads the trip again', async () => {
    mockServer.mutation.mockReset().mockRejectedValue(new ConvexError('CHECKLIST_ITEM_NOT_YOURS'));
    await show();
    await fireEvent.press(briefing());
    await settle();
    expect(mockServer.query).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ tripId: 't1' }));
    expect(briefing().props.accessibilityState).toEqual({ checked: false });
  });

  it('is "Before you go" until the trip begins, and then "Checklist"', () => {
    expect(pageTitle(createI18n(languageFor('en')!), 'upcoming')).toBe('Before you go');
    expect(['ongoing', 'past'].map((phase) => pageTitle(createI18n(languageFor('en')!), phase as 'ongoing'))).toEqual(['Checklist', 'Checklist']);
  });

  it('says so when there is no list for this traveller, and offers no ticks once the trip is over', async () => {
    mockAnswer = trip((detail) => ({ ...detail, checklist: [] }));
    const none = await show();
    expect(screen.getByText('No checklist yet')).toBeOnTheScreen();
    await none.unmount();
    mockAnswer = trip((detail) => ({ ...ticked(detail, 'pack'), trip: { ...detail.trip, phase: 'past' } }));
    await show();
    // Said in words: the marks beside them are only seen.
    expect(screen.getByLabelText('Pack for cold evenings, Done')).toBeOnTheScreen();
    expect(screen.getByLabelText('Read the trip briefing, Not done, Your group, hotels and coaches.')).toBeOnTheScreen();
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(screen.queryByText(/Overdue|Due/)).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await show(<ChecklistScreen />, darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
  });
});

describe('the checklist on the trip page', () => {
  it('shows the next three things, ticks one there, and leads to the whole list', async () => {
    await show(<ChecklistSection detail={trip()} />);
    expect(screen.getByText('Passport for Mira')).toBeOnTheScreen();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    mockNet.offline = true;
    await fireEvent.press(briefing());
    await settle();
    expect(screen.getByText('7 of 13 ready')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'See all' }));
    expect(mockPush).toHaveBeenCalledWith({ params: { id: 't1' }, pathname: '/trip/[id]/checklist' });
  });

  it('draws nothing at all with no field, an empty list, or a trip that is over', async () => {
    for (const detail of [
      trip(({ checklist: _, ...rest }) => rest),
      trip((rest) => ({ ...rest, checklist: [] })),
      trip((rest) => ({ ...rest, trip: { ...rest.trip, phase: 'past' as const } })),
    ]) {
      const view = await renderWithTheme(<ChecklistSection detail={detail} />);
      expect(screen.queryByText(/Before you go|ready/)).toBeNull();
      await view.unmount();
    }
  });

  it('says that everything is ready once it is', async () => {
    await show(<ChecklistSection detail={trip((detail) => ({ ...detail, checklist: seedDetail('seed-ready-done', NOW)!.checklist }))} />);
    expect(screen.getByText(/^(\d+) of \1 ready$/)).toBeOnTheScreen();
  });
});

describe.each([360, 402])('the largest text on a phone %i wide', (width) => {
  const before = Dimensions.get('window');
  const size = (window: typeof before) => act(async () => Dimensions.set({ screen: window, window }));
  beforeEach(() => size({ ...before, fontScale: 3.1, width }));
  afterEach(() => size(before));

  type Node = ReturnType<typeof screen.getByText>;
  const row = (node: Node | null): Node => {
    const { minHeight } = StyleSheet.flatten(node!.props.style as never) as { minHeight?: number } ?? {};
    return minHeight === 64 ? node! : row(node!.parent);
  };

  it('gives the words the whole card, with the call button under them', async () => {
    await show(<ChecklistSection detail={trip()} />);
    const title = screen.getByText('Passport for Mira');
    expect(StyleSheet.flatten(row(title).props.style as never)).toMatchObject({ flexDirection: 'column' });
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('Call Rahul Mehta')).toBeGreaterThan(tree.indexOf('Late, was due Wed'));
  });

  it.each([
    ['the trip page', () => <ChecklistSection detail={mockAnswer!} />, 'Passport for Mira'],
    ['the checklist', () => <ChecklistScreen />, 'Travel insurance'],
  ])('stops every word growing where it would break, on %s', async (_name, element, sample) => {
    mockAnswer = trip((detail) => ({ ...detail, checklist: detail.checklist!.map((item) => ({ ...item, note: item.state === 'todo' ? 'Uncharacteristically comfortable' : null })) }));
    await show(element());
    const long = screen.getAllByText('Uncharacteristically comfortable');
    expect(long.length).toBeGreaterThan(1);
    for (const text of long) {
      const { fontSize } = StyleSheet.flatten(text.props.style as never) as { fontSize: number };
      // 20 letters, none of them narrower than .4 of the size on the whole: the word at its drawn size fits the card.
      expect(20 * 0.45 * fontSize * text.props.maxFontSizeMultiplier).toBeLessThanOrEqual(width - 72);
      expect(text.props.maxFontSizeMultiplier).toBeGreaterThan(1);
    }
    // A short one still grows all the way.
    expect(screen.getAllByText(sample)[0]!.props.maxFontSizeMultiplier).toBeGreaterThan(2.4);
  });
});

describe('reminders on this phone', () => {
  const remind = () => screen.getByRole('switch', { name: 'Remind me' });

  it('are asked for only when turned on, then planned, moved, and taken away', async () => {
    const first = await show();
    expect(mockPhone.request).not.toHaveBeenCalled();
    expect(heldAt()).toEqual([]);
    await fireEvent.press(remind());
    await settle();
    expect(mockPhone.request).toHaveBeenCalledTimes(1);
    expect(remind().props.accessibilityState).toEqual({ checked: true });
    expect(heldAt()).toEqual(['Dec 12 2026 09:00 Pack for cold evenings, Pack for Mira', 'Dec 21 2026 09:00 Check your airport reporting time']);
    await first.unmount();

    // Citius moves a date: known as soon as the app is open, on any screen.
    mockAnswer = trip((detail) => ({ ...detail, checklist: detail.checklist!.map((row) => (row.id === 'airport' ? { ...row, dueDate: '2026-12-20' } : row)) }));
    const second = await show(<></>);
    expect(heldAt()[1]).toBe('Dec 19 2026 09:00 Check your airport reporting time');
    await second.unmount();

    // Ticked here.
    const third = await show();
    await fireEvent.press(screen.getByRole('checkbox', { name: /Check your airport/ }));
    await settle();
    expect(heldAt()).toEqual(['Dec 12 2026 09:00 Pack for cold evenings, Pack for Mira']);
    await fireEvent.press(remind());
    await settle();
    expect(heldAt()).toEqual([]);
    await third.unmount();
  });

  it.each([
    ['the trip is over', async () => void (mockAnswer = trip((detail) => ({ ...detail, trip: { ...detail.trip, phase: 'past' } })))],
    [
      'the account goes from this phone',
      async () => {
        mockNet.signedIn = false;
        mockAnswer = undefined;
        await mockApp.live.wipe();
      },
    ],
  ])('go when %s', async (_name, change) => {
    const first = await show();
    await fireEvent.press(remind());
    await settle();
    expect(heldAt()).toHaveLength(2);
    await first.unmount();
    await change();
    await show(<></>);
    expect(heldAt()).toEqual([]);
    expect(mockApp.live.snapshot(remindersKey('t1'))?.value ?? null).toBeNull();
  });

  /** The phone at 9:00 the day before: the planned reminder has been shown and is still listed. */
  const arrive = async () => {
    const view = await show();
    await fireEvent.press(remind());
    await settle();
    await view.unmount();
    const [id, request] = [...mockPhone.held].find(([, { content }]) => content.body.includes('cold evenings'))!;
    mockPhone.held.delete(id);
    mockPhone.shown = [{ request }, { request: { content: { data: {} }, identifier: 'another' } }];
    jest.setSystemTime(new Date(2026, 11, 12, 9, 5));
  };
  const listed = () => mockPhone.shown.map(({ request }) => (request as { identifier: string }).identifier);
  const OURS = 'citius-checklist:t1:2026-12-13';

  it('already shown stay when the app is opened, and go once what they name is done', async () => {
    await arrive();
    await show();
    expect(listed()).toEqual([OURS, 'another']);
    await fireEvent.press(screen.getByRole('checkbox', { name: /Pack for cold/ }));
    await settle();
    expect(listed()).toEqual([OURS, 'another']);
    await fireEvent.press(screen.getByRole('checkbox', { name: /Pack for Mira/ }));
    await settle();
    expect(listed()).toEqual(['another']);
  });

  it('already shown go at sign-out, while the app is open', async () => {
    await arrive();
    const view = await show(<></>);
    expect(listed()).toEqual([OURS, 'another']);
    mockNet.signedIn = false;
    mockAnswer = undefined;
    await act(async () => void (await mockApp.live.wipe()));
    await view.rerender(themed(<App />));
    await settle();
    expect(listed()).toEqual(['another']);
    expect(heldAt()).toEqual([]);
  });

  it('keep a trip that cannot be read to themselves, and ask for it again later', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const opened: ((state: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (state: string) => void) => {
      opened.push(listener);
      return { remove: () => void opened.splice(opened.indexOf(listener), 1) };
    }) as never);
    await mockApp.live.set('trips:detail:t1', { savedAt: 1, shape: 1, value: trip() });
    await mockApp.live.set(remindersKey('t1'), true);
    mockNet.failing = true;
    await show(<Text>Journeys</Text>);
    expect(screen.getByText('Journeys')).toBeOnTheScreen();
    // The saved trip's reminders are still planned.
    expect(heldAt()).toHaveLength(2);
    const move = (dueDate: string) => (mockAnswer = trip((detail) => ({ ...detail, checklist: detail.checklist!.map((row) => (row.id === 'airport' ? { ...row, dueDate } : row)) })));
    mockNet.failing = false;
    move('2026-12-20');
    await act(async () => void (await jest.advanceTimersByTimeAsync(5 * 60_000)));
    expect(heldAt()[1]).toMatch(/^Dec 19/);
    // It fails again, and the app is opened again before the wait is over.
    await screen.unmount();
    mockNet.failing = true;
    await show(<Text>Journeys</Text>);
    mockNet.failing = false;
    move('2026-12-18');
    await act(async () => [...opened].forEach((listener) => listener('active')));
    await settle();
    expect(heldAt()[1]).toMatch(/^Dec 17/);
    jest.restoreAllMocks();
  });

  it('lead to Settings when the phone refuses them', async () => {
    const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined as never);
    mockPhone.request.mockImplementation(async () => (mockPhone.allowed = { canAskAgain: false, granted: false, status: 'denied' }));
    await show();
    await fireEvent.press(remind());
    await settle();
    expect(screen.getByText('Notifications are off')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Open your phone’s settings' }));
    expect(settings).toHaveBeenCalled();
  });

  const tap = (rows = ['me:briefing']) =>
    act(async () => mockPhone.opened?.({ notification: { request: { content: { data: { rows, tripId: 't1' } }, identifier: 'citius-checklist:t1:2026-12-13' } } }));
  const LIST = { params: { id: 't1' }, pathname: '/trip/[id]/checklist' };

  it('open their trip’s list when tapped, offline too', async () => {
    mockNet.offline = true;
    await show(<></>);
    await tap();
    expect(mockPush.mock.calls).toEqual([[LIST]]);
    expect(mockServer.query).not.toHaveBeenCalled();
  });

  /** A tap while signed out; then what happens to the phone, and somebody signs in. */
  const tapThenSignIn = async (meanwhile: () => Promise<void> | void = () => undefined) => {
    mockNet.signedIn = false;
    const view = await show(<></>);
    await tap();
    expect(mockPush).not.toHaveBeenCalled();
    await act(async () => meanwhile());
    mockNet.signedIn = true;
    await view.rerender(themed(<App />));
    await settle();
  };

  it('tapped while signed out, open once the same person has signed in again', async () => {
    await tapThenSignIn();
    expect(mockPush.mock.calls).toEqual([[LIST]]);
  });

  it('tapped while signed out, are forgotten when the phone is wiped', async () => {
    await tapThenSignIn(() => mockApp.live.wipe(['prefs:language']));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it.each([
    ['is not on the trip', () => null],
    ['has their own list on the same trip', () => ({ ...mockAnswer!, checklist: mockAnswer!.checklist!.map((row) => ({ ...row, travellerId: `other-${row.travellerId}` })) })],
    ['cannot be asked about', () => Promise.reject(new Error('down'))],
  ])('tapped while signed out, are forgotten when someone signs in who %s', async (_who, answer) => {
    await tapThenSignIn(() => void mockServer.query.mockImplementation(async () => answer()));
    expect(mockServer.query).toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    // And it does not come back; the next one, tapped by them, opens at once.
    mockServer.query.mockClear();
    await tap();
    expect(mockPush.mock.calls).toEqual([[LIST]]);
    expect(mockServer.query).not.toHaveBeenCalled();
  });
});

describe('the checklist after a large text size is put back', () => {
  const before = Dimensions.get('window');
  const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...before, fontScale }, window: { ...before, fontScale } }));
  afterEach(() => textSize(before.fontScale));
  const REST = { flex: undefined, flexBasis: undefined, flexGrow: 1, width: 0 };

  it('gives the words of every row, and of the reminder card, the width the rest leaves', async () => {
    await textSize(3.1);
    await show();
    await textSize(1);
    // Not `flex: 1`: the phone keeps that basis from the large text, as tall as the words were there.
    expect(shareOf(screen.getByText('Read the trip briefing'))).toEqual(REST);
    expect(shareOf(screen.getByText('Remind me'))).toEqual(REST);
    // What Citius says under one of its own rows, beside the call button.
    const call = screen.getByRole('button', { name: 'Call Rahul Mehta' });
    let row = call.parent!;
    while (StyleSheet.flatten(row.props.style)?.flexDirection !== 'row') row = row.parent!;
    expect(StyleSheet.flatten((row.children[0] as typeof row).props.style)).toMatchObject({ flexGrow: 1, width: 0 });
  });

  it('does so on the trip page, beside the call button of a row Citius is late with', async () => {
    await textSize(3.1);
    await show(<ChecklistSection detail={trip()} />);
    await textSize(1);
    expect(shareOf(screen.getByText('Passport for Mira'))).toEqual(REST);
  });
});
