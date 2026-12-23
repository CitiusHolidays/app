import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from 'react-native';

import SignIn from '@/app/sign-in';
import { resetLaunchForTests } from '@/lib/launch';
import { contrast, laidOver } from '@/test/contrast';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme } from '@/test/render';
import { connectThemes } from '@/lib/theme';

const mockSignInEmail = jest.fn();
jest.mock('@/lib/clients', () => ({
  clients: { auth: { signIn: { email: (...args: unknown[]) => mockSignInEmail(...args) } } },
}));

/** The border colour of the field box around the input labelled `label`. */
function borderOf(label: string) {
  let node = screen.getByLabelText(label).parent;
  while (node && !(node.props.style && 'borderColor' in node.props.style)) node = node.parent;
  return node?.props.style.borderColor as string | undefined;
}

jest.mock('expo-splash-screen', () => ({ hideAsync: jest.fn(async () => undefined), preventAutoHideAsync: jest.fn(async () => undefined), setOptions: jest.fn() }));
const SplashScreen = jest.requireMock<{ hideAsync: jest.Mock }>('expo-splash-screen');

type JsonNode = { children?: JsonNode[] | null; props: Record<string, unknown>; type: string } | string | null;

/** Every drawn element that reports when its image is on screen. */
function imagesReporting() {
  const found: { props: Record<string, unknown> }[] = [];
  const walk = (node: JsonNode | JsonNode[]) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node === 'string') return;
    if (typeof node.props.onDisplay === 'function') found.push(node);
    node.children?.forEach(walk);
  };
  walk(screen.toJSON() as JsonNode | JsonNode[]);
  return found;
}

/** The opacity of the nearest view at or above the node with `text`. */
function opacityAbove(text: string) {
  let node = screen.getByText(text).parent;
  while (node) {
    const style = StyleSheet.flatten(node.props.style) as { opacity?: number } | undefined;
    if (style?.opacity !== undefined) return style.opacity;
    node = node.parent;
  }
  return undefined;
}

describe('sign-in screen', () => {
  beforeEach(() => {
    mockSignInEmail.mockReset();
    SplashScreen.hideAsync.mockClear();
    // Every test starts as a cold start, the splash up, whatever ran before it.
    resetLaunchForTests();
  });

  it('on a cold start, takes the splash away once its photo is drawn and only then plays its entrance (S6, CH4)', async () => {
    jest.useFakeTimers();
    try {
      await renderWithTheme(<SignIn />);
      // Mounted under the splash: nothing has asked it to go, and the entrance is held.
      expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
      expect(opacityAbove('Citius Connect')).toBe(0);
      expect(opacityAbove('Welcome back')).toBe(0);
      const [photo] = imagesReporting();
      await act(async () => (photo?.props.onDisplay as () => void)());
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
      // Once the splash's 150 ms fade is over, the mark and the form come in.
      await act(async () => jest.advanceTimersByTime(150));
      // (The stand-in Reanimated draws an animated style when the screen renders: type to render.)
      await fireEvent.changeText(screen.getByLabelText('Work email'), 't');
      expect(opacityAbove('Citius Connect')).toBe(1);
      expect(opacityAbove('Welcome back')).toBe(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('on a cold start, takes the splash away at once when its photo fails to load, not after the 500 ms limit', async () => {
    jest.useFakeTimers();
    try {
      await renderWithTheme(<SignIn />);
      expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
      const [photo] = imagesReporting();
      // No time passes: the failure itself lets the sign-in show, on its ground colour.
      await act(async () => (photo?.props.onError as (event: object) => void)({ nativeEvent: { error: 'unreadable' } }));
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('asks for both fields before calling the server', async () => {
    await renderWithTheme(<SignIn />);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your work email and password.')).toBeOnTheScreen();
    expect(mockSignInEmail).not.toHaveBeenCalled();
  });

  it('signs in with the trimmed email and offers no sign-up', async () => {
    mockSignInEmail.mockResolvedValue({ error: null });
    await renderWithTheme(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Work email'), '  tm.one@example.test ');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'synthetic-password');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(mockSignInEmail).toHaveBeenCalledWith({ email: 'tm.one@example.test', password: 'synthetic-password' });
    expect(screen.queryByText(/sign up|create account/i)).not.toBeOnTheScreen();
  });

  it('says plainly when the credentials do not match', async () => {
    mockSignInEmail.mockResolvedValue({ error: { status: 401 } });
    await renderWithTheme(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Work email'), 'tm.one@example.test');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('That email and password do not match a Citius account.')).toBeOnTheScreen();
  });

  it('draws the refused fields with a danger border until each one is edited (I21)', async () => {
    mockSignInEmail.mockResolvedValue({ error: { status: 401 } });
    await renderWithTheme(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Work email'), 'tm.one@example.test');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
    expect(borderOf('Password')).not.toBe(connectThemes.light.color.danger);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('That email and password do not match a Citius account.');
    expect(borderOf('Work email')).toBe(connectThemes.light.color.danger);
    expect(borderOf('Password')).toBe(connectThemes.light.color.danger);
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong2');
    expect(borderOf('Password')).not.toBe(connectThemes.light.color.danger);
    expect(borderOf('Work email')).toBe(connectThemes.light.color.danger);
  });

  it('starts each try with no field flagged: after a refusal, a resend that fails to connect leaves both fields plain (I21)', async () => {
    mockSignInEmail.mockResolvedValueOnce({ error: { status: 401 } });
    await renderWithTheme(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Work email'), 'tm.one@example.test');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('That email and password do not match a Citius account.');
    // Only the password is corrected; the email keeps its flag until the person sends again.
    await fireEvent.changeText(screen.getByLabelText('Password'), 'synthetic-password');
    expect(borderOf('Work email')).toBe(connectThemes.light.color.danger);
    let answer: (value: unknown) => void = () => undefined;
    mockSignInEmail.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    // While it is sent, neither field is marked wrong.
    expect(borderOf('Work email')).not.toBe(connectThemes.light.color.danger);
    expect(borderOf('Password')).not.toBe(connectThemes.light.color.danger);
    await act(async () => answer(Promise.reject(new TypeError('Network request failed'))));
    expect(await screen.findByText('Could not reach Citius. Check your connection and try again.')).toBeOnTheScreen();
    expect(borderOf('Work email')).not.toBe(connectThemes.light.color.danger);
    expect(borderOf('Password')).not.toBe(connectThemes.light.color.danger);
    // A new refusal flags them again.
    mockSignInEmail.mockResolvedValueOnce({ error: { status: 401 } });
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('That email and password do not match a Citius account.');
    expect(borderOf('Work email')).toBe(connectThemes.light.color.danger);
    expect(borderOf('Password')).toBe(connectThemes.light.color.danger);
  });

  it('tells a screen reader which fields were refused', async () => {
    mockSignInEmail.mockResolvedValue({ error: { status: 401 } });
    await renderWithTheme(<SignIn />);
    expect(screen.getByLabelText('Password').props.accessibilityHint).toBeUndefined();
    await fireEvent.changeText(screen.getByLabelText('Work email'), 'tm.one@example.test');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('That email and password do not match a Citius account.');
    expect(screen.getByLabelText('Work email').props.accessibilityHint).toBe('Invalid entry.');
    expect(screen.getByLabelText('Password').props.accessibilityHint).toBe('Invalid entry.');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong2');
    expect(screen.getByLabelText('Password').props.accessibilityHint).toBeUndefined();
  });

  it('flags only the empty field when one is missing', async () => {
    await renderWithTheme(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Work email'), 'tm.one@example.test');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('Enter your work email and password.');
    expect(borderOf('Password')).toBe(connectThemes.light.color.danger);
    expect(borderOf('Work email')).not.toBe(connectThemes.light.color.danger);
  });

  it('reads the error out to VoiceOver on iOS, where live regions do not exist', async () => {
    expect(Platform.OS).toBe('ios');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    mockSignInEmail.mockResolvedValue({ error: { status: 429 } });
    await renderWithTheme(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Work email'), 'tm.one@example.test');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('Too many attempts. Wait a minute, then try again.');
    expect(announce).toHaveBeenCalledWith('Too many attempts. Wait a minute, then try again.');
    announce.mockRestore();
  });

  it('keeps the button busy after a successful sign-in, so a second tap sends nothing', async () => {
    mockSignInEmail.mockResolvedValue({ error: null });
    await renderWithTheme(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Work email'), 'tm.one@example.test');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'synthetic-password');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(mockSignInEmail).toHaveBeenCalledTimes(1);
  });

  it('does not blame the password when the server fails', async () => {
    mockSignInEmail.mockResolvedValue({ error: { status: 500 } });
    await renderWithTheme(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Work email'), 'tm.one@example.test');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'synthetic-password');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Citius could not sign you in just now. Try again in a minute.')).toBeOnTheScreen();
    expect(screen.queryByText('That email and password do not match a Citius account.')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('shades the photo from above its words at large text, which pushes them up onto the bright buildings', async () => {
    const window = Dimensions.get('window');
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 2 }, window: { ...window, fontScale: 2 } }));
    try {
      await renderWithTheme(<SignIn />);
      const [shade] = screen.root!.queryAll((node) => Array.isArray(node.props.colors));
      const white = [255, 255, 255];
      const [, name, line] = (shade!.props.colors as string[]).map((colour) => laidOver(colour, 1, white));
      expect(contrast(name!, white)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(line!, laidOver(connectThemes.light.color.onNavyQuiet, 1, white))).toBeGreaterThanOrEqual(4.5);
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await renderWithTheme(<SignIn />, darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });
});
