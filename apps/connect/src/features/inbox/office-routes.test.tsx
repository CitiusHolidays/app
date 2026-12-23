import { screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import RootLayout from '@/app/_layout';
import { renderWithTheme } from '@/test/render';

const passThrough = ({ children }: { children: ReactNode }) => children;
let mockGate: { kind: string } = { kind: 'staff' };

jest.mock('expo-splash-screen', () => ({ hideAsync: async () => undefined, preventAutoHideAsync: async () => undefined, setOptions: () => undefined }));
jest.mock('expo-observe', () => ({ Observe: { configure: () => undefined }, ObserveRoot: { wrap: (root: unknown) => root } }));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: async () => undefined }));
/** A stack that names each route a person can reach: a guard that is false draws none of its own. */
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const Stack = ({ children }: { children: ReactNode }) => children;
  Stack.Screen = function Screen({ name }: { name: string }) {
    return <Text>{name}</Text>;
  };
  Stack.Protected = function Protected({ children, guard }: { children: ReactNode; guard: boolean }) {
    return guard ? children : null;
  };
  return { ErrorBoundary: () => null, Stack };
});
jest.mock('@/lib/clients', () => ({ clients: { auth: {}, convex: {} } }));
jest.mock('@/lib/env', () => ({ publicConfig: { ok: true } }));
jest.mock('@citius/core/convex-auth', () => ({ ConvexAuthProvider: passThrough }));
jest.mock('@/lib/network', () => ({ useOnline: () => true }));
jest.mock('@/lib/app-store', () => ({ AppStoreProvider: passThrough }));
jest.mock('@/features/trips/trips-context', () => ({ TripsProvider: passThrough }));
jest.mock('@/features/expenses/outbox-context', () => ({ OutboxProvider: passThrough }));
jest.mock('@/features/field-sync/field-sync-context', () => ({ FieldSyncProvider: passThrough }));
jest.mock('@/lib/toast', () => ({ ToastProvider: passThrough }));
jest.mock('@/features/gate/session', () => ({
  StaffSessionProvider: passThrough,
  useStaffSession: () => ({ gate: mockGate, revoke: async () => undefined, signOut: async () => undefined }),
}));

const ROUTES = ['office-message/index', 'office-message/[id]'];

describe('the office message routes', () => {
  it('open for a signed-in tour manager', async () => {
    mockGate = { kind: 'staff' };
    await renderWithTheme(<RootLayout />);
    for (const route of ROUTES) expect(screen.getByText(route)).toBeOnTheScreen();
  });

  it.each(['signedOut', 'notStaff', 'notTourManager'])('are closed when the gate is %s', async (kind) => {
    mockGate = { kind };
    await renderWithTheme(<RootLayout />);
    for (const route of ROUTES) expect(screen.queryByText(route)).not.toBeOnTheScreen();
  });
});
