import { customerTheme, ThemeProvider } from '@citius/ui';
import { render, screen } from '@testing-library/react-native';

import { AppShell } from '@/components/app-shell';

let mockGate: { kind: string } = { kind: 'signedIn' };

jest.mock('expo-router', () => {
  const { View } = jest.requireActual('react-native');
  function Stack({ children }: { children: React.ReactNode }) {
    return <View>{children}</View>;
  }
  // The router's own rule: a guard that is off leaves its screens out.
  function Protected({ children, guard }: { children: React.ReactNode; guard: boolean }) {
    return guard ? <View>{children}</View> : null;
  }
  function Screen({ name, options }: { name: string; options: object }) {
    return <View testID={name} {...options} />;
  }
  return { Stack: Object.assign(Stack, { Protected, Screen }) };
});
jest.mock('@citius/core/perf', () => ({ perfMark: jest.fn() }));
jest.mock('@/components/journeys/grown-trip', () => ({ grownTripOptions: () => ({}) }));
jest.mock('@/components/journeys/flight-overlay', () => ({ FlightOverlay: () => null }));
jest.mock('@/components/sign-in-options', () => ({ signInOptions: () => ({}) }));
jest.mock('@/components/launch-curtain', () => ({ useLaunchDone: () => () => undefined, useLaunchShown: () => true }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ gate: mockGate, signingOut: false }) }));
jest.mock('@/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('@/lib/specimen', () => ({ SPECIMEN: false }));

const shell = () =>
  render(
    <ThemeProvider theme={customerTheme}>
      <AppShell />
    </ThemeProvider>
  );

it('opens the feedback form only to someone signed in, without a second header', async () => {
  mockGate = { kind: 'signedIn' };
  await shell();
  expect(screen.getByTestId('trip/[id]/feedback').props.headerShown).toBe(false);
  await screen.unmount();

  mockGate = { kind: 'signedOut' };
  await shell();
  expect(screen.getByTestId('sign-in')).toBeTruthy();
  expect(screen.queryByTestId('trip/[id]/feedback')).toBeNull();
});
