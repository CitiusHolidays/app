import { customerTheme } from '@citius/ui';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import Journeys from '@/app/(tabs)/index';
import Me from '@/app/(tabs)/me';
import Updates from '@/app/(tabs)/updates';
import InviteEntry from '@/app/invite-entry';
import LanguageScreen from '@/app/language';
import Licences from '@/app/licences';
import TripScreen from '@/app/trip/[id]/index';
import Plan from '@/app/trip/[id]/plan';
import TripUpdates from '@/app/trip/[id]/updates';
import { ScreenError } from '@/components/error-boundary';
import { SignInHero } from '@/components/sign-in-hero';
import { TodayAccessory } from '@/components/today-accessory';
import { TripUnavailable } from '@/components/trip-states';
import { seedDetail } from '@/specimens/seed';
import type { Seed } from '@/specimens/seeds';
import { darkTheme, lightColoursDrawn, renderWithTheme } from '@/test/render';

/**
 * Dark mode, screen by screen: each one rendered with the dark theme must draw from the dark tokens
 * alone (photos keep their own night, which both themes share). Fake trips stand in for the
 * traveller's own, so every part of a screen is on it: the cover, the rails, the pass, the hero,
 * the sheet, the plan, the tray.
 */

const TODAY = new Date(2026, 11, 9).getTime();
let mockSeed: Seed = 'trips';
let mockTripId = 'seed-kashmir';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({
  Redirect: () => null,
  router: { back: jest.fn(), canGoBack: () => true, navigate: jest.fn(), push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({ id: mockTripId }),
  useNavigation: () => ({ dispatch: () => undefined, getState: () => undefined, addListener: () => () => undefined, removeListener: () => undefined }),
  useIsFocused: () => true,
  usePreventRemove: jest.fn(),
}));
jest.mock('expo-router/native-tabs', () => ({ NativeTabs: { BottomAccessory: { usePlacement: () => 'regular' } } }));
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  GestureStateManager: { activate: jest.fn(), fail: jest.fn() },
  usePanGesture: () => ({}),
}));
jest.mock('convex/react', () => ({
  useMutation: () => jest.fn(async () => undefined),
  useQuery: () => ({ email: 'asha@example.com', fullName: 'Asha Rao' }),
}));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/lib/network', () => ({ useOnline: () => true }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/clients', () => ({ clients: null }));
jest.mock('@/lib/app-store', () => {
  const { createMemoryStore, LiveStore } = jest.requireActual('@citius/data');
  const live = new LiveStore(createMemoryStore());
  return { useAppStore: () => ({ live }), useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(async () => undefined), true] };
});
jest.mock('@/lib/use-pull-refresh', () => ({ usePullRefresh: () => ({ onRefresh: jest.fn(), refreshing: false }) }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/features/session/session', () => ({
  useCustomerSession: () => ({ gate: { kind: 'signedIn', offline: false }, live: true, offline: false, signOut: jest.fn() }),
}));
jest.mock('@/features/trips/use-trips', () => {
  const seed = jest.requireActual('@/specimens/seed');
  const now = new Date(2026, 11, 9).getTime();
  return {
    useTrip: (id: string | undefined) => ({ data: seed.seedDetail(id, now), savedAt: null, status: 'live' }),
    useTrips: () => ({ data: seed.seedTrips('trips', now), savedAt: null, status: 'live' }),
  };
});
jest.mock('@/features/trips/prefetch-cover', () => ({ prefetchCover: jest.fn() }));
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => mockSeed, useStaggerExperiment: () => false, useUpNextMaterial: () => 'glass' }));
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => new Date(2026, 11, 9).getTime() }));

async function dark(element: ReactElement) {
  await renderWithTheme(element, darkTheme);
  return lightColoursDrawn();
}

beforeEach(() => {
  mockSeed = 'trips';
  mockTripId = 'seed-kashmir';
});

describe('the dark check itself', () => {
  it('finds the light colours on a screen drawn in the light theme', async () => {
    await renderWithTheme(<Me />, customerTheme);
    expect(lightColoursDrawn().length).toBeGreaterThan(0);
  });

  it('fails loudly on an empty screen rather than passing', async () => {
    await render(<></>);
    expect(() => lightColoursDrawn()).toThrow(/nothing is drawn/);
  });
});

describe('every customer screen in the dark', () => {
  it.each<[string, Seed]>([
    ['the cover, the rails and the pass', 'trips'],
    ['one trip under way', 'one'],
    ['an invite waiting', 'invite'],
    ['offline, with the saved trips', 'offline'],
    ['no trips yet', 'empty'],
    ['the loading cover', 'loading'],
  ])('Journeys: %s', async (_name, seed) => {
    mockSeed = seed;
    expect(await dark(<Journeys />)).toEqual([]);
  });

  it('Journeys draws the lead rail and the past rail below it, so both are checked', async () => {
    await dark(<Journeys />);
    expect(screen.getByRole('button', { name: /^Kashmir,/ })).toBeOnTheScreen();
    expect(screen.getByText('Past journeys')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Bali,/ })).toBeOnTheScreen();
  });

  it('the trip home: hero, sheet, plan pager, family card and tray', async () => {
    expect(seedDetail(mockTripId, TODAY)?.minors.length).toBeGreaterThan(0);
    expect(await dark(<TripScreen />)).toEqual([]);
    expect(screen.getByRole('button', { name: 'Plan' })).toBeOnTheScreen();
  });

  it('the trip home while its detail is on the way', async () => {
    mockTripId = 'trip-not-seeded';
    expect(await dark(<TripScreen />)).toEqual([]);
  });

  it('the whole plan', async () => {
    expect(await dark(<Plan />)).toEqual([]);
  });

  it("a trip's updates", async () => {
    expect(await dark(<TripUpdates />)).toEqual([]);
  });

  it('the Updates tab', async () => {
    expect(await dark(<Updates />)).toEqual([]);
  });

  it('Me', async () => {
    expect(await dark(<Me />)).toEqual([]);
  });

  it('Language', async () => {
    expect(await dark(<LanguageScreen />)).toEqual([]);
  });

  it('Paste an invite link', async () => {
    expect(await dark(<InviteEntry />)).toEqual([]);
  });

  it('Licences', async () => {
    expect(await dark(<Licences />)).toEqual([]);
  });

  it("sign-in's photograph and its words", async () => {
    expect(await dark(<SignInHero intro="Your trips, in one place." />)).toEqual([]);
  });

  it("today's stop above the tabs", async () => {
    expect(await dark(<TodayAccessory at="at 10:15" cover={null} heading="Kashmir, today" inline="Kashmir · Gulmarg" label="Kashmir, today" line="Gulmarg" onPress={jest.fn()} />)).toEqual([]);
  });

  it('a trip that is not available, and a screen that failed', async () => {
    expect(await dark(<TripUnavailable />)).toEqual([]);
    expect(await dark(<ScreenError error={new Error('boom')} retry={async () => undefined} />)).toEqual([]);
  });
});
