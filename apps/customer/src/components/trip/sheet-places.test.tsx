import type { TripDetail } from '@citius/backend/customer';
import { createMemoryStore, LiveStore } from '@citius/data';
import { fireEvent, screen } from '@testing-library/react-native';

import { seedDetail, seedTrips } from '@/specimens/seed';
import { darkTheme, lightColoursDrawn, renderWithTheme } from '@/test/render';

import { TripSheet } from './sheet';

const mockApp: { live: LiveStore } = { live: new LiveStore(createMemoryStore()) };
const mockPush = jest.fn();

jest.mock('@/lib/clients', () => ({ clients: null }));
jest.mock('convex/react', () => ({ useMutation: () => jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/components/family-card', () => ({ FamilyCard: () => null }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ gate: { kind: 'signedIn' }, live: true, offline: false, online: true }) }));
jest.mock('@/lib/app-store', () => {
  const { useLiveValue } = jest.requireActual('@citius/data');
  return { useAppStore: () => mockApp, useStoredValue: (key: string | null, initial: unknown) => useLiveValue(mockApp.live, key, initial) };
});
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => new Date(2026, 11, 11).getTime() }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});

const TODAY = new Date(2026, 11, 11).getTime();
type Change = (detail: TripDetail) => TripDetail;
const show = (id: string, change: Change = (detail) => detail, theme?: typeof darkTheme) =>
  renderWithTheme(<TripSheet detail={change(seedDetail(id, TODAY)!)} live now={TODAY} offline={false} savedAt={null} tripId={id} />, theme);

/** What of these is on the page, from the top down. */
const PARTS = ['Up next', 'How was Japan?', 'Before you go', 'Still to do', 'Day-by-day plan', 'About Japan', 'Who to call', 'Updates', 'Documents'];
function parts() {
  const page = JSON.stringify(screen.toJSON());
  return PARTS.map((words) => ({ at: page.indexOf(`["${words}"]`), words }))
    .filter(({ at }) => at >= 0)
    .toSorted((one, other) => one.at - other.at)
    .map(({ words }) => words);
}

describe("the trip page's later parts", () => {
  beforeEach(() => {
    mockApp.live = new LiveStore(createMemoryStore());
    mockPush.mockClear();
  });

  it('stand in their order before the trip, with the documents left to the checklist', async () => {
    await show('seed-parts');
    expect(parts()).toEqual(['Up next', 'Before you go', 'Day-by-day plan', 'About Japan', 'Who to call', 'Updates']);
    expect(screen.getByText('6 of 13 ready')).toBeOnTheScreen();
  });

  describe('once the trip has begun', () => {
    const begun: Change = (detail) => ({ ...detail, trip: { ...detail.trip, phase: 'ongoing' } });
    const all = (state: 'done' | 'todo', kind?: string): Change => (detail) => ({ ...detail, checklist: detail.checklist!.map((row) => (!kind || row.kind === kind ? { ...row, state } : row)) });

    it('has no list with nothing open, and the documents stand on the page', async () => {
      await show('seed-parts', (detail) => all('done')(begun(detail)));
      expect(parts()).toEqual(expect.arrayContaining(['Documents']));
      expect(parts()).not.toEqual(expect.arrayContaining(['Before you go']));
      expect(parts()).not.toEqual(expect.arrayContaining(['Still to do']));
    });

    it('keeps what is open under words that are true then', async () => {
      await show('seed-parts', begun);
      expect(parts()).toEqual(expect.arrayContaining(['Still to do']));
      expect(parts()).not.toEqual(expect.arrayContaining(['Before you go']));
      expect(parts()).not.toEqual(expect.arrayContaining(['Documents']));
    });

    it('names what only Citius can close', async () => {
      await show('seed-parts', (detail) => {
        const [first, ...rest] = all('done')(begun(detail)).checklist!;
        return { ...begun(detail), checklist: [{ ...first!, dueDate: null, kind: 'citius', state: 'todo', title: 'Travel insurance' }, ...rest] };
      });
      expect(screen.getByText('Still to do')).toBeOnTheScreen();
      expect(screen.getByText('Citius checks these')).toBeOnTheScreen();
      expect(screen.getByText(/^Travel insurance/)).toBeOnTheScreen();
      expect(screen.queryByText(/Nothing to do now/)).toBeNull();
    });

    it('stays while the page is open when its last row is ticked, so the tick can be taken back', async () => {
      await show('seed-parts', (detail) => {
        const done = all('done')(begun(detail));
        const own = done.checklist!.findIndex((row) => row.kind === 'traveller');
        return { ...done, checklist: done.checklist!.map((row, index) => (index === own ? { ...row, state: 'todo' } : row)) };
      });
      await fireEvent.press(screen.getByRole('checkbox'));
      expect(await screen.findByText(/^(\d+) of \1 ready$/)).toBeOnTheScreen();
      expect(screen.getByText('Still to do')).toBeOnTheScreen();
    });
  });

  it("ask how it was in Up next's place once the trip is over", async () => {
    await show('seed-parts-over');
    expect(parts()).toEqual(['How was Japan?', 'Day-by-day plan', 'About Japan', 'Who to call', 'Updates']);
  });

  it('leave the page of an older server as it was, documents included', async () => {
    const before = await show('seed-partsNone');
    expect(parts()).toEqual(['Up next', 'Day-by-day plan', 'Who to call', 'Updates', 'Documents']);
    await before.unmount();
    await show('seed-partsNone-over');
    expect(parts()).toEqual(['Day-by-day plan', 'Who to call', 'Updates', 'Documents']);
  });

  it('keep the documents of a trip whose list has nothing for this traveller', async () => {
    await show('seed-parts', (detail) => ({ ...detail, checklist: [] }));
    expect(parts()).toEqual(['Up next', 'Day-by-day plan', 'About Japan', 'Who to call', 'Updates', 'Documents']);
  });

  // Pushed over the trip, never in its place: coming back finds the page, and its scroll, as it was left.
  it('open their screens over the trip', async () => {
    const before = await show('seed-parts');
    // The checklist's own; the updates have one too, further down.
    await fireEvent.press(screen.getAllByRole('button', { name: 'See all' })[0]!);
    await fireEvent.press(screen.getByTestId('about-place'));
    await before.unmount();
    await show('seed-parts-over');
    await fireEvent.press(screen.getByRole('button', { name: /^How was Japan\?/ }));
    expect(mockPush.mock.calls.map(([to]) => to)).toEqual([
      { params: { id: 'seed-parts' }, pathname: '/trip/[id]/checklist' },
      { params: { id: 'seed-parts' }, pathname: '/trip/[id]/about' },
      { params: { id: 'seed-parts-over' }, pathname: '/trip/[id]/feedback' },
    ]);
  });

  it('draw from the dark colours alone at night', async () => {
    const before = await show('seed-parts', undefined, darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
    await before.unmount();
    await show('seed-parts-over', undefined, darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
  });

  it('are in the example trips of their own seeds, one to come and one over', () => {
    const of = (seed: 'parts' | 'partsNone') =>
      seedTrips(seed, TODAY)!.map(({ phase, tripId }) => {
        const { checklist, destinationInfo, feedback } = seedDetail(tripId, TODAY)!;
        return [phase, Boolean(checklist?.length), Boolean(destinationInfo), Boolean(feedback) || phase !== 'past'];
      });
    expect(of('parts')).toEqual([['upcoming', true, true, true], ['past', true, true, true]]);
    expect(of('partsNone')).toEqual([['upcoming', false, false, true], ['past', false, false, false]]);
  });
});
