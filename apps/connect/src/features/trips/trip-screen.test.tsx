import { staffTheme, ThemeProvider } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { FieldPassports } from '@citius/backend';

import TripPackScreen from '@/app/(app)/trip';
import { batches, commandCenter, jobCard, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack } from '@/features/trip-pack/trip-pack';
import { darkTheme, lightColoursDrawn, renderWithTheme } from '@/test/render';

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
type MockCount = { answer: string; presentIds: ReadonlySet<string>; stopLabel: string; tallies: { here: number; id: string; label: string; total: number }[] };
let mockCount: MockCount | null = null;
const countOf = (present: string[], answer: string): MockCount => ({
  answer,
  presentIds: new Set(present),
  stopLabel: 'Hotel lobby',
  tallies: [
    { here: present.filter((id) => id === 't_1' || id === 't_2').length, id: 'b_1', label: 'Bus 1', total: 2 },
    { here: 0, id: 'b_2', label: 'Bus 2', total: 1 },
  ],
});
const markedAsha = () => countOf(['t_2'], '1 of 3 here');
jest.mock('@/features/trips/use-today-count', () => ({ useTodayCount: () => mockCount }));
jest.mock('@/features/gate/session', () => ({
  useStaff: () => ({ name: 'Test Tour Manager', roles: ['Tour Manager'], staffId: 'staff_1' }),
  useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: true }),
}));

describe('trip screen', () => {
  beforeEach(() => {
    delete mockParams.view;
    mockSetParams.mockClear();
    mockRefreshPack.mockClear();
    mockTrips = readyTrips();
    mockAnnouncements.length = 0;
    mockPush.mockReset();
    mockPassports.online = true;
    mockPassports.passports = null;
    mockCount = markedAsha();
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
    expect(screen.getByRole('header', { name: 'Bus 1, 1 of 2 here, Travels 5 Nov – 10 Nov' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Bus 2, 0 of 1 here, Travels 6 Nov – 11 Nov' })).toBeOnTheScreen();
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
    expect(screen.getByRole('header', { name: 'Bus 1, All 2 here, Travels 5 Nov – 10 Nov' })).toBeOnTheScreen();
    expect(screen.getByText(' · All 2 here')).toBeOnTheScreen();
  });

  it("says how many travel, with no meter, until today's headcount is read, so it never shows a false 0", async () => {
    mockCount = null;
    await renderWithTheme(<TripPackScreen />);
    expect(screen.getByRole('header', { name: 'Bus 1, 2 travelling, Travels 5 Nov – 10 Nov' })).toBeOnTheScreen();
    expect(screen.queryByText(/ of \d+ here$/)).toBeNull();
    expect(screen.queryByText(/today’s headcount/)).toBeNull();
  });

  it('follows a new view param while the tab stays open', async () => {
    const view = await renderWithTheme(<TripPackScreen key="trip" />);
    expect(screen.queryByText('Arrive Denpasar.')).not.toBeOnTheScreen();
    mockParams.view = 'schedule';
    await view.rerender(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider theme={staffTheme}>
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

  it('opens earlier announcements from the trip', async () => {
    mockAnnouncements.push({ body: 'Lobby at 7.' }, { body: 'Bus leaves at 8.' });
    await renderWithTheme(<TripPackScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Announcements' }));
    expect(mockPush).toHaveBeenCalledWith('/announce');
    expect(screen.getByText('2 shared · Latest: Lobby at 7.')).toBeOnTheScreen();
  });

  it('breaks "Announcements" at its syllable when it is wider than the phone (AX5: "Announcement/s")', async () => {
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
      expect(screen.getByLabelText("Passport for Bina Example can't be opened in the app")).toBeOnTheScreen();
      expect(screen.getAllByText("Passport can't be opened in the app")).toHaveLength(1);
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
    expect(screen.getByRole('header', { name: /^Bus 1, 1 of 2 here/ })).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
  });

  it('draws the schedule timeline from the dark tokens alone in the dark', async () => {
    mockParams.view = 'schedule';
    await renderWithTheme(<TripPackScreen />, darkTheme);
    expect(screen.getByText('Ubud tour.')).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
  });
});
