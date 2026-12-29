import { screen } from '@testing-library/react-native';

import { AppShell } from '@/components/app-shell';
import { renderWithTheme } from '@/test/render';

const mockGate = { kind: 'signedIn' };
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  const Stack = ({ children }: { children: React.ReactNode }) => children;
  const Screen = ({ name, options }: { name: string; options?: { headerShown?: boolean } }) => <Text>{`${name}${options?.headerShown === false ? ' (own header)' : ''}`}</Text>;
  // As the router does: what is behind a guard that says no is not there.
  const Protected = ({ children, guard }: { children: React.ReactNode; guard: boolean }) => (guard ? children : null);
  return { Stack: Object.assign(Stack, { Protected, Screen }) };
});
jest.mock('@/components/journeys/grown-trip', () => ({ grownTripOptions: () => ({}) }));
jest.mock('@/components/journeys/flight-overlay', () => ({ FlightOverlay: () => null }));
jest.mock('@/components/sign-in-options', () => ({ signInOptions: () => ({}) }));
jest.mock('@/components/launch-curtain', () => ({ useLaunchDone: () => () => undefined, useLaunchShown: () => true }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ gate: mockGate, signingOut: false }) }));
jest.mock('@/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

describe('the checklist’s own route', () => {
  it('is there for a signed-in traveller, with its own header', async () => {
    mockGate.kind = 'signedIn';
    await renderWithTheme(<AppShell />);
    expect(screen.getByText('trip/[id]/checklist (own header)')).toBeTruthy();
  });

  it('is not there for anyone signed out', async () => {
    mockGate.kind = 'signedOut';
    await renderWithTheme(<AppShell />);
    expect(screen.getByText('sign-in')).toBeTruthy();
    expect(screen.queryByText(/checklist/)).toBeNull();
  });
});
