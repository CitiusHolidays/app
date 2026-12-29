import { act, screen } from '@testing-library/react-native';
import { Profiler } from 'react';

import StaffTabs from '@/app/(app)/_layout';
import type * as Headcount from '@/features/headcount/headcount';
import { batches, commandCenter, jobCard, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack } from '@/features/trip-pack/trip-pack';
import { renderWithTheme } from '@/test/render';

/** 6 Nov 2026, 06:00, a day of the fixtures' trip. */
const START = new Date(2026, 10, 6, 6, 0).getTime();
const MINUTE = 60_000;
const itinerarySummary = 'Day 2 (2026-11-06): 07:30 coaches leave for Ubud, 16:00 bazaar walk.';
const mockPack = {
  ...buildTripPack({ batches, commandCenter: { ...commandCenter, proposal: { itinerarySummary, proposalCode: 'P' } }, complete: true, savedAt: START, tourManagers, travellers }),
  // Both coaches travel every day of the trip.
  batches: batches.map(({ batchReference, id }) => ({ id, label: batchReference })),
};
const mockTrips = { pack: mockPack, selected: jobCard };
const mockState = jest.requireActual<typeof Headcount>('@/features/headcount/headcount').startHeadcount(jobCard.id, START);

jest.mock('./accessory-metrics', () => ({ ...jest.requireActual('./accessory-metrics'), NATIVE_ACCESSORY: true }));
jest.mock('./trips-context', () => ({ useTrips: () => mockTrips }));
jest.mock('@/components/covered-screen', () => ({ CoveredScreen: ({ children }: { children: unknown }) => children }));
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: true }) }));
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => ({ items: [] }) }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));
jest.mock('@/features/headcount/use-headcount', () => ({ useHeadcount: () => ({ loaded: true, state: mockState }) }));
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));
jest.mock('expo-router', () => ({ router: {}, usePathname: () => '/inbox' }));
jest.mock('expo-router/native-tabs', () => {
  const Pass = ({ children }: { children?: unknown }) => children ?? null;
  const Nothing = () => null;
  return {
    NativeTabs: Object.assign(Pass, {
      BottomAccessory: Object.assign(Pass, { usePlacement: () => 'regular' }),
      Trigger: Object.assign(Nothing, { Icon: Nothing, Label: Nothing }),
    }),
  };
});

afterEach(() => {
  jest.useRealTimers();
});

it('redraws neither the tabs nor the bar for a minute that changes no word, and does when one changes', async () => {
  jest.useFakeTimers({ now: START });
  const drawn = jest.fn();
  await renderWithTheme(
    <Profiler id="tabs" onRender={drawn}>
      <StaffTabs />
    </Profiler>
  );
  expect(screen.getByRole('button', { name: /^07:30, Coaches leave for Ubud\. 0\/3 here/ })).toBeOnTheScreen();
  drawn.mockClear();
  for (let minute = 0; minute < 3; minute += 1) await act(async () => void jest.advanceTimersByTime(MINUTE));
  expect(drawn).not.toHaveBeenCalled();
  await act(async () => void jest.advanceTimersByTime(90 * MINUTE));
  expect(screen.getByRole('button', { name: /^16:00, Bazaar walk\. 0\/3 here/ })).toBeOnTheScreen();
  expect(drawn).toHaveBeenCalled();
});
