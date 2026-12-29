import { router, Stack } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import { redirectSystemPath } from '@/app/+native-intent';
import SignIn from '@/app/sign-in';
import { themed } from '@/test/render';

/** The email link tapped again while the sign-in page is open, on the real router and with the real request behind it. */

// As in `app-shell.test.tsx`: the router's own helpers would swap in Reanimated's mock, which throws here.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
/** Who the phone tells of a link that comes in while the app runs. */
const mockHearing = new Set<(event: { url: string }) => void>();
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  addEventListener: (_name: string, heard: (event: { url: string }) => void) => {
    mockHearing.add(heard);
    return { remove: () => mockHearing.delete(heard) };
  },
  createURL: (path: string) => `citius://${path}`,
  resolveScheme: () => 'citius',
}));
const mockKeychain = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'unlocked-this-device',
  getItemAsync: async (key: string) => mockKeychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockKeychain.set(key, value),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { HEX: 'hex' },
  digestStringAsync: async (_algorithm: string, value: string) => jest.requireActual('crypto').createHash('sha256').update(value).digest('hex'),
  getRandomBytesAsync: async () => new Uint8Array(32),
}));
const mockVerify = jest.fn();
jest.mock('@/lib/clients', () => ({ clients: { auth: { magicLink: { verify: () => mockVerify() } } } }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/features/session/session', () => ({
  PENDING_INVITE_KEY: 'session:pendingInvite',
  RETURN_TO_KEY: 'session:returnTo',
  SERVER_STALL_MS: 8000,
  useCustomerSession: () => ({ gate: { kind: 'signedOut' } }),
}));
jest.mock('@/lib/app-store', () => ({ useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(), true] }));
jest.mock('@/components/launch-entrance', () => ({ useLaunchEntrance: () => undefined }));
jest.mock('@/components/sign-in-hero', () => ({ SignInHero: () => null }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@citius/core/perf', () => ({ perfMark: jest.fn(), usePerfMark: jest.fn() }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});

/** A link of each test's own: a request that never ends would be shared with the next test. */
let links = 0;
let email = '';
/** The website's own button "Open in the app". */
let button = '';
const UNREACHED = 'Could not reach Citius Holidays. Check your connection and try again.';
const REFUSED = /^This sign-in link has expired, was already used/;
const lost = () => Promise.reject(new TypeError('Network request failed'));
const opens = () => Promise.resolve({ error: null });

const tap = (...links: string[]) =>
  act(async () => {
    for (const url of links) for (const heard of mockHearing) heard({ url });
  });

const PAGES = { '+native-intent': { redirectSystemPath }, _layout: () => themed(<Stack />), index: () => <Text>journeys</Text>, 'sign-in': SignIn };
const start = () => renderRouter(PAGES as never, { initialUrl: '/' });

/** The app as it stands once a link has come in, with the server out of reach. */
async function unreached() {
  mockVerify.mockImplementation(lost);
  await start();
  await tap(email);
  expect(screen.getByText(UNREACHED)).toBeOnTheScreen();
  expect(mockVerify).toHaveBeenCalledTimes(1);
}

beforeEach(() => {
  const token = `abcdefghijklmnopqrstuvwx-${(links += 1)}`;
  email = `https://www.citiusholidays.com/app/sign-in#token=${token}`;
  button = `citius://sign-in?token=${token}`;
  mockKeychain.clear();
  mockVerify.mockReset();
});

describe('the same email link, tapped again', () => {
  it.each([
    ['in the email', () => email],
    ['on the website’s page', () => button],
  ])('tries again while the page could not reach the server, each time: %s', async (_way, which) => {
    await unreached();
    const link = which();
    await tap(link);
    expect(mockVerify).toHaveBeenCalledTimes(2);
    expect(screen.getByText(UNREACHED)).toBeOnTheScreen();
    mockVerify.mockImplementation(opens);
    await tap(link);
    expect(mockVerify).toHaveBeenCalledTimes(3);
    expect(screen.queryByText(UNREACHED)).toBeNull();
  });

  it('makes one request when it arrives twice at once', async () => {
    await unreached();
    mockVerify.mockImplementation(() => new Promise(() => undefined));
    await tap(email, button);
    await tap(email);
    expect(mockVerify).toHaveBeenCalledTimes(2);
  });

  it('is refused without a request once it has signed this phone in and the traveller has signed out', async () => {
    await unreached();
    mockVerify.mockImplementation(opens);
    await tap(email);
    expect(mockVerify).toHaveBeenCalledTimes(2);
    await screen.unmount();
    await start();
    await tap(email);
    expect(screen.getByText(REFUSED)).toBeOnTheScreen();
    await tap(email);
    expect(screen.getByText(REFUSED)).toBeOnTheScreen();
    expect(mockVerify).toHaveBeenCalledTimes(2);
  });

  it('is not asked about again once Citius has refused it', async () => {
    mockVerify.mockResolvedValue({ error: { status: 401 } });
    await start();
    await tap(email);
    expect(screen.getByText(REFUSED)).toBeOnTheScreen();
    await tap(email);
    await tap(button);
    expect(screen.getByText(REFUSED)).toBeOnTheScreen();
    expect(mockVerify).toHaveBeenCalledTimes(1);
  });

  it('is not tried by itself when another page opens over it and closes', async () => {
    await unreached();
    await act(async () => router.push('/'));
    await act(async () => router.back());
    expect(screen.getByText(UNREACHED)).toBeOnTheScreen();
    expect(mockVerify).toHaveBeenCalledTimes(1);
  });
});
