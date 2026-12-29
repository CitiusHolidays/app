import { customerDarkTheme, customerTheme, faceStyle } from '@citius/ui';
import { contrast, over } from '@citius/ui/src/contrast-for-tests';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import SignIn from '@/app/sign-in';
import { darkTheme, lightColoursDrawn, renderWithTheme, themed } from '@/test/render';

import { initialSignIn, signInBody, signInReducer } from './sign-in-flow';

const mockNavigation = { addListener: jest.fn(), getState: () => undefined, removeListener: jest.fn() };
const mockStackScreen = jest.fn((_props: { options: { statusBarStyle: string } }) => null);
jest.mock('expo-router', () => ({
  Redirect: () => null,
  Stack: { Screen: (props: { options: { statusBarStyle: string } }) => mockStackScreen(props) },
  useFocusEffect: () => undefined,
  router: { back: jest.fn(), canGoBack: () => false, dismissTo: jest.fn(), replace: jest.fn(), setParams: jest.fn() },
  useLocalSearchParams: () => ({}),
  useNavigation: () => mockNavigation,
  useRoute: () => ({ key: 'sign-in' }),
}));
jest.mock('@/features/session/session', () => ({
  PENDING_INVITE_KEY: 'session:pendingInvite',
  RETURN_TO_KEY: 'session:returnTo',
  SERVER_STALL_MS: 8000,
  useCustomerSession: () => ({ gate: { kind: 'signedOut' } }),
}));
jest.mock('@/lib/app-store', () => ({ useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(), true] }));
jest.mock('@/features/auth/methods', () => ({
  isEmail: (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim()),
  requestEmailLink: jest.fn(),
  SIGN_IN_METHODS: [
    { available: true, id: 'email' },
    { available: false, id: 'sms' },
  ],
  verifyEmailLink: jest.fn(),
}));
// The sheet as it stands once it has risen in.
jest.mock('@/components/launch-entrance', () => ({ useLaunchEntrance: () => undefined }));
const mockHeroRenders = jest.fn();
jest.mock('@/components/sign-in-hero', () => ({
  SignInHero: () => {
    mockHeroRenders();
    return null;
  },
}));
jest.mock('@citius/ui', () => {
  const { View } = jest.requireActual('react-native');
  return { ...jest.requireActual('@citius/ui'), Pop: View, Rise: View };
});
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  const t = (key: string, vars: Record<string, string> = {}) =>
    (en[key] as string).replace(/\{(\w+)\}/g, (_match: string, name: string) => vars[name] ?? '');
  return { useI18n: () => ({ t }) };
});

const { requestEmailLink } = jest.requireMock<{ requestEmailLink: jest.Mock }>('@/features/auth/methods');
const { haptic } = jest.requireMock<{ haptic: jest.Mock }>('@citius/ui/src/haptics');

describe('sign-in screen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    requestEmailLink.mockReset();
  });
  afterEach(() => jest.useRealTimers());

  async function sendTo(email: string) {
    await fireEvent.changeText(screen.getByLabelText('Email address'), email);
    await fireEvent.press(screen.getByRole('button', { name: 'Email me a sign-in link' }));
  }

  it('says why "Send it again" did not go out, on the "check your email" view', async () => {
    requestEmailLink.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, reason: 'network' });
    await renderWithTheme(<SignIn />);
    await sendTo('asha@example.com');
    expect(screen.getByText('Check your email')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(31_000));
    await fireEvent.press(screen.getByRole('button', { name: 'Send it again' }));
    expect(requestEmailLink).toHaveBeenLastCalledWith('asha@example.com', null);
    expect(screen.getByText('Could not reach Citius Holidays. Check your connection and try again.')).toBeOnTheScreen();
    expect(screen.getByText('Check your email')).toBeOnTheScreen();
  });

  it('draws a method that is coming soon as the kit draws a button that is off, day and night', async () => {
    for (const theme of [customerTheme, darkTheme]) {
      await renderWithTheme(<SignIn />, theme);
      const pill = screen.getByRole('radio', { name: /Coming soon/ });
      expect(StyleSheet.flatten(pill.props.style)).toMatchObject({ backgroundColor: 'transparent', borderColor: theme.color.line });
      const words = pill.queryAll((node) => node.type === 'Text');
      expect(words).toHaveLength(2);
      for (const node of words) expect(StyleSheet.flatten(node.props.style)).toMatchObject({ ...faceStyle(theme.font.regular), color: theme.color.quiet });
    }
  });

  it('refuses a mistyped address with the error haptic and says why, without sending it', async () => {
    haptic.mockClear();
    await renderWithTheme(<SignIn />);
    await sendTo('asha@example');
    expect(haptic).toHaveBeenCalledWith('error');
    expect(requestEmailLink).not.toHaveBeenCalled();
    expect(screen.getByText('That doesn’t look like an email address.')).toBeOnTheScreen();
  });

  it('counts down to "Send it again" each second without re-rendering the rest of the screen', async () => {
    // Sent on a whole second, as the shared clock ticks on whole seconds.
    jest.setSystemTime(Date.UTC(2026, 10, 7, 9, 0, 0));
    requestEmailLink.mockResolvedValueOnce({ ok: true });
    await renderWithTheme(<SignIn />);
    await sendTo('asha@example.com');
    expect(screen.getByRole('button', { name: 'Send again in 30 s' })).toBeDisabled();
    const heroRenders = mockHeroRenders.mock.calls.length;

    await act(async () => jest.advanceTimersByTime(5_000));
    expect(screen.getByRole('button', { name: 'Send again in 25 s' })).toBeDisabled();
    // Only the button read the per-second clock: the screen around it (here, its hero) stayed put.
    expect(mockHeroRenders.mock.calls.length).toBe(heroRenders);

    await act(async () => jest.advanceTimersByTime(25_000));
    expect(screen.getByRole('button', { name: 'Send it again' })).toBeEnabled();
    expect(mockHeroRenders.mock.calls.length).toBe(heroRenders);
  });

  it('starts "Use a different email" on a clean form', async () => {
    requestEmailLink.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, reason: 'rate-limited' });
    await renderWithTheme(<SignIn />);
    await sendTo('asha@example.com');
    await act(async () => jest.advanceTimersByTime(31_000));
    await fireEvent.press(screen.getByRole('button', { name: 'Send it again' }));
    expect(screen.getByText('Too many attempts. Wait a minute, then try again.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Use a different email' }));
    expect(screen.getByLabelText('Email address').props.value).toBe('');
    expect(screen.queryByText('Too many attempts. Wait a minute, then try again.')).toBeNull();
  });

  it('draws the form and "check your email" from the dark tokens alone in the dark', async () => {
    requestEmailLink.mockResolvedValueOnce({ ok: true });
    await renderWithTheme(<SignIn />, darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
    await sendTo('asha@example.com');
    expect(screen.getByText('Check your email')).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
  });
});

describe('sign-in flow', () => {
  it('opens a link before anything else, and holds "signing you in" until the session is live', () => {
    const opened = signInReducer(initialSignIn(true), { link: { kind: 'opened' }, type: 'link' });
    expect(signInBody(initialSignIn(true), false)).toBe('verifying');
    expect(signInBody(opened, false)).toBe('verifying');
    expect(signInBody(opened, true)).toBe('form');
  });

  it('keeps "check your email" while a resend is out, and comes back to it if it fails', () => {
    const sent = signInReducer(initialSignIn(false), { at: 1, to: 'a@b.co', type: 'sent' });
    const resending = signInReducer(sent, { type: 'sending' });
    expect(signInBody(resending, false)).toBe('sent');
    const failed = signInReducer(resending, { problem: 'signIn.network', type: 'send-failed' });
    expect(failed.send).toEqual({ at: 1, kind: 'sent', problem: 'signIn.network', sending: false, to: 'a@b.co' });
  });

  it('clears a problem when the address is edited', () => {
    const refused = signInReducer(initialSignIn(false), { problem: 'signIn.emailInvalid', type: 'refused-input' });
    expect(signInReducer(refused, { type: 'edited' }).send.problem).toBeNull();
  });
});

describe('"Coming soon" beside the way in that is not open yet', () => {
  type Box = { parent: Box | null; props: { style?: unknown } };
  const styleOf = (node: Box) => (StyleSheet.flatten(node.props.style as never) ?? {}) as { backgroundColor?: string; color?: string; opacity?: number };

  it.each([
    ['day', customerTheme],
    ['night', customerDarkTheme],
  ])('reads at 4.5:1 in the colours drawn, by %s', async (_name, theme) => {
    await renderWithTheme(<SignIn />, theme);
    for (const words of ['Coming soon', 'Text message (SMS)']) {
      const text = screen.getByText(words) as unknown as Box;
      let strength = styleOf(text).opacity ?? 1;
      let node = text.parent;
      const opaque = (colour?: string) => colour !== undefined && colour !== 'transparent';
      // The first ground painted behind the words, and any fading on the way to it.
      while (node && !opaque(styleOf(node).backgroundColor)) {
        strength *= styleOf(node).opacity ?? 1;
        node = node.parent;
      }
      const ground = styleOf(node!).backgroundColor!;
      const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(styleOf(text).color!.slice(at, at + 2), 16));
      expect(contrast(over(`rgba(${r}, ${g}, ${b}, ${strength})`, ground), ground)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('what lies behind the clock as sign-in scrolls', () => {
  type Box = { children: (Box | string)[]; props: { onLayout?: unknown; onScroll?: unknown; pointerEvents?: string; style?: unknown } };
  const styleOf = (node: Box) => (StyleSheet.flatten(node.props.style as never) ?? {}) as { backgroundImage?: { colorStops: { color: string }[] }[]; opacity?: number };

  // The suite's stand-in reads only the first and last stops; the band has four.
  beforeEach(() => {
    jest.spyOn(Reanimated, 'interpolate').mockImplementation(((value: number, input: number[], output: number[]) => {
      const next = input.findIndex((stop) => stop > value);
      if (next <= 0) return output.at(next)!;
      return output[next - 1]! + ((value - input[next - 1]!) / (input[next]! - input[next - 1]!)) * (output[next]! - output[next - 1]!);
    }) as never);
  });
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['day', customerTheme, customerTheme.color.paper],
    ['night', customerDarkTheme, customerDarkTheme.color.raised],
  ])("the photo's night from the first points, then the sheet's own ground, by %s", async (_name, theme, sheet) => {
    // A photo 600 tall under a 47 point clock; the sheet laps 28 over it.
    const view = await renderWithTheme(<SignIn />, theme);
    const all = () => {
      const found: Box[] = [];
      const visit = (node: Box | string) => {
        if (typeof node === 'string') return;
        found.push(node);
        node.children.forEach(visit);
      };
      visit(view.root as unknown as Box);
      return found;
    };
    const scroll = () => all().find((node) => node.props.onScroll) as never;
    await fireEvent(all().find((node) => node.props.onLayout && node.children.length === 0) as never, 'layout', { nativeEvent: { layout: { height: 600, width: 390, x: 0, y: 0 } } });
    const behind = async (y: number) => {
      await fireEvent.scroll(scroll(), { nativeEvent: { contentOffset: { x: 0, y } } });
      await view.rerender(themed(<SignIn />, theme));
      const shown = all().filter((node) => styleOf(node).backgroundImage && styleOf(node).opacity === 1);
      return shown.map((node) => styleOf(node).backgroundImage![0]!.colorStops[0]!.color);
    };
    const icons = () => mockStackScreen.mock.calls.at(-1)![0].options.statusBarStyle;
    expect(await behind(0)).toEqual([]);
    expect(await behind(24)).toEqual([theme.color.navy]);
    expect(icons()).toBe('light');
    expect(await behind(900)).toEqual([sheet]);
    expect(icons()).toBe(theme === customerTheme ? 'dark' : 'light');
  });
});
