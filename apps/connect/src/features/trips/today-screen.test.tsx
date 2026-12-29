import { posterPlanesReach, space, staffThemes } from '@citius/ui';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import Today from '@/app/(app)/index';
import type * as Headcount from '@/features/headcount/headcount';
import { REAL, setFakes } from '@/features/specimens/fakes';
import { batches, commandCenter, jobCard, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack } from '@/features/trip-pack/trip-pack';
import { TripHero } from '@/features/trips/today-hero';
import { layOut } from '@/test/lay-out';
import { normalPhone, pillBeside } from '@/test/title-pill';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme, withTheme } from '@/test/render';

const mockPack = buildTripPack({ batches, commandCenter, complete: true, savedAt: Date.now(), tourManagers, travellers });
const mockEmptyPack = buildTripPack({ batches, commandCenter, complete: true, savedAt: Date.now(), tourManagers, travellers: [] });
const otherTrip = { ...jobCard, clientName: 'Other Client', id: 'jc_other', jobCode: 'JC-TEST-002', status: 'Confirmed' };
const mockNavigate = jest.fn();
const mockPush = jest.fn();
const mockToast = jest.fn();
const mockRefreshPack = jest.fn(async () => undefined);
const mockRefreshTrips = jest.fn(async () => undefined);
const mockSelectTrip = jest.fn();
const mockSession = { gate: { kind: 'staff', offline: false }, online: true };
const mockSync: { items: unknown[] } = { items: [] };
const mockOutbox: { items: unknown[] } = { items: [] };
const mockHeadcount: { loaded: boolean; present: string[] } = { loaded: true, present: [] };
let mockInbox: { rows: unknown[]; state: { kind: string } } = { rows: [], state: { kind: 'live' } };
/** 6 Nov 2026, 06:00: day 2 of the fixtures' trip (5 to 10 Nov). */
const ON_TOUR = new Date(2026, 10, 6, 6, 0).getTime();
const at = (time: number) => jest.spyOn(Date, 'now').mockReturnValue(time);

function mockState(jobCardId: string): Headcount.HeadcountState {
  const state = jest.requireActual<typeof Headcount>('@/features/headcount/headcount').startHeadcount(jobCardId, Date.now());
  return { ...state, stops: state.stops.map((stop) => ({ ...stop, present: mockHeadcount.present })) };
}

type MockTrips = Record<string, unknown>;
const readyTrips = (): MockTrips => ({
  canRefresh: true,
  pack: mockPack,
  packLoading: false,
  packProblem: null,
  packStatus: { kind: 'ready', pack: mockPack },
  refreshing: false,
  refreshPack: mockRefreshPack,
  refreshTrips: mockRefreshTrips,
  selected: jobCard,
  selectTrip: mockSelectTrip,
  trips: [jobCard],
  tripsComplete: true,
  tripsProblem: null,
  tripsSavedAt: Date.now(),
  tripsStatus: { kind: 'ready' },
});
let mockTrips = readyTrips();

jest.mock('expo-router', () => ({
  usePathname: () => '/',
  router: { navigate: (...args: unknown[]) => mockNavigate(...args), push: (...args: unknown[]) => mockPush(...args) },
}));
jest.mock('@/features/trips/trips-context', () => ({ useTrips: () => mockTrips }));
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => mockSession }));
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => mockSync }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => mockOutbox }));
jest.mock('@/features/inbox/use-inbox', () => ({ useInbox: () => mockInbox }));
jest.mock('@/features/headcount/use-headcount', () => ({
  useHeadcount: (jobCardId: string | null) => ({
    loaded: mockHeadcount.loaded,
    state: jobCardId ? mockState(jobCardId) : null,
  }),
}));
jest.mock('@/lib/toast', () => ({ ...jest.requireActual('@/lib/toast'), useToast: () => mockToast }));
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));

type Node = { children?: readonly (Node | string)[]; props: Record<string, unknown> };
/** The scroll view's pull-to-refresh handler, as a pull would call it. */
function pullToRefresh() {
  const visit = (node: Node | string): (() => void) | null => {
    if (typeof node === 'string') return null;
    const control = node.props.refreshControl as { props: { onRefresh: () => void } } | undefined;
    if (control) return control.props.onRefresh;
    for (const child of node.children ?? []) {
      const found = visit(child);
      if (found) return found;
    }
    return null;
  };
  const onRefresh = visit(screen.root as unknown as Node);
  if (!onRefresh) throw new Error('no pull to refresh');
  onRefresh();
}

const expense = (jobCardId: string, status: string) => ({ jobCardId, status });

describe('today screen', () => {
  beforeEach(() => {
    mockTrips = readyTrips();
    mockSession.online = true;
    mockSync.items = [];
    mockOutbox.items = [];
    mockHeadcount.loaded = true;
    mockHeadcount.present = [];
    mockInbox = { rows: [], state: { kind: 'live' } };
    at(ON_TOUR);
    [mockNavigate, mockPush, mockToast, mockRefreshPack, mockRefreshTrips, mockSelectTrip].forEach((mock) => mock.mockClear());
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("counts only the selected trip's waiting work, and opens the screen where it is", async () => {
    mockOutbox.items = [expense('jc_other', 'needsAttention'), expense(jobCard.id, 'needsAttention')];
    mockSync.items = [{ args: { jobCardId: 'jc_other' }, kind: 'headcountStop', status: 'needsAttention' }];
    await renderWithTheme(<Today />);
    const pill = screen.getByRole('button', { name: '1 expense needs a look' });
    await fireEvent.press(pill);
    expect(mockNavigate).toHaveBeenCalledWith('/expenses');
  });

  it('opens Headcount for a refused count', async () => {
    mockSync.items = [{ args: { jobCardId: jobCard.id }, kind: 'headcountStop', status: 'needsAttention' }];
    await renderWithTheme(<Today />);
    await fireEvent.press(screen.getByRole('button', { name: '1 headcount needs a look' }));
    expect(mockNavigate).toHaveBeenCalledWith('/headcount');
  });

  it('does not say everyone is marked when nobody is on the roster', async () => {
    mockTrips = { ...readyTrips(), pack: mockEmptyPack, packStatus: { kind: 'ready', pack: mockEmptyPack } };
    await renderWithTheme(<Today />);
    expect(screen.queryByText(/^All \d/)).toBeNull();
    expect(screen.getByText(/^Nobody on this trip is travelling, so there is no one to count\./)).toBeOnTheScreen();
  });

  it("holds the count's place until today's headcount is read, instead of a false 0", async () => {
    mockHeadcount.loaded = false;
    await renderWithTheme(<Today />);
    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
    expect(screen.queryByText(/here$/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Take headcount' })).toBeNull();
  });

  it('offers to save a missing pack, like the Trip tab does', async () => {
    mockTrips = { ...readyTrips(), pack: null, packStatus: { kind: 'none' } };
    await renderWithTheme(<Today />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save trip pack' }));
    expect(mockRefreshPack).toHaveBeenCalled();
  });

  it("does not show another trip's pack error, and a stopped trip says so in its own words", async () => {
    mockTrips = { ...readyTrips(), pack: null, packStatus: { kind: 'off' } };
    await renderWithTheme(<Today />);
    expect(screen.getByText('This trip is not live in the app any more')).toBeOnTheScreen();
    expect(screen.queryByText('No trip pack on this phone yet')).toBeNull();
    expect(screen.queryByText(/Showing the saved copy/)).toBeNull();
  });

  it('holds the trip card, next time and headcount places while the first trip list loads, instead of saying there are no trips', async () => {
    mockTrips = { ...readyTrips(), pack: null, packStatus: { kind: 'loading' }, selected: null, trips: [], tripsStatus: { kind: 'loading' } };
    await renderWithTheme(<Today />);
    expect(screen.queryByText(/^No trips yet/)).toBeNull();
    expect(screen.getAllByLabelText('Loading')).toHaveLength(3);
    // The screen's title holds its place, and the band is the real card's least height (F6).
    expect(screen.getByRole('header', { name: 'Today' })).toBeOnTheScreen();
    expect(StyleSheet.flatten(screen.getByTestId('hero-skeleton-band').props.style)).toMatchObject({ minHeight: 167 });
  });

  it('says when the first trip list could not be loaded', async () => {
    mockTrips = { ...readyTrips(), pack: null, selected: null, trips: [], tripsStatus: { kind: 'failed' } };
    await renderWithTheme(<Today />);
    expect(screen.getByText('Could not load your trips. Pull down to try again.')).toBeOnTheScreen();
    expect(screen.queryByText(/^No trips yet/)).toBeNull();
  });

  it('says it is offline when a pull to refresh cannot fetch anything', async () => {
    mockTrips = { ...readyTrips(), canRefresh: false };
    await renderWithTheme(<Today />);
    await act(async () => pullToRefresh());
    expect(mockToast).toHaveBeenCalledWith('Offline. Showing what is saved on this phone.', 'saved', expect.objectContaining({ graphic: expect.objectContaining({ stalled: true }) }));
    expect(mockRefreshTrips).not.toHaveBeenCalled();
  });

  it('keeps the "Synced" pill\'s place while the office is not reached yet, so the title does not jump when it is', async () => {
    // A connection, but the office has not answered yet.
    const fresh = () => StyleSheet.flatten(screen.getByTestId('hero-fresh', { includeHiddenElements: true }).props.style);
    mockSession.gate.offline = true;
    try {
      const view = await renderWithTheme(<Today />);
      // Laid out from the first frame, unseen and unread.
      expect(fresh()).toMatchObject({ opacity: 0 });
      expect(screen.queryByText(/^Synced /)).not.toBeOnTheScreen();
      mockSession.gate.offline = false;
      await view.rerender(withTheme(<Today />));
      // It only fades in.
      expect(fresh()).toMatchObject({ opacity: 1, transitionProperty: 'opacity' });
      expect(screen.getByText(/^Synced /)).toBeOnTheScreen();
    } finally {
      mockSession.gate.offline = false;
    }
  });

  it('keeps room past its last block for the orb pill while it floats offline, where no accessory shows the connection', async () => {
    const room = () => StyleSheet.flatten(screen.getByTestId('bottom-room', { includeHiddenElements: true }).props.style).height;
    // Nobody on the roster: no count, so no tab accessory to carry the connection.
    mockTrips = { ...readyTrips(), pack: mockEmptyPack, packStatus: { kind: 'ready', pack: mockEmptyPack } };
    mockSession.online = false;
    try {
      await renderWithTheme(<Today />);
      expect(screen.getByLabelText('Offline')).toBeOnTheScreen();
      // The pill sits 8 pt over the tab bar and is 44 pt tall; past it, the screen's usual gap.
      expect(room()).toBe(8 + 44 + space.lg);
    } finally {
      mockSession.online = true;
    }
    await renderWithTheme(<Today />);
    expect(screen.queryByLabelText('Offline')).toBeNull();
    expect(room()).toBe(space.lg);
  });

  it('marks the trip on show with a check, gives every status as text, and confirms a switch', async () => {
    mockTrips = { ...readyTrips(), trips: [jobCard, otherTrip] };
    await renderWithTheme(<Today />);
    expect(screen.queryByText('Selected')).toBeNull();
    expect(screen.getByRole('button', { name: /^Example Cement Dealers, .*, showing now$/ })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /^Other Client, .*Confirmed$/ }));
    expect(mockSelectTrip).toHaveBeenCalledWith('jc_other');
    expect(mockToast).toHaveBeenCalledWith('Showing Other Client');
  });
  it('shows who is still to mark, coach by coach, and the count docked over the tab bar, one tap from Headcount', async () => {
    await renderWithTheme(<Today />);
    expect(screen.getByRole('header', { name: '3 still to mark, 0 of 3 here' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /^[^.]+\. 0\/3 here/ }));
    expect(mockPush).toHaveBeenCalledWith('/headcount');
  });

  it('opens headcount on the coach that was tapped, and on nobody\'s coach for No bus', async () => {
    const loose = { ...travellers[0]!, fullName: 'Lone Example', id: 't_9', travelBatchCode: '', travelBatchId: '' };
    const pack = buildTripPack({ batches, commandCenter, complete: true, savedAt: ON_TOUR, tourManagers, travellers: [...travellers, loose] });
    mockTrips = { ...readyTrips(), pack, packStatus: { kind: 'ready', pack } };
    await renderWithTheme(<Today />);
    await fireEvent.press(screen.getByRole('button', { name: 'Bus 2, 0 of 1 here' }));
    expect(mockPush).toHaveBeenLastCalledWith({ params: { batch: 'tb_2' }, pathname: '/headcount' });
    await fireEvent.press(screen.getByRole('button', { name: 'No bus, 0 of 1 here' }));
    expect(mockPush).toHaveBeenLastCalledWith({ params: { batch: 'none' }, pathname: '/headcount' });
  });

  it('never says all here over a list that came down only in part', async () => {
    const pack = { ...mockPack, complete: false };
    mockHeadcount.present = mockPack.roster.map((entry) => entry.id);
    mockTrips = { ...readyTrips(), pack, packStatus: { kind: 'ready', pack } };
    await renderWithTheme(<Today />);
    expect(screen.getByRole('header', { name: '3 of 3 here, Start of day' })).toBeOnTheScreen();
    expect(screen.queryByText(/\ball\b/i)).toBeNull();
    expect(screen.getByText(/^Not every traveller could be loaded/)).toBeOnTheScreen();
  });

  describe('before and after the trip', () => {
    it('counts the days to go, says who travels, and keeps both buttons, with no bar and nobody to mark', async () => {
      at(new Date(2026, 9, 24, 9, 0).getTime());
      await renderWithTheme(<Today />);
      expect(screen.getByRole('header', { name: '12 days to go. Starts Thu 5 Nov in Bali' })).toBeOnTheScreen();
      expect(screen.getByRole('header', { name: '3 travelling, 2 coaches' })).toBeOnTheScreen();
      expect(screen.queryByText(/to mark|0\/3/)).toBeNull();
      expect(screen.queryByTestId('bar-content')).toBeNull();
      expect(screen.getByRole('button', { name: 'Take headcount' })).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Announce' })).toBeOnTheScreen();
    });

    it('says when it ended, and takes Take headcount away but not Announce', async () => {
      at(new Date(2026, 10, 11, 9, 0).getTime());
      const view = await renderWithTheme(<Today />);
      expect(screen.getByRole('header', { name: 'Finished. Ended yesterday, Tue 10 Nov' })).toBeOnTheScreen();
      expect(screen.getByRole('header', { name: '3 travelled, 2 coaches' })).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Take headcount' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Announce' })).toBeOnTheScreen();
      expect(screen.queryByTestId('bar-content')).toBeNull();
      await view.unmount();
      at(new Date(2026, 10, 14, 9, 0).getTime());
      await renderWithTheme(<Today />);
      expect(screen.getByRole('header', { name: 'Finished. Ended Tue 10 Nov' })).toBeOnTheScreen();
    });
  });

  it('says there are no trips on the navy card, once, and that a known empty inbox is empty', async () => {
    mockTrips = { ...readyTrips(), pack: null, packStatus: { kind: 'none' }, selected: null, trips: [], tripsStatus: { kind: 'empty' } };
    const view = await renderWithTheme(<Today />);
    expect(within(screen.getByTestId('trip-card')).getByText('No trips yet')).toBeOnTheScreen();
    expect(screen.getAllByText(/^(No trips yet|A trip shows here once Operations)/)).toHaveLength(2);
    expect(screen.getByText('You’re all caught up.')).toBeOnTheScreen();
    await view.unmount();
    mockInbox = { rows: [], state: { kind: 'unreachable' } };
    await renderWithTheme(<Today />);
    expect(screen.queryByText('You’re all caught up.')).toBeNull();
  });

  it('says it is offline beside the title, how much waits, and that this is a saved copy', async () => {
    mockSync.items = [{ args: { jobCardId: jobCard.id }, kind: 'headcountStop', status: 'pending' }];
    mockSession.online = false;
    try {
      await renderWithTheme(<Today />);
      expect(within(screen.getByTestId('hero-fresh')).getByText('Offline · 1 waiting')).toBeOnTheScreen();
      // The fixtures' pack was saved on another day, so the line says which.
      expect(screen.getByText(/^Showing what is saved on this phone, updated \d/)).toBeOnTheScreen();
      expect(screen.queryByText(/^Synced /)).toBeNull();
    } finally {
      mockSession.online = true;
    }
  });

  describe("today's programme", () => {
    // 7 Dec 2026, 06:00: Day 2 of a trip from 6 to 10 Dec.
    const onTour = (itineraryText: string, note?: string) => {
      const pack = {
        ...mockPack,
        contacts: note ? [{ name: 'TM', note, role: 'Tour manager' }] : [],
        reportingNotes: note ? [{ batchId: null, text: note }] : [],
        schedule: { itineraryText, proposalCode: 'P' },
        travelEndDate: '2026-12-10',
        travelStartDate: '2026-12-06',
        // The coaches travel the whole of this trip, not the fixtures' November.
        batches: mockPack.batches.map(({ id, label }) => ({ id, label })),
      };
      mockTrips = { ...readyTrips(), pack, packStatus: { kind: 'ready', pack }, selected: { ...jobCard, travelEndDate: '2026-12-10', travelStartDate: '2026-12-06' } };
    };
    beforeEach(() => {
      jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 7, 6, 0).getTime());
    });
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('counts down to the next time in a dated line', async () => {
      onTour('Day 1 (2026-12-06): Arrive.\nDay 2 (2026-12-07): 07:30 coaches leave for Amber Fort … 16:00 bazaar walk.');
      await renderWithTheme(<Today />);
      const card = within(screen.getByTestId('today-next'));
      expect(card.getByText('07:30')).toBeOnTheScreen();
      expect(card.getByText('in 1 h 30')).toBeOnTheScreen();
      // Under the time, what happens then; the list holds the rest of the day.
      expect(card.getByText('Coaches leave for Amber Fort')).toBeOnTheScreen();
      expect(screen.getByRole('header', { name: 'Next: 07:30, in 1 hour 30 minutes. Coaches leave for Amber Fort' })).toBeOnTheScreen();
      expect(screen.queryByLabelText(/^07:30 .*(next|later|done)$/)).toBeNull();
      expect(screen.getByLabelText('16:00 Bazaar walk, later')).toBeOnTheScreen();
    });

    it('does not repeat the hero time in the words under it', async () => {
      onTour('Day 2 (2026-12-07): 09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night.');
      await renderWithTheme(<Today />);
      within(screen.getByTestId('today-next')).getByText('Team-building at the resort');
      expect(screen.queryByText(/^09:00 team-building/)).toBeNull();
    });

    it('shows the whole line at every text size (AX5: "Report at the hub…")', async () => {
      const window = Dimensions.get('window');
      onTour('Day 2 (2026-12-07): 09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night.');
      try {
        await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
        await renderWithTheme(<Today />);
        const line = () => within(screen.getByTestId('today-next')).getByText('Team-building at the resort');
        expect(line().props.numberOfLines).toBeUndefined();
        await act(async () => Dimensions.set({ screen: { ...window, fontScale: 3.571 }, window: { ...window, fontScale: 3.571 } }));
        expect(line().props.numberOfLines).toBeUndefined();
      } finally {
        await act(async () => Dimensions.set({ screen: window, window }));
      }
    });

    it('leads with the reporting note when today has no programme line', async () => {
      onTour('Arrive and rest.', 'Lobby at 09:15 daily');
      await renderWithTheme(<Today />);
      expect(screen.getByText('Lobby at 09:15 daily')).toBeOnTheScreen();
      expect(screen.queryByText(/No programme line/)).toBeNull();
    });

    it('shows who is still to mark only while the trip is under way, never "300 to mark" on a finished trip (F3)', async () => {
      onTour('Day 2 (2026-12-07): 07:30 coaches leave … 16:00 bazaar walk.');
      const view = await renderWithTheme(<Today />);
      expect(screen.getByRole('header', { name: /^3 still to mark/ })).toBeOnTheScreen();
      await view.unmount();
      // The trip ended on 10 Dec.
      at(new Date(2026, 11, 12, 9, 0).getTime());
      await renderWithTheme(<Today />);
      expect(screen.queryByRole('header', { name: /to mark/ })).toBeNull();
      expect(screen.queryByText(/to mark$/)).toBeNull();
    });

    it("judges each stop by its own time, so a line out of order never marks a later stop done (F11)", async () => {
      // 06:00: 15:30 is listed first but both are still to come.
      onTour('Day 2 (2026-12-07): 15:30 Hawa Mahal visit, 07:30 breakfast at the hotel.');
      await renderWithTheme(<Today />);
      expect(screen.getByRole('header', { name: /^Next: 15:30,.* Hawa Mahal visit$/ })).toBeOnTheScreen();
      expect(screen.getByLabelText('07:30 Breakfast at the hotel, later')).toBeOnTheScreen();
    });

    it('keeps the day\'s stops, quiet and under their own words, once the day has run (F10)', async () => {
      onTour('Day 2 (2026-12-07): 07:30 coaches leave for Amber Fort … 16:00 bazaar walk.');
      at(new Date(2026, 11, 7, 21, 0).getTime());
      await renderWithTheme(<Today />);
      expect(screen.getByRole('header', { name: 'Day 2 of 5. See Schedule for today' })).toBeOnTheScreen();
      expect(screen.queryByText(/no times left/i)).toBeNull();
      for (const [label, words] of [
        ['07:30 Coaches leave for Amber Fort, done', 'Coaches leave for Amber Fort'],
        ['16:00 Bazaar walk, done', 'Bazaar walk'],
      ] as const) {
        const what = within(screen.getByLabelText(label)).getByText(words);
        expect(StyleSheet.flatten(what.props.style)).toMatchObject({ color: staffThemes.light.color.quiet });
      }
    });

    it('sets each time over its line at large text, so the words never break mid-word (AX5 round 1)', async () => {
      const window = Dimensions.get('window');
      onTour('Day 2 (2026-12-07): 07:30 coaches leave for Amber Fort … 16:00 bazaar walk.');
      try {
        await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
        await renderWithTheme(<Today />);
        expect(screen.queryAllByTestId('today-row-stacked')).toHaveLength(0);
        await act(async () => Dimensions.set({ screen: { ...window, fontScale: 3.571 }, window: { ...window, fontScale: 3.571 } }));
        const stacks = screen.getAllByTestId('today-row-stacked');
        expect(stacks).toHaveLength(1);
        // The time and its words in one column, the words full width under the time.
        expect(within(stacks[0]!).getByText('16:00')).toBeOnTheScreen();
        expect(within(stacks[0]!).getByText('Bazaar walk')).toBeOnTheScreen();
        expect(StyleSheet.flatten(stacks[0]!.props.style)).not.toMatchObject({ flexDirection: 'row' });
      } finally {
        await act(async () => Dimensions.set({ screen: window, window }));
      }
    });

    it('says calmly where to look when there is no line and no note, and that nothing is timed only without a text', async () => {
      onTour('Arrive and rest.');
      const view = await renderWithTheme(<Today />);
      expect(screen.getByText('See Schedule for today')).toBeOnTheScreen();
      await view.unmount();
      onTour('');
      await renderWithTheme(<Today />);
      expect(screen.getByText('No timed stops today')).toBeOnTheScreen();
    });
  });

  it('shows the all-clear state when everyone is marked', async () => {
    setFakes((previous) => ({ ...previous, headcount: 'allClear' }));
    try {
      await renderWithTheme(<Today />);
      expect(screen.getByRole('header', { name: 'All 3 here, Start of day' })).toBeOnTheScreen();
      expect(screen.getAllByText(/all here/)).toHaveLength(2);
    } finally {
      setFakes(() => REAL);
    }
  });

  it("cuts neither the trip's name nor its place at large text, where the hero card grows instead", async () => {
    const window = Dimensions.get('window');
    const textSize = async (fontScale: number) => {
      await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    };
    try {
      await textSize(1);
      await renderWithTheme(<Today />);
      const title = () => screen.getByText(jobCard.clientName);
      const place = (words: string) => screen.getByText(words);
      // The name is never cut at any size (round 2); the place keeps to a line until large text.
      expect(title().props.numberOfLines).toBeUndefined();
      expect(place(`${jobCard.destination} · ${jobCard.jobCode}`).props.numberOfLines).toBe(1);
      await textSize(2.35);
      expect(title().props.numberOfLines).toBeUndefined();
      // The place wraps too, and the job code beside or under it is a piece of its own.
      expect(place(`${jobCard.destination} ·`).props.numberOfLines).toBeUndefined();
      expect(place(jobCard.jobCode)).toBeOnTheScreen();
    } finally {
      await textSize(window.fontScale);
    }
  });

  describe('the count as the text grows (#96 review)', () => {
    const window = Dimensions.get('window');
    const textSize = async (fontScale: number) => {
      await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    };
    afterEach(async () => {
      jest.restoreAllMocks();
      await textSize(window.fontScale);
    });

    it('keeps the docked count on one line in its bar, capped like the tab labels', async () => {
      await textSize(1.2);
      await renderWithTheme(<Today />);
      const glyph = screen.getAllByText('/', { includeHiddenElements: true }).at(-1)!;
      // glyph → rolling view → place → word → the ticker's own line.
      const line = glyph.parent!.parent!.parent!.parent!;
      expect(glyph.props.maxFontSizeMultiplier).toBe(1.4);
      expect(StyleSheet.flatten(line.props.style)).toMatchObject({ flexShrink: 0, flexWrap: 'nowrap' });
      await textSize(2);
      // The bar grows with its two lines, no further than the cap; the count is still rolling.
      const end = screen.getAllByText('/', { includeHiddenElements: true }).at(-1)!;
      expect(end.props.maxFontSizeMultiplier).toBe(1.4);
      expect(StyleSheet.flatten(end.parent!.parent!.parent!.parent!.props.style)).toMatchObject({ flexWrap: 'nowrap' });
    });
  });

  describe('the cover (#100 review)', () => {
    const window = Dimensions.get('window');
    afterEach(async () => {
      await act(async () => Dimensions.set({ screen: window, window }));
    });

    it("sets the trip's name in the title serif, in full, clear of the planes, whether or not there is a photo", async () => {
      await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
      const long = 'Synthetic Pharma Incentive Programme, Kerala Leadership Retreat';
      const pack = { ...mockPack, cover: { path: '/images/bali.jpg', placeholder: 'L00000fQfQfQfQfQfQfQfQfQfQfQ' } };
      for (const trips of [readyTrips(), { ...readyTrips(), pack, packStatus: { kind: 'ready', pack }, selected: { ...jobCard, clientName: long } }]) {
        mockTrips = trips;
        const view = await renderWithTheme(<Today />);
        const title = screen.getByTestId('hero-title');
        const style = StyleSheet.flatten(title.props.style);
        expect(style).toMatchObject({ fontFamily: staffThemes.light.font.display.postScriptName, fontSize: staffThemes.light.type.title.fontSize });
        expect(title.props.numberOfLines).toBeUndefined();
        // Where the words stop: the title's box also reaches past its line, and back by as much (`displayRoom`).
        expect(Number(style.paddingRight) + Number(style.marginRight)).toBe(posterPlanesReach(0.5) - (space.lg + 2));
        // The night card itself: no photo is ever asked for.
        const sources: unknown[] = [];
        const visit = (node: Node | string) => {
          if (typeof node === 'string') return;
          if (node.props.source) sources.push(node.props.source);
          node.children?.forEach(visit);
        };
        visit(screen.getByTestId('trip-card') as unknown as Node);
        expect(sources.filter((source) => JSON.stringify(source).includes('bali'))).toEqual([]);
        // Its two planes are drawn, and nothing else.
        expect(sources).toHaveLength(2);
        await view.unmount();
      }
    });

    it('keeps every chip inside the card at the largest text, wrapping its words', async () => {
      await act(async () => Dimensions.set({ screen: { ...window, fontScale: 3.1, width: 360 }, window: { ...window, fontScale: 3.1, width: 360 } }));
      mockOutbox.items = [expense(jobCard.id, 'needsAttention')];
      await renderWithTheme(<Today />);
      const chips = screen.getAllByTestId('hero-tag');
      expect(chips).toHaveLength(3);
      for (const chip of chips) expect(StyleSheet.flatten(chip.props.style)).toMatchObject({ flexShrink: 1, maxWidth: '100%' });
      for (const words of ['5 Nov – 10 Nov', 'Bus 1 · Bus 2', '1 expense needs a look']) {
        const text = within(screen.getByTestId('trip-card')).getByText(words);
        expect(text.props.numberOfLines).toBeUndefined();
        expect(StyleSheet.flatten(text.props.style)).toMatchObject({ flexShrink: 1 });
      }
    });

    it.each([360, 402])('stands the sync pill just above the title’s baseline, as approved, %d wide', async (width) => {
      const reset = await normalPhone(width);
      try {
        for (const [online, says] of [[true, /^Synced /], [false, 'Offline · 1 waiting']] as const) {
          mockSession.online = online;
          mockSync.items = online ? [] : [{ args: { jobCardId: jobCard.id }, kind: 'headcountStop', status: 'pending' }];
          mockTrips = { ...readyTrips(), pack: { ...mockPack, savedAt: ON_TOUR } };
          const view = await renderWithTheme(<TripHero />);
          const { beside, foot, words } = await pillBeside('Today', screen.getByText(says).props.children as string, width);
          // As approved: beside the title, its foot 2 above the title's baseline and its words 12.3.
          expect(beside).toBe(true);
          expect(foot).toBeCloseTo(2, 0);
          expect(words).toBeCloseTo(12.3, 0);
          await view.unmount();
        }
      } finally {
        mockSession.online = true;
        await reset();
      }
    });

    it.each([1, 1.5, 3.571])('keeps the sync pill inside the page at every width, under the title when there is no room beside it, at text size %d', async (fontScale) => {
      const waiting = Array.from({ length: 12 }, () => ({ args: { jobCardId: jobCard.id }, kind: 'headcountStop', status: 'pending' }));
      const states = [
        { items: [], online: true, says: /^Synced / },
        { items: waiting.slice(0, 1), online: false, says: 'Offline · 1 waiting' },
        { items: waiting, online: false, says: 'Offline · 12 waiting' },
      ];
      try {
        for (const { items, online, says } of states) {
          mockSession.online = online;
          mockSync.items = items;
          for (const width of [320, 402]) {
            await act(async () => Dimensions.set({ screen: { ...window, fontScale, width }, window: { ...window, fontScale, width } }));
            const view = await renderWithTheme(<TripHero />);
            const page = width - 40;
            const title = () => screen.getByRole('header', { name: /^Today, / });
            const placed = await layOut(() => title().parent!, { fontScale, width: page });
            const boxOf = (element: unknown) => placed.find((view) => view.element === element)!.box;
            const pill = screen.getByTestId('hero-fresh');
            const at = { fontScale, says, width };
            const [x, y, wide, tall] = boxOf(pill);
            const words = boxOf(within(pill).getByText(says));
            // The words clear the pill's end, give or take the point a phone rounds to.
            expect({ ...at, inside: x >= 0 && x + wide <= page + 0.01 && words[0] + words[2] <= x + wide - 12 + 1 }).toEqual({ ...at, inside: true });
            const [, top, titleWide, titleTall] = boxOf(title());
            const beside = x >= titleWide;
            expect({ ...at, clear: beside ? y + tall > top : y >= top + titleTall }).toEqual({ ...at, clear: true });
            // As approved: at normal text it stands beside the title.
            if (fontScale === 1 && width === 402) expect({ ...at, beside }).toEqual({ ...at, beside: true });
            await view.unmount();
          }
        }
      } finally {
        mockSession.online = true;
      }
    });

    it('says how many coaches in words the tour manager uses, never batches', async () => {
      const many = Array.from({ length: 4 }, (_, i) => ({ ...batches[0]!, batchCode: `K0${i + 1}`, batchReference: `K0${i + 1}`, id: `tb_${i + 1}` }));
      const people = many.map((batch, i) => ({ ...travellers[0]!, id: `t_${i}`, travelBatchCode: batch.batchCode, travelBatchId: batch.id }));
      const pack = buildTripPack({ batches: many, commandCenter, complete: true, savedAt: ON_TOUR, tourManagers, travellers: people });
      mockTrips = { ...readyTrips(), pack, packStatus: { kind: 'ready', pack } };
      await renderWithTheme(<Today />);
      expect(within(screen.getByTestId('trip-card')).getByText('4 coaches')).toBeOnTheScreen();
      expect(screen.queryByText(/batch/i)).toBeNull();
    });

    it('keeps the sync pill and live dots round at large text (F8)', async () => {
      await act(async () => Dimensions.set({ screen: { ...window, fontScale: 2 }, window: { ...window, fontScale: 2 } }));
      await renderWithTheme(<Today />);
      const pill = screen.getByTestId('hero-fresh');
      const dot = (pill.children as unknown as { props: { style: unknown } }[])[0]!;
      expect(StyleSheet.flatten(dot.props.style as never)).toMatchObject({ flexShrink: 0, height: 7, width: 7 });
    });

    it('draws no sync pill before anything is saved (F10)', async () => {
      mockTrips = { ...readyTrips(), pack: { ...mockPack, savedAt: undefined }, tripsSavedAt: null };
      await renderWithTheme(<Today />);
      expect(screen.queryByTestId('hero-fresh')).toBeNull();
    });
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await renderWithTheme(<Today />, darkTheme);
    expect(screen.getByTestId('today-panel')).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });
});
