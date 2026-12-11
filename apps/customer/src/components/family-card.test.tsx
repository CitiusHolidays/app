import type { TripDetail } from '@citius/backend/customer';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert, Dimensions, StyleSheet } from 'react-native';

import { consentRow } from '@/features/trips/consent-row';
import { darkTheme, lightColoursDrawn, renderWithTheme, themed } from '@/test/render';

import { FamilyCard } from './family-card';

const mockSetConsent = jest.fn();
jest.mock('convex/react', () => ({ useMutation: () => mockSetConsent }));
let mockOffline = false;
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ offline: mockOffline }) }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  const t = (key: string, vars: Record<string, string> = {}) =>
    (en[key] as string).replace(/\{(\w+)\}/g, (_match: string, name: string) => vars[name] ?? '');
  return { useI18n: () => ({ t }) };
});

const detail = {
  minors: [
    { consent: 'none', fullName: 'Ravi Testguest', travellerId: 'ravi' },
    { consent: 'none', fullName: 'Meera Testguest', travellerId: 'meera' },
  ],
} as unknown as TripDetail;

/** Each request waits until the test answers it. */
function deferred() {
  const answers: { reject: (error: Error) => void; resolve: () => void }[] = [];
  mockSetConsent.mockImplementation(() => new Promise<void>((resolve, reject) => answers.push({ reject, resolve })));
  return answers;
}

const buttons = () => screen.getAllByRole('button', { name: 'Give consent' });

describe('family card', () => {
  beforeEach(() => {
    mockOffline = false;
    mockSetConsent.mockReset();
    // Confirms each alert with its action, as the traveller would.
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, actions) => actions?.[1]?.onPress?.());
  });

  it('puts the state under the name at a large text size, so the name keeps the full line, never one letter per line (C-M6)', async () => {
    const parentStyle = () => StyleSheet.flatten(screen.getByText('Ravi Testguest').parent?.props.style) as { flexDirection?: string };
    const window = Dimensions.get('window');
    const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    try {
      await textSize(1);
      await renderWithTheme(<FamilyCard detail={detail} tripId="trip-1" />);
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
    await renderWithTheme(<FamilyCard detail={detail} tripId="trip-1" />);
    await fireEvent.press(buttons()[0]!);
    await fireEvent.press(buttons()[1]!);
    expect(buttons().map((button) => button.props.accessibilityState.busy)).toEqual([true, true]);
    await act(async () => answers[0]!.resolve());
    expect(buttons().map((button) => button.props.accessibilityState.busy)).toEqual([false, true]);
  });

  it('keeps a failure in view while another child is saved', async () => {
    const answers = deferred();
    await renderWithTheme(<FamilyCard detail={detail} tripId="trip-1" />);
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
    await renderWithTheme(<FamilyCard detail={detail} tripId="trip-1" />);
    await fireEvent.press(buttons()[0]!);
    await act(async () => answers[0]!.reject(new Error('offline')));
    await fireEvent.press(buttons()[0]!);
    await act(async () => answers[1]!.resolve());
    expect(screen.queryByText('Your consent could not be saved. Try again.')).toBeNull();
  });

  it('offline, says the consent will go when the phone is online instead of spinning, then sends it', async () => {
    const answers = deferred();
    mockOffline = true;
    await renderWithTheme(<FamilyCard detail={detail} tripId="trip-1" />);
    await fireEvent.press(buttons()[0]!);
    // Convex holds the call until the phone is back online.
    expect(mockSetConsent).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Will send when you're online.")).toBeOnTheScreen();
    expect(buttons()[0]!.props.accessibilityState).toEqual({ busy: false, disabled: true });
    expect(buttons()[1]!.props.accessibilityState).toEqual({ busy: false, disabled: false });

    // Back online, the held call goes out: the note gives way to the spinner.
    mockOffline = false;
    await screen.rerender(themed(<FamilyCard detail={detail} tripId="trip-1" />));
    expect(screen.queryByText("Will send when you're online.")).toBeNull();
    expect(buttons()[0]!.props.accessibilityState.busy).toBe(true);

    // The server answers: the row is at rest again.
    await act(async () => answers[0]!.resolve());
    expect(buttons()[0]!.props.accessibilityState).toEqual({ busy: false, disabled: false });
    expect(screen.queryByText("Will send when you're online.")).toBeNull();
  });

  it('draws from the dark tokens alone in the dark, the offline note included', async () => {
    deferred();
    mockOffline = true;
    await renderWithTheme(<FamilyCard detail={detail} tripId="trip-1" />, darkTheme);
    await fireEvent.press(buttons()[0]!);
    expect(screen.getByText("Will send when you're online.")).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
  });
});

describe('a child\'s consent row', () => {
  it('waits calmly offline, spins only while the change is really out, and keeps a failure', () => {
    expect(consentRow(undefined, true)).toBe('idle');
    expect(consentRow({ kind: 'saving' }, true)).toBe('queued');
    expect(consentRow({ kind: 'saving' }, false)).toBe('sending');
    expect(consentRow({ kind: 'failed' }, true)).toBe('failed');
  });
});
