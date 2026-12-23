import type { NotificationRow, OfficeAnnouncement } from '@citius/backend';
import { act, fireEvent, screen } from '@testing-library/react-native';

import Inbox from '@/app/(app)/inbox';
import OfficeMessages from '@/app/office-message';
import OfficeMessage from '@/app/office-message/[id]';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme } from '@/test/render';

import { sentTime } from './relative-time';

const sent = (id: string, more: Partial<OfficeAnnouncement> = {}): OfficeAnnouncement => ({
  authorName: 'Ops Person',
  body: `Words of ${id}.`,
  groupCode: null,
  id,
  recipientCount: 126,
  sharedAt: new Date(2026, 10, 6, 9, 12).getTime(),
  ...more,
});
const note: NotificationRow = {
  body: 'Bus 2 leaves at 08:00 tomorrow.',
  createdAt: '2026-11-06T02:00:00.000Z',
  entityId: 'jc_1',
  entityType: 'jobCard',
  id: 'note_1',
  readAt: null,
  title: 'Departure moved',
};

const mockState = {
  id: 'a',
  loading: false,
  /** The saved trip's messages; undefined for a trip saved without them. */
  messages: undefined as OfficeAnnouncement[] | undefined,
  notes: [] as NotificationRow[] | undefined,
  online: true,
  saved: {} as Record<string, unknown>,
  trips: [] as { clientName: string; id: string; jobCode: string }[],
};
const mockPush = jest.fn();
const mockRefresh = jest.fn(async () => undefined);
const mockToast = jest.fn();

jest.mock('convex/react', () => ({
  useMutation: () => async () => undefined,
  useQuery: (_ref: unknown, args: unknown) => (args === 'skip' ? undefined : mockState.notes),
}));
jest.mock('@/lib/app-store', () => ({
  useStoredValue: (key: string, initial: unknown) => [mockState.saved[key] ?? initial, () => undefined, true],
}));
jest.mock('@/lib/toast', () => ({ useToast: () => mockToast, useToastRoom: () => 0 }));
jest.mock('@/features/gate/session', () => ({
  useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: mockState.online }),
}));
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => ({ items: [] }) }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));
jest.mock('@/features/trips/trips-context', () => ({
  useTrips: () => ({
    canRefresh: mockState.online,
    pack: mockState.loading ? null : { officeMessages: mockState.messages, savedAt: 1 },
    packLoading: mockState.loading,
    packProblem: null,
    refreshPack: mockRefresh,
    selected: mockState.trips[0] ?? null,
    trips: mockState.trips,
    tripsLoaded: true,
  }),
}));
jest.mock('expo-router', () => ({
  router: { push: (href: unknown) => mockPush(href) },
  useLocalSearchParams: () => ({ id: mockState.id }),
}));

const trip = { clientName: 'Example Dealers', id: 'jc_1', jobCode: 'JC-TEST-001' };

beforeEach(() => {
  mockState.messages = undefined;
  mockState.loading = false;
  mockState.id = 'a';
  mockState.notes = [note];
  mockState.online = true;
  mockState.saved = {};
  mockState.trips = [trip];
  mockRefresh.mockClear();
  mockToast.mockClear();
  mockPush.mockClear();
});

/** Every text on screen, from the top. */
const textsInOrder = () => screen.getAllByText(/.+/).map((element) => [element.props.children].flat().join(''));

describe('From the office, in the inbox', () => {
  it('shows the newest two above New, with who they went to, and a way to all of them', async () => {
    mockState.messages = [sent('a'), sent('b', { groupCode: 'K02', recipientCount: 42 }), sent('c', { recipientCount: 1 })];
    await renderWithTheme(<Inbox />);
    const texts = textsInOrder();
    const order = ['From the office', 'Words of a.', 'To everyone, 126 travellers', 'Words of b.', 'To K02, 42 travellers', 'New · 1', 'Departure moved'].map((words) => texts.indexOf(words));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((left, right) => left - right));
    expect(screen.queryByText('Words of c.')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByText('See all 3'));
    expect(mockPush).toHaveBeenCalledWith('/office-message');
  });

  it('reads a message as one button that opens it, and never as unread', async () => {
    mockState.messages = [sent('a', { groupCode: 'K02', recipientCount: 1 })];
    await renderWithTheme(<Inbox />);
    const row = screen.getByRole('button', { name: 'Words of a. To K02, 1 traveller. From Ops Person. Fri 6 Nov, 09:12.' });
    expect(screen.queryByText(/^See all/)).not.toBeOnTheScreen();
    await fireEvent.press(row);
    expect(mockPush).toHaveBeenCalledWith({ params: { id: 'a' }, pathname: '/office-message/[id]' });
  });

  it('does not claim a full list is every message', async () => {
    mockState.messages = Array.from({ length: 50 }, (_, index) => sent(`m${index}`));
    await renderWithTheme(<Inbox />);
    expect(screen.getByText('See all')).toBeOnTheScreen();
  });

  it.each([
    ['a trip saved without the field', undefined],
    ['no messages', []],
  ])('leaves the inbox as it was for %s', async (_name, messages) => {
    mockState.messages = messages;
    await renderWithTheme(<Inbox />);
    expect(screen.queryByText('From the office')).not.toBeOnTheScreen();
    expect(screen.getByText('Departure moved')).toBeOnTheScreen();
  });

  it('names the trip when the tour manager has several', async () => {
    mockState.messages = [sent('a')];
    await renderWithTheme(<Inbox />);
    expect(screen.getByText('What Operations has told your travellers')).toBeOnTheScreen();
    mockState.trips = [trip, { ...trip, id: 'jc_2' }];
    await renderWithTheme(<Inbox />);
    expect(screen.getByText('What Operations has told your travellers on Example Dealers')).toBeOnTheScreen();
  });
});

describe('the office message screens', () => {
  it('lists every message', async () => {
    mockState.messages = ['a', 'b', 'c'].map((id) => sent(id));
    await renderWithTheme(<OfficeMessages />);
    for (const id of ['a', 'b', 'c']) expect(screen.getByText(`Words of ${id}.`)).toBeOnTheScreen();
  });

  it('shows the whole message, who it went to and who sent it', async () => {
    const body = 'Pack tonight.\n\nLeave large bags outside your door.';
    mockState.messages = [sent('a', { body, groupCode: 'K02', recipientCount: 42 })];
    await renderWithTheme(<OfficeMessage />);
    expect(screen.getByText('To K02')).toBeOnTheScreen();
    expect(screen.getByText('Sent to 42 travellers')).toBeOnTheScreen();
    expect(screen.getByText('Ops Person · Fri 6 Nov, 09:12')).toBeOnTheScreen();
    expect(screen.getByText(body, { normalizer: (text) => text }).props.numberOfLines).toBeUndefined();
    expect(screen.queryByRole('button')).not.toBeOnTheScreen();
  });

  it('says a message is missing only once the answer is known', async () => {
    const missing = 'This message is not on this phone. Pull down the inbox while online to refresh it.';
    mockState.loading = true;
    await renderWithTheme(<OfficeMessage />);
    expect(screen.queryByText(missing)).not.toBeOnTheScreen();
    mockState.loading = false;
    await renderWithTheme(<OfficeMessage />);
    expect(screen.getByText(missing)).toBeOnTheScreen();
  });

  it('draws from the dark tokens alone in the dark', async () => {
    mockState.messages = ['a', 'b', 'c'].map((id) => sent(id));
    for (const draw of [<Inbox key="i" />, <OfficeMessages key="l" />, <OfficeMessage key="d" />]) {
      await renderWithTheme(draw, darkTheme);
      expect(lightColoursDrawn()).toEqual([]);
      expect(faintWords(darkTheme)).toEqual([]);
    }
  });
});

describe.each([
  ['the Inbox', <Inbox key="i" />],
  ['See all', <OfficeMessages key="l" />],
])('pulling %s down', (_name, draw) => {
  /** Pulls the screen's scroll view down, as the phone's refresh control reports it. */
  const pull = () =>
    act(async () => {
      const [scroll] = screen.root!.queryAll((node) => Boolean(node.props.refreshControl));
      (scroll!.props.refreshControl as { props: { onRefresh: () => void } }).props.onRefresh();
    });

  it('refreshes the saved trip', async () => {
    mockState.messages = [sent('a')];
    await renderWithTheme(draw);
    await pull();
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('says so offline, and asks for nothing', async () => {
    mockState.online = false;
    mockState.messages = [sent('a')];
    await renderWithTheme(draw);
    await pull();
    expect(mockRefresh).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith('Offline. Showing what is saved on this phone.', 'saved');
  });
});

describe('sentTime', () => {
  it('names today and yesterday, then the date', () => {
    const now = new Date(2026, 10, 6, 23, 0).getTime();
    expect(sentTime(new Date(2026, 10, 6, 0, 5).getTime(), now)).toBe('Today 00:05');
    expect(sentTime(new Date(2026, 10, 5, 23, 59).getTime(), now)).toBe('Yesterday 23:59');
    expect(sentTime(new Date(2026, 10, 4, 8, 15).getTime(), now)).toBe('Wed 4 Nov, 08:15');
  });
});
