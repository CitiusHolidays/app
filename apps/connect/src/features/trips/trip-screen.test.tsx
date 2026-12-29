import { staffThemes, ThemeProvider } from '@citius/ui';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { FieldPassports, StaffTripPlan } from '@citius/backend';

import TripPackScreen, { CallingSignal } from '@/app/(app)/trip';
import { batches, commandCenter, jobCard, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack } from '@/features/trip-pack/trip-pack';
import { layOut, type Placed } from '@/test/lay-out';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme } from '@/test/render';
import { normalPhone, pillBeside } from '@/test/title-pill';

const mockPack = buildTripPack({ batches, commandCenter, complete: true, savedAt: Date.now(), tourManagers, travellers });
const mockParams: { view?: string } = {};
const mockParamListeners = new Set<() => void>();
const mockSetParams = jest.fn((next: { view?: string }) => {
  Object.assign(mockParams, next);
  mockParamListeners.forEach((listener) => listener());
});
const mockRefreshPack = jest.fn(async () => undefined);
type MockTrips = Record<string, unknown> & { packStatus: { kind: string; pack?: unknown } };
const readyTrips = (): MockTrips => ({
  canRefresh: true,
  pack: mockPack,
  packLoading: false,
  packProblem: null,
  packStatus: { kind: 'ready', pack: mockPack },
  refreshPack: mockRefreshPack,
  selected: jobCard,
  tripsStatus: { kind: 'ready' },
});
let mockTrips = readyTrips();
const mockPush = jest.fn();
const mockSession = { online: true };
const mockSync: { items: object[] } = { items: [] };
const mockPassports: { online: boolean; passports: FieldPassports | null } = { online: true, passports: null };
const DAY_MS = 24 * 60 * 60 * 1000;
const IST_MS = 5.5 * 60 * 60 * 1000;
const tripWindow = { closesAt: Date.UTC(2026, 10, 10) + 2 * DAY_MS - IST_MS, opensAt: Date.UTC(2026, 10, 5) - DAY_MS - IST_MS };
const metrics = { frame: { height: 844, width: 390, x: 0, y: 0 }, insets: { bottom: 34, left: 0, right: 0, top: 47 } };

// Params behave like the router's: setting them re-renders the screen that reads them.
jest.mock('expo-router', () => {
  const { useSyncExternalStore } = jest.requireActual('react');
  return {
    router: { push: (...args: unknown[]) => mockPush(...args), setParams: (next: { view?: string }) => mockSetParams(next) },
    useLocalSearchParams: () =>
      useSyncExternalStore(
        (listener: () => void) => {
          mockParamListeners.add(listener);
          return () => mockParamListeners.delete(listener);
        },
        () => mockParams.view
      ) === undefined
        ? {}
        : { view: mockParams.view },
  };
});
jest.mock('@/features/trips/trips-context', () => ({ useTrips: () => mockTrips }));
const mockAnnouncements: { body: string }[] = [];
jest.mock('@/features/announcements/use-announcements', () => ({ useAnnouncements: () => ({ log: mockAnnouncements }) }));
jest.mock('@/features/passports/use-field-passports', () => ({ useFieldPassports: () => mockPassports }));
// Today's headcount at the current stop: Asha (Bus 1) is marked here; null is "not read yet".
type MockCount = { answer: string; presentIds: ReadonlySet<string>; stopLabel: string };
let mockCount: MockCount | null = null;
const countOf = (present: string[], answer: string): MockCount => ({
  answer,
  presentIds: new Set(present),
  stopLabel: 'Hotel lobby',
});
const markedAsha = () => countOf(['t_2'], '1 of 3 here');
jest.mock('@/features/trips/use-today-count', () => ({ useTodayCount: () => mockCount }));
jest.mock('@/features/gate/session', () => ({
  useStaff: () => ({ name: 'Test Tour Manager', roles: ['Tour Manager'], staffId: 'staff_1' }),
  useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: mockSession.online }),
}));
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => mockSync }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));

// Where the list has scrolled to is checked in use-pinned.test.tsx.
let mockPinned = false;
const mockPlace = jest.fn();
jest.mock('@/features/trips/use-pinned', () => {
  const attach = jest.fn();
  return { usePinned: () => ({ attach, pinned: mockPinned, place: mockPlace, style: { opacity: mockPinned ? 1 : 0 } }) };
});

/** The screen as `renderWithTheme` draws it, for a rerender. */
const trip = () => (
  <SafeAreaProvider initialMetrics={metrics}>
    <ThemeProvider theme={staffThemes.light}>
      <TripPackScreen />
    </ThemeProvider>
  </SafeAreaProvider>
);
type Json = { children?: (Json | string)[] | null; props: Record<string, unknown>; type: string };
/** Every node in a rendered tree, depth first. */
const nodesOf = (tree: unknown): Json[] => {
  const out: Json[] = [];
  const walk = (node: Json | string) => {
    if (!node || typeof node === 'string') return;
    out.push(node);
    node.children?.forEach(walk);
  };
  [tree as Json | Json[]].flat().forEach(walk);
  return out;
};

describe('trip screen', () => {
  beforeEach(() => {
    delete mockParams.view;
    mockSession.online = true;
    mockSync.items = [];
    mockSetParams.mockClear();
    mockRefreshPack.mockClear();
    mockTrips = readyTrips();
    mockAnnouncements.length = 0;
    mockPush.mockReset();
    mockPassports.online = true;
    mockPassports.passports = null;
    mockCount = markedAsha();
    mockPinned = false;
  });

  it('opens on the view Today links to', async () => {
    mockParams.view = 'contacts';
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByRole('tab', { name: 'Contacts' })).toBeSelected();
    expect(screen.getByText('Ops Person')).toBeOnTheScreen();
    expect(screen.queryByText('Asha Example')).not.toBeOnTheScreen();
  });

  it('shows the roster grouped by batch by default, and keeps the param in step when switching', async () => {
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByRole('tab', { name: 'Roster' })).toBeSelected();
    expect(screen.getByRole('header', { name: 'Bus 1 · 2 travellers · 1 here, Travels 5 Nov – 10 Nov' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Bus 2 · 1 traveller · 0 here, Travels 6 Nov – 11 Nov' })).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Asha Example, here, VIP .*calling: Called$/)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('tab', { name: 'Schedule' }));
    expect(mockSetParams).toHaveBeenCalledWith({ view: 'schedule' });
    expect(screen.getByText('Ubud tour.')).toBeOnTheScreen();
    expect(screen.getByText('PR-TEST-1')).toBeOnTheScreen();
  });

  it("marks each traveller by shape from today's headcount, and leaves out who is not travelling", async () => {
    await renderWithTheme(<TripPackScreen />);
    // The band over the list names the stop the marks are from, with today's count.
    expect(screen.getByRole('button', { name: 'Hotel lobby. 1 of 3 here' })).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Asha Example, here, /)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Zed Example, not marked here, /)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Bina Example, not marked here, /)).toBeOnTheScreen();
    // Cancelled: listed with documents, but no mark and not in Bus 2's count.
    expect(screen.getByLabelText(/^Chand Example, Client · .*Not travelling, calling/)).toBeOnTheScreen();
  });

  it('says All here on a bus everyone is marked in', async () => {
    mockCount = countOf(['t_1', 't_2'], '2 of 3 here');
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByRole('header', { name: 'Bus 1 · 2 travellers · all here, Travels 5 Nov – 10 Nov' })).toBeOnTheScreen();
    // One line, in success once everyone is here.
    const line = screen.getByText('Bus 1 · 2 travellers · all here');
    expect(StyleSheet.flatten(line.props.style).color).toBe(staffThemes.light.color.success);
  });

  it("says how many travel, with no meter, until today's headcount is read, so it never shows a false 0", async () => {
    mockCount = null;
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByRole('header', { name: 'Bus 1 · 2 travellers, Travels 5 Nov – 10 Nov' })).toBeOnTheScreen();
    expect(screen.queryByText(/ of \d+ here$/)).toBeNull();
    expect(screen.queryByText(/today’s headcount/)).toBeNull();
  });

  it('follows a new view param while the tab stays open', async () => {
    const view = await renderWithTheme(<TripPackScreen key="trip" />);
    expect(screen.queryByText('Arrive Denpasar.')).not.toBeOnTheScreen();
    mockParams.view = 'schedule';
    await view.rerender(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider theme={staffThemes.light}>
          <TripPackScreen key="trip" />
        </ThemeProvider>
      </SafeAreaProvider>
    );
    expect(screen.getByRole('tab', { name: 'Schedule' })).toBeSelected();
    expect(screen.getByText('Arrive Denpasar.')).toBeOnTheScreen();
  });

  it('takes the section from the param alone, so a link back to the view the param already names still lands', async () => {
    await renderWithTheme(<TripPackScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Contacts' }));
    expect(screen.getByRole('tab', { name: 'Contacts' })).toBeSelected();
    // Today links to the roster again: the param changes, and so does the section.
    await act(async () => mockSetParams({ view: 'roster' }));
    expect(screen.getByRole('tab', { name: 'Roster' })).toBeSelected();
  });

  it('says there are no trips yet, not to choose one on Today', async () => {
    mockTrips = { ...readyTrips(), pack: null, packStatus: { kind: 'loading' }, selected: null, tripsStatus: { kind: 'empty' } };
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByText(/^No trips yet\./)).toBeOnTheScreen();
    expect(screen.queryByText('Choose a trip on Today first.')).toBeNull();
  });

  it('holds the place of the roster while the pack downloads', async () => {
    mockTrips = { ...readyTrips(), pack: null, packStatus: { kind: 'fetching' } };
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
    expect(screen.queryByText('No trip pack on this phone yet')).toBeNull();
  });

  it('offline, says saving the pack needs a connection instead of offering a button that does nothing', async () => {
    mockTrips = { ...readyTrips(), canRefresh: false, pack: null, packStatus: { kind: 'none' } };
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByText('No trip pack on this phone yet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Connect to save' })).toBeDisabled();
  });

  it('saves the pack from the banner when online', async () => {
    mockTrips = { ...readyTrips(), pack: null, packStatus: { kind: 'failed' } };
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByText('Could not save the trip pack')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRefreshPack).toHaveBeenCalled();
  });

  it("opens earlier announcements from the trip's schedule, and keeps them off the roster's first screen (Q3)", async () => {
    mockAnnouncements.push({ body: 'Lobby at 7.' }, { body: 'Bus leaves at 8.' });
    const view = await renderWithTheme(<TripPackScreen />);
    expect(screen.queryByRole('button', { name: 'Announcements' })).toBeNull();
    mockParams.view = 'schedule';
    await view.rerender(trip());
    await fireEvent.press(screen.getByRole('button', { name: 'Announcements' }));
    expect(mockPush).toHaveBeenCalledWith('/announce');
    expect(screen.getByText('2 shared · Latest: Lobby at 7.')).toBeOnTheScreen();
  });

  it('breaks "Announcements" at its syllable when it is wider than the phone (AX5: "Announcement/s")', async () => {
    mockParams.view = 'schedule';
    await renderWithTheme(<TripPackScreen />);
    // Drawn with a soft hyphen, spoken as the plain word.
    expect(screen.getByText('Announce\u00ADments')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Announcements' })).toBeOnTheScreen();
  });

  it('marks the signed-in tour manager as You instead of offering a call', async () => {
    mockParams.view = 'contacts';
    await renderWithTheme(<TripPackScreen />);
    expect(await screen.findByText('You')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Call Test Tour Manager' })).toBeNull();
  });

  it('offers a Passport action only for travellers the server says are available, and explains the window', async () => {
    jest.useFakeTimers({ now: tripWindow.opensAt + DAY_MS, doNotFake: ['nextTick', 'setImmediate'] });
    mockPassports.passports = {
      timeZone: 'Asia/Kolkata',
      travellers: [
        { available: true, hasPassportScan: true, mimeType: 'image/jpeg', travellerId: 't_2', ...tripWindow },
        { available: false, hasPassportScan: false, mimeType: null, travellerId: 't_1', ...tripWindow },
        { available: false, closesAt: null, hasPassportScan: true, mimeType: 'application/pdf', opensAt: null, travellerId: 't_3' },
      ],
    };
    try {
      await renderWithTheme(<TripPackScreen />);
      expect(screen.getByText(/Passports · Available during the trip, until 11 Nov \(India time\)$/)).toBeOnTheScreen();
      expect(screen.getByText(/Passports · Opens once the trip dates are set \(India time\)$/)).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Passport, Zed Example' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Passport, Bina Example' })).toBeNull();
      const passport = screen.getByRole('button', { name: 'Passport, Asha Example' });
      // M4: VoiceOver reads an `accessible` view as one element and never reaches a button inside it,
      // so no ancestor of the Passport button may be one (the row's text is, beside it).
      const wrappers: string[] = [];
      for (let node = passport.parent; node; node = node.parent) {
        if (node.props.accessible === true) wrappers.push(String(node.props.accessibilityLabel));
      }
      expect(wrappers).toEqual([]);
      expect(screen.getByLabelText(/^Asha Example, .*calling: /)).toBeOnTheScreen();
      await fireEvent.press(passport);
      expect(mockPush).toHaveBeenCalledWith({ params: { id: 't_2' }, pathname: '/passport/[id]' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('offers Passport for images and PDFs only, and says other files cannot be opened, without opening them', async () => {
    jest.useFakeTimers({ now: tripWindow.opensAt + DAY_MS, doNotFake: ['nextTick', 'setImmediate'] });
    mockPassports.passports = {
      timeZone: 'Asia/Kolkata',
      travellers: [
        { available: true, hasPassportScan: true, mimeType: 'image/heic', travellerId: 't_1', ...tripWindow },
        { available: true, hasPassportScan: true, mimeType: 'application/pdf', travellerId: 't_2', ...tripWindow },
        { available: true, hasPassportScan: true, mimeType: 'image/tiff', travellerId: 't_3', ...tripWindow },
      ],
    };
    try {
      await renderWithTheme(<TripPackScreen />);
      expect(screen.getByRole('button', { name: 'Passport, Zed Example' })).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Passport, Asha Example' })).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Passport, Bina Example' })).toBeNull();
      expect(screen.getByLabelText("Passport for Bina Example can’t be opened in the app")).toBeOnTheScreen();
      expect(screen.getAllByText("Passport can’t be opened in the app")).toHaveLength(1);
      // Nothing navigates to the viewer, so no audited read is made for a file nobody can see.
      expect(mockPush).not.toHaveBeenCalled();

      const passport = screen.getByRole('button', { name: 'Passport, Asha Example' });
      // M4: VoiceOver reads an `accessible` view as one element and never reaches a button inside it,
      // so no ancestor of the Passport button may be one (the row's text is, beside it).
      const wrappers: string[] = [];
      for (let node = passport.parent; node; node = node.parent) {
        if (node.props.accessible === true) wrappers.push(String(node.props.accessibilityLabel));
      }
      expect(wrappers).toEqual([]);
      expect(screen.getByLabelText(/^Asha Example, .*calling: /)).toBeOnTheScreen();
      await fireEvent.press(passport);
      expect(mockPush).toHaveBeenCalledWith({ params: { id: 't_2' }, pathname: '/passport/[id]' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('says when passports open before the window', async () => {
    jest.useFakeTimers({ now: tripWindow.opensAt - 1, doNotFake: ['nextTick', 'setImmediate'] });
    mockPassports.passports = {
      timeZone: 'Asia/Kolkata',
      travellers: [{ available: false, hasPassportScan: true, mimeType: 'image/jpeg', travellerId: 't_2', ...tripWindow }],
    };
    try {
      await renderWithTheme(<TripPackScreen />);
      expect(screen.getByText(/Passports · Opens on 4 Nov \(India time\)$/)).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Passport, Asha Example' })).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('offers no passports offline, and says they need a connection', async () => {
    mockPassports.online = false;
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByText('Passports open here only when you are online.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Passport,/ })).toBeNull();
  });

  it('draws the roster, marks and meters from the dark tokens alone in the dark', async () => {
    await renderWithTheme(<TripPackScreen />, darkTheme);
    expect(screen.getByRole('header', { name: /^Bus 1 · 2 travellers · 1 here/ })).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });

  it('draws the schedule timeline from the dark tokens alone in the dark', async () => {
    mockParams.view = 'schedule';
    await renderWithTheme(<TripPackScreen />, darkTheme);
    expect(screen.getByText('Ubud tour.')).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });

  describe('day plans by group', () => {
    const plan = (travelBatchId: string | null, place: string): StaffTripPlan => ({
      changeNote: null,
      content: place,
      days: [{ date: '2026-11-06', day: 2, stops: [{ endTime: null, id: 's_1', mapPlace: null, meetingPoint: null, note: null, place, time: '15:00' }], title: null }],
      groupCode: null,
      title: 'Bali',
      travelBatchId,
      updatedAt: 1,
      version: 1,
    });
    const withPlans = (plans: StaffTripPlan[]) => {
      const pack = { ...mockPack, plans };
      mockTrips = { ...readyTrips(), pack, packStatus: { kind: 'ready', pack } };
      mockParams.view = 'schedule';
    };
    beforeEach(() => jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 10, 6, 12, 0).getTime()));
    afterEach(() => jest.restoreAllMocks());

    it('has no picker while everyone follows one plan', async () => {
      withPlans([plan(null, 'Temple visit')]);
      await renderWithTheme(<TripPackScreen />);
      expect(screen.getByText('Temple visit')).toBeOnTheScreen();
      expect(screen.queryByRole('tab', { name: /^Plan for/ })).toBeNull();
      expect(screen.queryByTestId('pinned-picker', { includeHiddenElements: true })).toBeNull();
    });

    it('shows the plan of the group picked, and still does when the tab is opened again', async () => {
      withPlans([plan(null, 'Temple visit'), plan('tb_2', 'Beach morning')]);
      const view = await renderWithTheme(<TripPackScreen />);
      expect(screen.getByText('Temple visit')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('tab', { name: 'Plan for Bus 2' }));
      expect(screen.getByText('Beach morning')).toBeOnTheScreen();
      expect(screen.queryByText('Temple visit')).toBeNull();
      await view.unmount();
      await renderWithTheme(<TripPackScreen />);
      expect(screen.getByRole('tab', { name: 'Plan for Bus 2' })).toBeSelected();
      expect(screen.getByText('Beach morning')).toBeOnTheScreen();
    });

    it('gives a screen reader the picker before the plan it changes, pinned or not, and its copy only while that shows', async () => {
      withPlans([plan(null, 'Temple visit'), plan('tb_2', 'Beach morning')]);
      for (const pinned of [false, true]) {
        mockPinned = pinned;
        const view = await renderWithTheme(<TripPackScreen />);
        // Part of the page's opening, never a row of the list, so no scrolling takes it away.
        const opening = within(screen.getByTestId('plan-opening')).getByRole('tab', { name: 'Plan for Bus 1' });
        expect(within(screen.getByTestId('pinned-picker', { includeHiddenElements: true })).queryAllByRole('tab', { name: 'Plan for Bus 1' })).toHaveLength(pinned ? 1 : 0);
        const read = screen.getAllByText(/./).map((words) => words.props.children);
        const tab = read.indexOf(within(opening).getByText('Bus 1').props.children);
        expect(tab).toBeGreaterThan(read.indexOf('Day-by-day plan'));
        expect(tab).toBeLessThan(read.findIndex((words) => words === 'Temple visit' || words === 'Beach morning'));
        await view.unmount();
      }
    });
  });

  it('pins the picker from where it lies now, also after something above it has grown', async () => {
    const pack = { ...mockPack, plans: [null, 'tb_2'].map((travelBatchId): StaffTripPlan => ({ content: 'Day 1: Arrive.', groupCode: null, title: 'Bali', travelBatchId, updatedAt: 1, version: 1 })) };
    mockTrips = { ...readyTrips(), pack, packStatus: { kind: 'ready', pack } };
    mockParams.view = 'schedule';
    await renderWithTheme(<TripPackScreen />);
    const lay = (id: string, y: number) => fireEvent(screen.getByTestId(id), 'layout', { nativeEvent: { layout: { height: 50, width: 350, x: 0, y } } });
    await lay('plan-opening', 300);
    await lay('plan-opening-picker', 44);
    // 8 over a tab screen's first block, and 4 over the picker.
    expect(mockPlace).toHaveBeenLastCalledWith(8 + 300 + 44 + 4);
    await lay('plan-opening', 427);
    expect(mockPlace).toHaveBeenLastCalledWith(8 + 427 + 44 + 4);
  });

  it('writes its empty lines with the curly apostrophe, as everywhere else', async () => {
    const pack = { ...mockPack, roster: [], schedule: { itineraryText: '', proposalCode: '' }, travelEndDate: '', travelStartDate: '' };
    mockTrips = { ...readyTrips(), pack, packStatus: { kind: 'ready', pack } };
    const view = await renderWithTheme(<TripPackScreen />);
    expect(screen.getByText('No travellers are on this trip’s roster yet.')).toBeOnTheScreen();
    await view.unmount();
    mockParams.view = 'schedule';
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByText('No itinerary text is on the Job Card’s proposal yet.')).toBeOnTheScreen();
  });

  describe('the pinned picker’s fade', () => {
    const window = Dimensions.get('window');
    afterEach(() => act(async () => Dimensions.set({ screen: window, window })));
    it.each([2, 4, 8, 12])('begins under the last row of %i coaches, at every text size', async (coaches) => {
      const ids = Array.from({ length: coaches }, (_, index) => `K${String(index + 1).padStart(2, '0')}`);
      const pack = {
        ...mockPack,
        batches: ids.map((id) => ({ id, label: id })),
        plans: ids.map((travelBatchId): StaffTripPlan => ({ content: 'Day 1: Arrive.', groupCode: null, title: 'Bali', travelBatchId, updatedAt: 1, version: 1 })),
        roster: ids.map((id) => ({ ...mockPack.roster[0]!, batchId: id, batchLabel: id, id: `t_${id}` })),
      };
      mockTrips = { ...readyTrips(), pack, packStatus: { kind: 'ready', pack } };
      mockParams.view = 'schedule';
      mockPinned = true;
      for (const fontScale of [1, 3.1]) {
        for (const width of [360, 402]) {
          await act(async () => Dimensions.set({ screen: { ...window, fontScale, width }, window: { ...window, fontScale, width } }));
          const view = await renderWithTheme(<TripPackScreen />);
          const placed = await layOut(() => screen.getByTestId('pinned-picker'), { fontScale, width });
          const bottom = ({ box: [, top, , height] }: Placed) => top + height;
          const tabs = placed.filter(({ element }) => element.props.accessibilityRole === 'tab');
          expect(tabs).toHaveLength(coaches);
          const fade = placed.find(({ element }) => element.props.testID === 'pinned-fade')!;
          expect(fade.box[1]).toBeGreaterThanOrEqual(Math.max(...tabs.map(bottom)));
          // It takes over where the paper behind the picker ends, across the whole screen.
          expect(fade.box.slice(0, 3)).toEqual([0, bottom(placed[0]!), width]);
          expect(fade.box[3]).toBe(10);
          await view.unmount();
        }
      }
    });
  });

  describe('a roster row’s second line', () => {
    const window = Dimensions.get('window');
    afterEach(() => act(async () => Dimensions.set({ screen: window, window })));
    /** The first row's second line on a phone this wide, and whether every word of it is drawn whole. */
    const line = async (width: number, entry: Partial<(typeof mockPack.roster)[number]>) => {
      const pack = { ...mockPack, roster: [{ ...mockPack.roster[0]!, ...entry }] };
      mockTrips = { ...readyTrips(), pack, packStatus: { kind: 'ready', pack } };
      await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1, width }, window: { ...window, fontScale: 1, width } }));
      const view = await renderWithTheme(<TripPackScreen />);
      const row = () => {
        let up = screen.getByLabelText(/^Asha Example, /);
        while (StyleSheet.flatten(up.props.style)?.flexDirection !== 'row') up = up.parent!;
        return up;
      };
      await layOut(row, { fontScale: 1, width: width - 40 });
      const words = screen.getByText(/^(Client · )?Visa/);
      const said = { cut: words.props.numberOfLines !== undefined, text: words.props.children };
      await view.unmount();
      return said;
    };

    it('drops the guest type beside a calling state when both do not fit, and never cuts a word', async () => {
      const both = { callingStatus: 'No response', guestType: 'Client', passportStatus: '', visaStatus: 'Not required' };
      for (const width of [360, 402]) expect(await line(width, both)).toEqual({ cut: false, text: 'Visa not required' });
      // With room it stays: "Called" is shorter.
      expect(await line(360, { ...both, callingStatus: 'Done' })).toEqual({ cut: false, text: 'Visa not required' });
      expect(await line(402, { ...both, callingStatus: 'Done' })).toEqual({ cut: false, text: 'Client · Visa not required' });
      // Two long statuses take a second line.
      expect(await line(360, { ...both, passportStatus: 'Received' })).toEqual({ cut: false, text: 'Visa not required · Passport received' });
    });

    it('is heard whole, with the guest type', async () => {
      await renderWithTheme(<TripPackScreen />);
      expect(screen.getByLabelText(/^Asha Example, here, VIP · Visa approved · Passport received, calling/)).toBeOnTheScreen();
    });
  });

  it('lists local contacts under the office’s, each saying whether travellers see them', async () => {
    const pack = {
      ...mockPack,
      localContacts: [
        { id: 'lc_1', name: 'Bilal Sample', phone: '+919000011111', role: 'Guide', shownToTravellers: true },
        { id: 'lc_2', name: 'Sample Transport', phone: '', role: 'Coaches', shownToTravellers: false },
      ],
    };
    mockTrips = { ...readyTrips(), pack, packStatus: { kind: 'ready', pack } };
    mockParams.view = 'contacts';
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByText('Guide · Travellers see this')).toBeOnTheScreen();
    expect(screen.getByText('Coaches · Not shown to travellers')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Call Bilal Sample' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Call Sample Transport' })).toBeNull();
  });

  it('shows the contacts as before when the server sends no local ones', async () => {
    mockParams.view = 'contacts';
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByText('Ops Person')).toBeOnTheScreen();
    expect(screen.queryByText('Local contacts')).toBeNull();
  });

  describe('round 1 (#100 review)', () => {
    const window = Dimensions.get('window');
    const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    afterEach(async () => {
      await act(async () => Dimensions.set({ screen: window, window }));
    });

    it("wraps the schedule's Today tag under its day at large text instead of running it off the screen (AX5 round 1)", async () => {
      // 6 Nov 2026: Day 2 of the fixture's 5 to 10 Nov.
      jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 10, 6, 12, 0).getTime());
      try {
        mockParams.view = 'schedule';
        await renderWithTheme(<TripPackScreen />);
        const tag = screen.getByText('Today');
        const heading = tag.parent as unknown as { props: { style: unknown } };
        expect(StyleSheet.flatten(heading.props.style as never)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
        // The day itself gives way, so it wraps rather than pushing the tag out.
        expect(StyleSheet.flatten(screen.getByText(/^Day 2 · /).props.style)).toMatchObject({ flexShrink: 1 });
      } finally {
        jest.restoreAllMocks();
      }
    });

    it('orders the sections as mockup A, Schedule / Roster / Contacts, and still opens on the roster (Q3)', async () => {
      await renderWithTheme(<TripPackScreen />);
      const tabs = screen.getAllByRole('tab');
      expect(['Schedule', 'Roster', 'Contacts'].map((name) => tabs.indexOf(screen.getByRole('tab', { name })))).toEqual([0, 1, 2]);
      expect(screen.getByRole('tab', { name: 'Roster' })).toBeSelected();
    });

    it('goes from the count straight to the first bus: no intro or saved line on an ordinary day, the sync pill by the title (Q3)', async () => {
      await renderWithTheme(<TripPackScreen />);
      expect(screen.queryByText(/travelling in your group/)).toBeNull();
      expect(screen.queryByText(/^Saved, updated/)).toBeNull();
      expect(screen.getByTestId('hero-fresh')).toBeOnTheScreen();
    });

    it('says offline once, in the pill by the title with what waits, and under it what is on show', async () => {
      mockSession.online = false;
      mockSync.items = [{ args: { jobCardId: jobCard.id }, kind: 'headcountStop', status: 'pending' }];
      await renderWithTheme(<TripPackScreen />);
      const pill = screen.getByTestId('hero-fresh');
      expect(within(pill).getByText('Offline · 1 waiting')).toBeOnTheScreen();
      expect(StyleSheet.flatten(pill.props.style)).toMatchObject({ opacity: 1 });
      expect(screen.getAllByText(/offline/i)).toHaveLength(1);
      expect(screen.getByText('Showing what is saved on this phone.')).toBeOnTheScreen();
      expect(screen.getByText(/^Saved, updated/)).toBeOnTheScreen();
    });

    it.each([360, 402])('stands the sync pill just above the title’s baseline, as approved, %d wide', async (width) => {
      const reset = await normalPhone(width);
      try {
        for (const [online, says] of [[true, /^Synced /], [false, 'Offline · 1 waiting']] as const) {
          mockSession.online = online;
          mockSync.items = online ? [] : [{ args: { jobCardId: jobCard.id }, kind: 'headcountStop', status: 'pending' }];
          const view = await renderWithTheme(<TripPackScreen />);
          const { beside, foot, words } = await pillBeside('Trip', screen.getByText(says).props.children as string, width);
          // As approved: beside the title, its foot 2 above the title's baseline and its words 12.3.
          expect(beside).toBe(true);
          expect(foot).toBeCloseTo(2, 0);
          expect(words).toBeCloseTo(12.3, 0);
          await view.unmount();
        }
      } finally {
        await reset();
      }
    });

    it('draws the count band on the poster without its planes (F2)', async () => {
      // The default text size, where the poster elsewhere has its planes.
      await textSize(1);
      const view = await renderWithTheme(<TripPackScreen />);
      expect(nodesOf(view.toJSON()).filter((node) => node.type === 'Image')).toEqual([]);
    });

    it('puts the calling signal at the right edge, before the Call button, for a traveller with a phone (F4)', async () => {
      await textSize(1);
      await renderWithTheme(<TripPackScreen />);
      // Up from the button to the row it shares with the signal.
      let ends = screen.getByRole('button', { name: 'Call Asha Example' }).parent;
      while (ends && !(StyleSheet.flatten(ends.props.style)?.flexDirection === 'row' && within(ends).queryByText('Called'))) ends = ends.parent;
      expect(ends).not.toBeNull();
      const [signal, call] = ends!.children as NonNullable<typeof ends>[];
      expect(within(signal!).getByText('Called')).toBeOnTheScreen();
      expect(within(call!).getByRole('button', { name: 'Call Asha Example' })).toBeOnTheScreen();
    });

    it('leads each row with the traveller’s seat, lit once they are here, and a dash for someone not travelling (D1)', async () => {
      await textSize(1);
      await renderWithTheme(<TripPackScreen />);
      const lit = screen.getAllByTestId('seat-lit', { includeHiddenElements: true }).map((seat) => StyleSheet.flatten(seat.props.style).opacity);
      // Asha is here; Zed and Bina are not yet; Chand is not travelling and has no seat.
      expect(lit).toEqual([1, 0, 0]);
      expect(screen.queryAllByText('AE', { includeHiddenElements: true })).toEqual([]);
    });

    it('draws each calling state as a level and an ink: called full and green, no response one bar, any other none (F10)', async () => {
      for (const [status, word, lit, ink] of [
        ['Done', 'Called', 3, staffThemes.light.color.success],
        ['No response', 'No response', 1, staffThemes.light.color.now],
        ['Pending', 'To call', 0, staffThemes.light.color.quiet],
        ['Left message', 'Left message', 0, staffThemes.light.color.quiet],
      ] as const) {
        const view = await renderWithTheme(<CallingSignal status={status} />);
        expect(StyleSheet.flatten(screen.getByText(word).props.style).color).toBe(ink);
        const bars = nodesOf(view.toJSON()).filter((node) => node.type === 'View' && typeof StyleSheet.flatten(node.props.style as never)?.height === 'number' && !node.children?.length);
        expect(bars).toHaveLength(3);
        expect(bars.filter((bar) => StyleSheet.flatten(bar.props.style as never)?.backgroundColor === staffThemes.light.color.tickOff)).toHaveLength(3 - lit);
        await view.unmount();
      }
    });
  });
});
