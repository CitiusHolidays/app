import { posterPlanesReach, space, typeSteps } from '@citius/ui';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import Today from '@/app/(app)/index';
import { REAL, setFakes } from '@/features/specimens/fakes';
import { batches, commandCenter, jobCard, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack } from '@/features/trip-pack/trip-pack';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme, withTheme } from '@/test/render';
import { contrast, hex, laidOver } from '@/test/contrast';
import { connectThemes } from '@/lib/theme';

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
const mockHeadcount = { loaded: true };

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
  router: { navigate: (...args: unknown[]) => mockNavigate(...args), push: (...args: unknown[]) => mockPush(...args) },
}));
jest.mock('@/features/trips/trips-context', () => ({ useTrips: () => mockTrips }));
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => mockSession }));
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => mockSync }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => mockOutbox }));
jest.mock('@/features/inbox/use-inbox', () => ({ useInbox: () => ({ rows: [] }) }));
jest.mock('@/features/headcount/use-headcount', () => ({
  useHeadcount: (jobCardId: string | null) => ({
    loaded: mockHeadcount.loaded,
    state: jobCardId ? jest.requireActual('@/features/headcount/headcount').startHeadcount(jobCardId, Date.now()) : null,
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
    [mockNavigate, mockPush, mockToast, mockRefreshPack, mockRefreshTrips, mockSelectTrip].forEach((mock) => mock.mockClear());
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
    expect(screen.queryByText(/Everyone is marked/)).toBeNull();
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

  it('holds the trip card and headcount places while the first trip list loads, instead of saying there are no trips', async () => {
    mockTrips = { ...readyTrips(), pack: null, packStatus: { kind: 'loading' }, selected: null, trips: [], tripsStatus: { kind: 'loading' } };
    await renderWithTheme(<Today />);
    expect(screen.queryByText(/^No trips yet/)).toBeNull();
    expect(screen.getAllByLabelText('Loading')).toHaveLength(2);
    // The screen's title holds its place, and the band is the real card's least height (F6).
    expect(screen.getByRole('header', { name: 'Today' })).toBeOnTheScreen();
    expect(StyleSheet.flatten(screen.getByTestId('hero-skeleton-band').props.style)).toMatchObject({ minHeight: 150 });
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
    const fresh = () => StyleSheet.flatten(screen.getByTestId('hero-fresh', { includeHiddenElements: true }).props.style);
    mockSession.online = false;
    try {
      const view = await renderWithTheme(<Today />);
      // Laid out from the first frame, unseen and unread.
      expect(fresh()).toMatchObject({ opacity: 0 });
      expect(screen.queryByText(/^Synced /)).not.toBeOnTheScreen();
      mockSession.online = true;
      await view.rerender(withTheme(<Today />));
      // It only fades in.
      expect(fresh()).toMatchObject({ opacity: 1, transitionProperty: 'opacity' });
      expect(screen.getByText(/^Synced /)).toBeOnTheScreen();
    } finally {
      mockSession.online = true;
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
  it('shows what is next today and the count docked over the tab bar, one tap from Headcount', async () => {
    await renderWithTheme(<Today />);
    expect(screen.getByText('Up next')).toBeOnTheScreen();
    expect(screen.getByLabelText('0 of 3 here')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /^Start of day\. 0\/3 here/ }));
    expect(mockPush).toHaveBeenCalledWith('/headcount');
  });

  describe("today's programme", () => {
    // 7 Dec 2026, 06:00: Day 2 of a trip from 6 to 10 Dec.
    const onTour = (itineraryText: string, note?: string) => {
      const pack = {
        ...mockPack,
        contacts: note ? [{ name: 'TM', note, role: 'Tour manager · Bus 1' }] : [],
        schedule: { itineraryText, proposalCode: 'P' },
        travelEndDate: '2026-12-10',
        travelStartDate: '2026-12-06',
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
      const card = within(screen.getByTestId('up-next'));
      expect(card.getByText('07:30')).toBeOnTheScreen();
      expect(card.getByText('in 1 h 30')).toBeOnTheScreen();
      // Under the time, what happens then; the day's run lists every stop with where it stands.
      expect(card.getByText('Coaches leave for Amber Fort')).toBeOnTheScreen();
      expect(screen.getByLabelText('07:30 Coaches leave for Amber Fort, next')).toBeOnTheScreen();
      expect(screen.getByLabelText('16:00 Bazaar walk, later')).toBeOnTheScreen();
    });

    it('does not repeat the hero time in the up-next card', async () => {
      onTour('Day 2 (2026-12-07): 09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night.');
      await renderWithTheme(<Today />);
      within(screen.getByTestId('up-next')).getByText('Team-building at the resort');
      expect(screen.queryByText(/^09:00 team-building/)).toBeNull();
    });

    it('shows the whole line at large text, where the card grows (AX5: "Report at the hub…")', async () => {
      const window = Dimensions.get('window');
      onTour('Day 2 (2026-12-07): 09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night.');
      try {
        await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
        await renderWithTheme(<Today />);
        const line = () => within(screen.getByTestId('up-next')).getByText('Team-building at the resort');
        expect(line().props.numberOfLines).toBe(2);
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
      expect(within(screen.getByTestId('up-next')).getByLabelText('3 still to mark')).toBeOnTheScreen();
      await view.unmount();
      // The trip ended on 10 Dec.
      jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 12, 9, 0).getTime());
      await renderWithTheme(<Today />);
      expect(within(screen.getByTestId('up-next')).queryByLabelText(/still to mark/)).toBeNull();
      expect(screen.queryByText(/to mark$/)).toBeNull();
    });

    it("judges each stop by its own time, so a line out of order never marks a later stop done (F11)", async () => {
      // 06:00: 15:30 is listed first but both are still to come.
      onTour('Day 2 (2026-12-07): 15:30 Hawa Mahal visit, 07:30 breakfast at the hotel.');
      await renderWithTheme(<Today />);
      expect(screen.getByLabelText('15:30 Hawa Mahal visit, next')).toBeOnTheScreen();
      expect(screen.getByLabelText('07:30 Breakfast at the hotel, later')).toBeOnTheScreen();
    });

    it('strikes every stop through once the day has run (F10)', async () => {
      onTour('Day 2 (2026-12-07): 07:30 coaches leave for Amber Fort … 16:00 bazaar walk.');
      jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 7, 21, 0).getTime());
      await renderWithTheme(<Today />);
      for (const [label, words] of [
        ['07:30 Coaches leave for Amber Fort, done', 'Coaches leave for Amber Fort'],
        ['16:00 Bazaar walk, done', 'Bazaar walk'],
      ] as const) {
        const what = within(screen.getByLabelText(label)).getByText(words);
        expect(StyleSheet.flatten(what.props.style)).toMatchObject({ textDecorationLine: 'line-through' });
      }
    });

    it('sets each time over its line at large text, so the words never break mid-word (AX5 round 1)', async () => {
      const window = Dimensions.get('window');
      onTour('Day 2 (2026-12-07): 07:30 coaches leave for Amber Fort … 16:00 bazaar walk.');
      try {
        await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
        await renderWithTheme(<Today />);
        expect(within(screen.getByTestId('day-run')).queryAllByTestId('day-run-stack')).toHaveLength(0);
        await act(async () => Dimensions.set({ screen: { ...window, fontScale: 3.571 }, window: { ...window, fontScale: 3.571 } }));
        const stacks = within(screen.getByTestId('day-run')).getAllByTestId('day-run-stack');
        expect(stacks).toHaveLength(2);
        // The time and its words in one column, the words full width under the time.
        expect(within(stacks[0]!).getByText('07:30')).toBeOnTheScreen();
        expect(within(stacks[0]!).getByText('Coaches leave for Amber Fort')).toBeOnTheScreen();
        expect(StyleSheet.flatten(stacks[0]!.props.style)).not.toMatchObject({ flexDirection: 'row' });
      } finally {
        await act(async () => Dimensions.set({ screen: window, window }));
      }
    });

    it('says calmly that nothing is timed when there is no line and no note', async () => {
      onTour('Arrive and rest.');
      await renderWithTheme(<Today />);
      expect(screen.getByText('No timed stops today')).toBeOnTheScreen();
    });
  });

  it('shows the all-clear state when everyone is marked', async () => {
    setFakes((previous) => ({ ...previous, headcount: 'allClear' }));
    try {
      await renderWithTheme(<Today />);
      expect(screen.getByLabelText('All 3 here')).toBeOnTheScreen();
      expect(screen.getByText('Everyone is marked here at Start of day.')).toBeOnTheScreen();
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
      const place = () => screen.getByText(`${jobCard.destination} · ${jobCard.jobCode}`);
      // The name is never cut at any size (round 2); the place keeps to a line until large text.
      expect(title().props.numberOfLines).toBeUndefined();
      expect(place().props.numberOfLines).toBe(1);
      await textSize(2.35);
      expect(title().props.numberOfLines).toBeUndefined();
      // The place and job code wrap too ("JC-DEVAPP…" at AX5).
      expect(place().props.numberOfLines).toBeUndefined();
    } finally {
      await textSize(window.fontScale);
    }
  });

  it('sizes the "+n" disc from its figure, so a three-figure count is never broken over two lines', async () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ ...travellers[0]!, fullName: `Guest ${i} Example`, id: `t_many_${i}` }));
    const bigPack = buildTripPack({ batches, commandCenter, complete: true, savedAt: Date.now(), tourManagers, travellers: many });
    mockTrips = { ...readyTrips(), pack: bigPack, packStatus: { kind: 'ready', pack: bigPack } };
    const window = Dimensions.get('window');
    // The default text size, where each face is a fixed 48 wide (Android's 1.3 drew "+2 / 95").
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
    try {
      await renderWithTheme(<Today />);
      const disc = screen.getByText('+295', { includeHiddenElements: true }).parent!.parent!;
      expect(StyleSheet.flatten(disc.props.style)).not.toHaveProperty('width');
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  describe('faces and the count as the text grows (#96 review)', () => {
    const window = Dimensions.get('window');
    const textSize = async (fontScale: number) => {
      await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    };
    afterEach(async () => {
      jest.restoreAllMocks();
      await textSize(window.fontScale);
    });

    it("keeps Up next's stacked faces round, and tucks them under by a third of their grown size", async () => {
      // On a day of the trip (5–10 Nov), where Up next shows who is still to mark.
      jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 10, 6, 6, 0).getTime());
      await textSize(2);
      await renderWithTheme(<Today />);
      type Node = { children: Node[]; props: { style: unknown } };
      const stack = screen.getByLabelText('3 still to mark') as unknown as Node;
      const rings = stack.children[0]!.children.slice(0, 3).map((face) => StyleSheet.flatten(face.props.style as never) as { borderRadius: number; marginLeft: number });
      // A 28 pt face grows to 39 at this size: a fixed radius drew a rounded square around it.
      rings.forEach((ring) => expect(ring.borderRadius).toBeGreaterThanOrEqual((39 + 4) / 2));
      expect(rings.map((ring) => ring.marginLeft)).toEqual([0, -11, -11]);
    });

    it("gives each Still to mark face its avatar's width below the large-text size (iOS xxL)", async () => {
      await textSize(1.235);
      await renderWithTheme(<Today />);
      const faces = screen.getByLabelText(/^Not marked yet: /).children as unknown as { props: { style: unknown } }[];
      // The avatar is 49 at this size; a fixed 48 column let it cross into its neighbour's.
      expect(StyleSheet.flatten(faces[0]!.props.style as never)).toMatchObject({ width: 49 });
    });

    it('keeps the docked count on one line in its fixed bar, capped like the tab labels', async () => {
      await textSize(1.2);
      await renderWithTheme(<Today />);
      const glyph = screen.getAllByText('/', { includeHiddenElements: true }).at(-1)!;
      // glyph → rolling view → place → word → the ticker's own line.
      const line = glyph.parent!.parent!.parent!.parent!;
      expect(glyph.props.maxFontSizeMultiplier).toBe(1.4);
      expect(StyleSheet.flatten(line.props.style)).toMatchObject({ flexShrink: 0, flexWrap: 'nowrap' });
      await textSize(2);
      // Past two lines' room the count ends the one-line capsule, still rolling and still capped.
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

    it("sets the trip's name in the display serif, clear of the night poster's planes (F1)", async () => {
      await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
      await renderWithTheme(<Today />);
      const title = screen.getByTestId('hero-title');
      // "Example Cement Dealers" is a long name, so a size down from the display's own.
      const style = StyleSheet.flatten(title.props.style);
      expect(style).toMatchObject({ fontFamily: connectThemes.light.font.display.postScriptName, fontSize: typeSteps.longName.fontSize });
      // Where the words stop: the title's box also reaches past its line, and back by as much (`displayRoom`).
      expect(Number(style.paddingRight) + Number(style.marginRight)).toBe(posterPlanesReach(0.5) - (space.lg + 2));
    });

    it("shows a long trip name in full, a size down, on as many lines as it needs (round 2: \"Synthetic Pharma Incen…\")", async () => {
      const long = 'Synthetic Pharma Incentive Programme, Kerala Leadership Retreat';
      mockTrips = { ...readyTrips(), selected: { ...jobCard, clientName: long } };
      for (const fontScale of [1, 3.571]) {
        await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
        await renderWithTheme(<Today />);
        const title = screen.getByTestId('hero-title');
        expect(title.props.numberOfLines).toBeUndefined();
        expect(title.props.children).toBe(long);
        expect(StyleSheet.flatten(title.props.style)).toMatchObject(typeSteps.longName);
      }
      // A short name keeps the full display size.
      mockTrips = { ...readyTrips(), selected: { ...jobCard, clientName: 'Acme Pharma' } };
      await renderWithTheme(<Today />);
      expect(StyleSheet.flatten(screen.getByTestId('hero-title').props.style)).toMatchObject({ fontSize: connectThemes.light.type.display.fontSize });
    });

    it("keeps the trip's name readable over a white photo: the card's words start near its top", async () => {
      mockTrips = { ...readyTrips(), pack: { ...mockPack, cover: { path: '/images/snow.jpg', placeholder: 'L00000fQfQfQfQfQfQfQfQfQfQfQ' } } };
      await renderWithTheme(<Today />);
      const [scrim] = screen.root!.queryAll((node) => Array.isArray(node.props.colors) && Array.isArray(node.props.locations) && node.props.locations[0] === 0);
      const { colors, locations } = scrim!.props as { colors: string[]; locations: number[] };
      expect(locations.length).toBe(colors.length);
      for (const colour of colors) expect(contrast(laidOver(colour, 1, [255, 255, 255]), [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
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
    expect(screen.getByText('Up next')).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });
});

describe.each([connectThemes.light, connectThemes.dark])('the faces still to mark, $name', (theme) => {
  it('stand out from the panel they lie on', async () => {
    mockTrips = readyTrips();
    await renderWithTheme(<Today />, theme);
    const faces = screen.getByLabelText(/^Not marked yet: /);
    const discs: string[] = [];
    const visit = (node: Node | string, under: number[]) => {
      if (typeof node === 'string') return;
      const { backgroundColor: colour, width } = (StyleSheet.flatten(node.props.style as never) ?? {}) as { backgroundColor?: string; width?: number };
      const ground = colour ? laidOver(colour, 1, under) : under;
      // The fill on a white card, the faintest a disc is on any row, is 1.17.
      // The avatars, at 40 points and up with the text; the mark on each is smaller.
      if (colour && width && width >= 40) discs.push(contrast(ground, under) >= 1.17 ? 'seen' : `${hex(ground)} on ${hex(under)}`);
      node.children?.forEach((child) => visit(child, ground));
    };
    const panel = StyleSheet.flatten(faces.parent!.props.style as never) as { backgroundColor: string };
    visit(faces as unknown as Node, laidOver(panel.backgroundColor, 1, [0, 0, 0]));
    expect(discs.length).toBeGreaterThan(0);
    expect(discs.filter((disc) => disc !== 'seen')).toEqual([]);
  });
});
