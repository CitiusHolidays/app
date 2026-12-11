import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import Me from '@/app/(tabs)/me';
import { renderWithTheme } from '@/test/render';

import { meCoverHeight } from '@/features/account/me-cover';

let mockTrips: 'trips' | 'empty' | 'loading' = 'trips';
const mockPush = jest.fn();
const mockFocus: (() => (() => void) | void)[] = [];

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
// The cover's photo layer says which photo it was given.
jest.mock('@/components/trip/hero-photo', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    HeroPhoto: ({ fallback, photo }: { fallback?: number; photo: { path: string } | null }) => (
      <Text>{photo ? `photo ${photo.path}` : fallback ? 'citius photo' : 'no photo'}</Text>
    ),
  };
});
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  useFocusEffect: (effect: () => (() => void) | void) => mockFocus.push(effect),
}));
jest.mock('convex/react', () => ({ useQuery: () => ({ email: 'asha@example.com', name: 'Asha' }) }));
jest.mock('@/lib/open-url', () => ({ openUrl: jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});
const mockSignOut = jest.fn();
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ live: true, offline: false, signOut: mockSignOut }) }));
jest.mock('@/features/trips/use-trips', () => {
  const seed = jest.requireActual('@/specimens/seed');
  const now = new Date(2026, 11, 9).getTime();
  return {
    useTrips: () =>
      mockTrips === 'loading' ? { data: undefined, savedAt: null, status: 'loading' } : { data: seed.seedTrips(mockTrips, now), savedAt: null, status: 'live' },
  };
});
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => new Date(2026, 11, 9).getTime() }));

beforeEach(() => {
  mockTrips = 'trips';
  mockPush.mockClear();
  mockFocus.length = 0;
});

describe('Me', () => {
  it("covers the top with the trip under way or next, and the traveller's name and email on it", async () => {
    await renderWithTheme(<Me />);
    expect(screen.getByText('photo /images/destinations/kashmir.webp')).toBeOnTheScreen();
    expect(screen.getByText('Kashmir', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByText('Signed in as asha@example.com')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Me' })).toBeOnTheScreen();
  });

  it('wraps the name and the address whole rather than cutting them ("Signed in as…" at AX5)', async () => {
    await renderWithTheme(<Me />);
    expect(screen.getByText('Signed in as asha@example.com').props.numberOfLines).toBeUndefined();
    expect(screen.getByText('Asha Rao').props.numberOfLines).toBeUndefined();
  });

  it("falls back to Citius's own photo with no trip", async () => {
    mockTrips = 'empty';
    await renderWithTheme(<Me />);
    expect(screen.getByText('citius photo')).toBeOnTheScreen();
    expect(screen.getByText('Hallstatt, Austria', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('shows no photo while the trips are on the way, so the wrong one never flashes first', async () => {
    mockTrips = 'loading';
    await renderWithTheme(<Me />);
    expect(screen.queryByText(/photo/)).toBeNull();
  });

  it('turns the status icons light over the photo while Me is in front', async () => {
    const { usePhotoUnderStatusBar } = jest.requireActual('@/components/journeys/status-bar');
    const { renderHook } = jest.requireActual('@testing-library/react-native');
    await renderWithTheme(<Me />);
    const under = await renderHook(() => usePhotoUnderStatusBar());
    let leave: (() => void) | void;
    await act(async () => {
      leave = mockFocus.at(-1)!();
    });
    expect(under.result.current).toBe(true);
    await act(async () => leave?.());
    expect(under.result.current).toBe(false);
  });

  it('keeps its rows: language, licences, delete account and a confirmed sign-out', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithTheme(<Me />);
    fireEvent.press(screen.getByText('Language'));
    expect(mockPush).toHaveBeenLastCalledWith('/language');
    fireEvent.press(screen.getByText('Licences'));
    expect(mockPush).toHaveBeenLastCalledWith('/licences');
    fireEvent.press(screen.getByText('Delete my account'));
    expect(mockPush).toHaveBeenLastCalledWith('/delete-account');
    expect(screen.getByText('Privacy Policy')).toBeOnTheScreen();
    expect(screen.getByText('Terms of service')).toBeOnTheScreen();
    fireEvent.press(screen.getByText('Sign out'));
    expect(alert).toHaveBeenCalledWith('Sign out of Citius?', expect.any(String), expect.any(Array));
    alert.mockRestore();
  });

  it('keeps the cover under half the screen on a tall phone, and roomy on a short one', () => {
    expect(meCoverHeight(932)).toBeLessThanOrEqual(440);
    expect(meCoverHeight(640)).toBe(340);
  });
});
