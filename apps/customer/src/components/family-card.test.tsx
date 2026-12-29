import type { ConsentState, TripDetail } from '@citius/backend/customer';
import { createMemoryStore, LiveStore } from '@citius/data';
import { customerTheme } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Alert, Dimensions, Platform, StyleSheet } from 'react-native';

import { consentRow } from '@/features/trips/consent-row';
import { CONSENT_LIMIT_MS, dropConsentChoices } from '@/features/trips/consent-send';
import { en } from '@/i18n/locales/en';
import { hi } from '@/i18n/locales/hi';
import { darkTheme, lightColoursDrawn, renderWithTheme, themed } from '@/test/render';

import { FamilyCard } from './family-card';

const mockSetConsent = jest.fn();
/** What the server says each child's consent is when the trip is read anew; null while it does not answer. */
let mockReading: { minors: { consent: string; travellerId: string }[] } | null = null;
let mockRead: () => void = () => undefined;
let mockOffline = false;
let mockLanguage: 'en' | 'hi' = 'en';
jest.mock('@citius/core', () => ({
  createAppConvexClient: () => ({
    close: async () => undefined,
    mutation: (_ref: unknown, args: unknown) => mockSetConsent(args),
    setAuth: (_token: unknown, onChange: (signedIn: boolean) => void) => onChange(true),
    subscribeToConnectionState: () => () => undefined,
  }),
}));
jest.mock('@/lib/env', () => ({ publicConfig: { convexUrl: 'https://choices.convex.cloud', ok: true } }));
jest.mock('@/lib/clients', () => ({
  clients: {
    auth: { convex: { token: async () => ({ data: { token: 'parent' } }) } },
    convex: {
      watchQuery: () => ({
        localQueryResult: () => mockReading ?? undefined,
        onUpdate: (listener: () => void) => {
          mockRead = listener;
          return () => undefined;
        },
      }),
    },
  },
}));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ offline: mockOffline }) }));
const mockApp: { live: LiveStore } = { live: new LiveStore(createMemoryStore()) };
jest.mock('@/lib/app-store', () => ({ useAppStore: () => mockApp }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/i18n/i18n', () => {
  const words = { en: jest.requireActual('@/i18n/locales/en').en, hi: jest.requireActual('@/i18n/locales/hi').hi };
  const t = (key: string, vars: Record<string, string> = {}) =>
    (words[mockLanguage][key] as string).replace(/\{(\w+)\}/g, (_match: string, name: string) => vars[name] ?? '');
  return { useI18n: () => ({ t }) };
});

const detail = {
  minors: [
    { consent: 'none', fullName: 'Ravi Testguest', travellerId: 'ravi' },
    { consent: 'none', fullName: 'Meera Testguest', travellerId: 'meera' },
  ],
} as unknown as TripDetail;

/** The trip with Ravi's consent as the server now has it. */
const raviIs = (consent: ConsentState) => ({ ...detail, minors: detail.minors.map((minor) => (minor.travellerId === 'ravi' ? { ...minor, consent } : minor)) });
/** The app's own connection answers with the trip as it is on the server. */
const serverSays = (consent: ConsentState) =>
  act(async () => {
    mockReading = raviIs(consent);
    mockRead();
  });
const redraw = (trip = detail) => screen.rerender(themed(<FamilyCard detail={trip} live tripId="trip-1" />));
const offline = async (now: boolean) => {
  mockOffline = now;
  await redraw();
};

/** Each request waits until the test answers it. */
function deferred() {
  const answers: { reject: (error: Error) => void; resolve: () => void }[] = [];
  mockSetConsent.mockImplementation(() => new Promise<void>((resolve, reject) => answers.push({ reject, resolve })));
  return answers;
}

const buttons = () => screen.getAllByRole('button', { name: 'Give consent' });
const states = () => buttons().map((button) => button.props.accessibilityState);
const OFF = { busy: false, disabled: true };
const ON = { busy: false, disabled: false };
const BUSY = { busy: true, disabled: true };
const OFFLINE_LINE = 'You’re offline. Connect to the internet to give or withdraw consent.';
const FAILED = 'Your consent could not be saved. Try again.';
const NOT_WITHDRAWN = 'Your consent could not be withdrawn. Try again.';

describe('family card', () => {
  beforeEach(() => {
    dropConsentChoices();
    mockApp.live = new LiveStore(createMemoryStore());
    mockLanguage = 'en';
    mockOffline = false;
    mockReading = null;
    mockSetConsent.mockReset();
    // Confirms each alert with its action, as the traveller would.
    jest.spyOn(Alert, 'alert').mockClear().mockImplementation((_title, _body, actions) => actions?.[1]?.onPress?.());
  });

  it('puts the state under the name at a large text size, so the name keeps the full line, never one letter per line (C-M6)', async () => {
    const parentStyle = () => StyleSheet.flatten(screen.getByText('Ravi Testguest').parent?.props.style) as { flexDirection?: string };
    const window = Dimensions.get('window');
    const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    try {
      await textSize(1);
      await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
      expect(parentStyle().flexDirection).toBe('row');
      // iOS AX2 is about 1.9; Android's largest font scale is 2.0.
      await textSize(1.9);
      expect(parentStyle().flexDirection).toBeUndefined();
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it('keeps each child spinning until the consent for that child is saved', async () => {
    const answers = deferred();
    await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
    await fireEvent.press(buttons()[0]!);
    await fireEvent.press(buttons()[1]!);
    expect(buttons().map((button) => button.props.accessibilityState.busy)).toEqual([true, true]);
    await act(async () => answers[0]!.resolve());
    // Saved, but the card's own trip still says otherwise until it is read anew.
    expect(buttons().map((button) => button.props.accessibilityState.busy)).toEqual([true, true]);
    await serverSays('granted');
    expect(buttons().map((button) => button.props.accessibilityState.busy)).toEqual([false, true]);
  });

  it('keeps a failure in view while another child is saved', async () => {
    const answers = deferred();
    await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
    await fireEvent.press(buttons()[0]!);
    await act(async () => answers[0]!.reject(new Error('offline')));
    expect(screen.getByText('Your consent could not be saved. Try again.')).toBeOnTheScreen();
    await fireEvent.press(buttons()[1]!);
    await act(async () => answers[1]!.resolve());
    expect(screen.getByText('Your consent could not be saved. Try again.')).toBeOnTheScreen();
    expect(mockSetConsent).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'granted', minorTravellerId: 'meera', tripId: 'trip-1' }));
  });

  it('clears the failure for a child once a retry goes through', async () => {
    const answers = deferred();
    await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
    await fireEvent.press(buttons()[0]!);
    await act(async () => answers[0]!.reject(new Error('offline')));
    await fireEvent.press(buttons()[0]!);
    await act(async () => answers[1]!.resolve());
    expect(screen.queryByText('Your consent could not be saved. Try again.')).toBeNull();
  });

  it('offline, takes no consent and says so once, until the phone is online again', async () => {
    mockOffline = true;
    await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
    expect(screen.getAllByText(OFFLINE_LINE)).toHaveLength(1);
    expect(states()).toEqual([OFF, OFF]);
    await fireEvent.press(buttons()[0]!);
    expect(Alert.alert).not.toHaveBeenCalled();

    await offline(false);
    expect(screen.queryByText(OFFLINE_LINE)).toBeNull();
    expect(states()).toEqual([ON, ON]);
    deferred();
    await fireEvent.press(buttons()[0]!);
    expect(mockSetConsent).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the network dropped', () => offline(true)],
    ['the traveller was signed out', () => screen.unmount()],
  ])('sends nothing for a yes tapped in a question still open after %s', async (_name, happens) => {
    let yes: (() => void) | undefined;
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, actions) => (yes = actions?.[1]?.onPress as () => void));
    await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
    await fireEvent.press(buttons()[0]!);
    await happens();
    await act(async () => yes!());
    expect(mockSetConsent).not.toHaveBeenCalled();
    // Nothing waits for the network to come back either.
    mockOffline = false;
    await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
    expect(mockSetConsent).not.toHaveBeenCalled();
  });

  it('shows a choice cut off by the network as on its way, never as one that will be sent', async () => {
    deferred();
    await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
    await fireEvent.press(buttons()[0]!);
    await offline(true);
    expect(states()).toEqual([{ busy: true, disabled: true }, OFF]);
    expect(screen.getAllByText(OFFLINE_LINE)).toHaveLength(1);
    expect(screen.queryByText(/will send/i)).toBeNull();
  });

  it('says a withdrawal failed in its own words', async () => {
    const answers = deferred();
    await renderWithTheme(<FamilyCard detail={raviIs('granted')} live tripId="trip-1" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw consent' }));
    await act(async () => answers[0]!.reject(new Error('refused')));
    expect(screen.getByText('Your consent could not be withdrawn. Try again.')).toBeOnTheScreen();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  describe('with no answer to a choice that was sent', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());
    const GIVE = { action: 'granted', before: 'none', button: 'Give consent', failed: FAILED, opposite: 'Withdraw consent' } as const;
    const WITHDRAW = { action: 'withdrawn', before: 'granted', button: 'Withdraw consent', failed: NOT_WITHDRAWN, opposite: 'Give consent' } as const;
    /** Ravi's button comes first. */
    const ravi = (name: string) => screen.getAllByRole('button', { name })[0]!.props.accessibilityState;
    const unanswered = async ({ before, button }: typeof GIVE | typeof WITHDRAW) => {
      deferred();
      await renderWithTheme(<FamilyCard detail={raviIs(before)} live tripId="trip-1" />);
      await fireEvent.press(screen.getAllByRole('button', { name: button })[0]!);
      await act(async () => jest.advanceTimersByTime(CONSENT_LIMIT_MS));
      expect(mockSetConsent).toHaveBeenCalledTimes(1);
    };

    it.each([GIVE, WITHDRAW])('shows it as on its way and takes no second one until the trip was read anew ($action)', async (choice) => {
      await unanswered(choice);
      await act(async () => jest.advanceTimersByTime(5 * 60_000));
      expect(ravi(choice.button)).toEqual(BUSY);
      expect(screen.queryByText(/could not/)).toBeNull();
      await fireEvent.press(screen.getAllByRole('button', { name: choice.button })[0]!);
      expect(mockSetConsent).toHaveBeenCalledTimes(1);
    });

    it.each([GIVE, WITHDRAW])('says it failed, in its own words, once the trip shows that the server does not hold it ($action)', async (choice) => {
      await unanswered(choice);
      expect(screen.queryByText(choice.failed)).toBeNull();
      await serverSays(choice.before);
      expect(screen.getAllByText(/could not/)).toHaveLength(1);
      expect(screen.getByText(choice.failed)).toBeOnTheScreen();
      expect(ravi(choice.button)).toEqual(ON);
    });

    it.each([GIVE, WITHDRAW])('never says it failed when the trip shows that the server holds it ($action)', async (choice) => {
      await unanswered(choice);
      expect(screen.queryByText(/could not/)).toBeNull();
      await serverSays(choice.action);
      expect(screen.queryByText(/could not/)).toBeNull();
      await redraw(raviIs(choice.action));
      expect(screen.queryByText(/could not/)).toBeNull();
      expect(ravi(choice.opposite)).toEqual(ON);
    });

    it('shows it as on its way beside the offline line while the phone is offline', async () => {
      await unanswered(GIVE);
      await offline(true);
      expect(states()).toEqual([BUSY, OFF]);
      expect(screen.getAllByText(OFFLINE_LINE)).toHaveLength(1);
      expect(screen.queryByText(FAILED)).toBeNull();
    });

    it('drops the failure when the server turns out to hold the choice after all', async () => {
      await unanswered(GIVE);
      await serverSays('none');
      expect(screen.getByText(FAILED)).toBeOnTheScreen();
      await redraw(raviIs('granted'));
      expect(screen.queryByText(FAILED)).toBeNull();
      expect(ravi('Withdraw consent')).toEqual(ON);
      // Withdrawn elsewhere later on: the old failure does not come back.
      await redraw(raviIs('withdrawn'));
      expect(screen.queryByText(FAILED)).toBeNull();
    });
  });

  it.each([
    ['ios', 1],
    ['android', 0],
  ] as const)('tells a screen reader once that the network dropped: on %s, %i spoken by the app', async (os, spoken) => {
    const system = jest.replaceProperty(Platform, 'OS', os);
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
    try {
      await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
      expect(say).not.toHaveBeenCalled();
      await offline(true);
      await redraw();
      expect(say.mock.calls).toEqual(Array.from({ length: spoken }, () => [OFFLINE_LINE]));
      // Android speaks the live region itself.
      expect(screen.getByText(OFFLINE_LINE).parent?.props.accessibilityLiveRegion).toBe('polite');
      await offline(false);
      expect(say).toHaveBeenCalledTimes(spoken);
    } finally {
      system.restore();
      say.mockRestore();
    }
  });

  it('keeps a choice on its way in view when the trip page is left and opened again', async () => {
    deferred();
    await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
    await fireEvent.press(buttons()[0]!);
    await screen.unmount();
    await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />);
    expect(states()).toEqual([{ busy: true, disabled: true }, ON]);
  });

  it.each(['en', 'hi'] as const)('lets the offline line wrap in full in the dark at the largest text (%s)', async (language) => {
    mockLanguage = language;
    mockOffline = true;
    const window = Dimensions.get('window');
    const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    try {
      await textSize(3.1);
      await renderWithTheme(<FamilyCard detail={detail} live tripId="trip-1" />, darkTheme);
      const line = screen.getByText({ en, hi }[language]['trip.consentOffline']!);
      expect(line.props.numberOfLines).toBeUndefined();
      expect(line.props.maxFontSizeMultiplier).toBeUndefined();
      expect(StyleSheet.flatten(line.props.style)).toMatchObject({ flex: 1 });
      expect(StyleSheet.flatten(line.props.style)).not.toHaveProperty('height');
      expect(lightColoursDrawn()).toEqual([]);
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it.each([['light', customerTheme], ['dark', darkTheme]])('draws the offline line at 4.5:1 or more on its card in the %s', (_name, theme) => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [bright, dim] = [light(theme.color.now), light(theme.color.raised)].sort((a, b) => b - a) as [number, number];
    expect((bright + 0.05) / (dim + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('a child\'s consent row', () => {
  it('shows what became of a choice, unless the server already holds it', () => {
    expect(consentRow(undefined, 'none')).toBe('idle');
    for (const kind of ['sending', 'failed', 'unanswered'] as const) {
      expect(consentRow({ action: 'granted', kind }, 'none')).toBe(kind);
      expect(consentRow({ action: 'granted', kind }, 'granted')).toBe('idle');
    }
  });
});
