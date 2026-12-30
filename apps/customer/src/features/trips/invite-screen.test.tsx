import type { InvitePreview } from '@citius/backend/customer';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { StyleSheet } from 'react-native';

import Invite from '@/app/invite';
import { darkTheme, lightColoursDrawn, renderWithTheme, themed } from '@/test/render';

import { inviteView, READY, type ValidInvite } from './invite-flow';

const TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123-_6';

const mockAnswers: { preview: InvitePreview | undefined; profile: unknown } = { preview: undefined, profile: undefined };
const mockClaim = jest.fn();
const mockSession = { offline: false };

jest.mock('convex/react', () => ({
  useMutation: () => mockClaim,
  useQuery: (ref: unknown) => {
    const { customerApi: api } = jest.requireActual('@citius/backend/customer');
    return ref === api.previewInvite.ref ? mockAnswers.preview : mockAnswers.profile;
  },
}));
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    Redirect: ({ href }: { href: { params: { id: string } } }) => <Text>{`opened trip ${href.params.id}`}</Text>,
    router: { back: jest.fn(), canGoBack: () => false, replace: jest.fn() },
    useLocalSearchParams: () => ({ token: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123-_6' }),
  };
});
jest.mock('@/features/session/session', () => ({
  PENDING_INVITE_KEY: 'session:pendingInvite',
  useCustomerSession: () => ({ gate: { kind: 'signedIn', offline: mockSession.offline }, live: !mockSession.offline, offline: mockSession.offline, signOut: jest.fn() }),
}));
jest.mock('@/lib/app-store', () => ({ useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(async () => undefined), true] }));
jest.mock('@/features/trips/reference-now', () => ({ useReferenceNow: () => 0 }));
jest.mock('@/components/invite-added', () => {
  const { Text } = jest.requireActual('react-native');
  return { AddedMoment: ({ tripId }: { tripId: string | null }) => <Text>{`all set ${tripId}`}</Text> };
});
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/components/round-button', () => ({ RoundBackButton: () => null }));
jest.mock('@/components/skeletons', () => ({ InviteSkeleton: () => null }));
jest.mock('@citius/ui', () => {
  const { View } = jest.requireActual('react-native');
  return { ...jest.requireActual('@citius/ui'), Pop: View, Rise: View };
});
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  const t = (key: string, vars: Record<string, string> = {}) =>
    (en[key] as string).replace(/\{(\w+)\}/g, (_match: string, name: string) => vars[name] ?? '');
  const tn = (key: string, count: number) => `${count} ${key === 'journeys.nights' ? 'nights' : key}`;
  return { useI18n: () => ({ dayRange: () => '1 Dec – 5 Dec 2026', t, tn }) };
});

const valid: InvitePreview = {
  firstName: 'Asha',
  minors: [],
  status: 'valid',
  trip: { cover: null, destination: 'Bali', travelEndDate: '2026-12-05', travelStartDate: '2026-12-01' },
};

describe('invite screen', () => {
  beforeEach(() => {
    mockClaim.mockReset();
    mockSession.offline = false;
    mockAnswers.preview = valid;
    mockAnswers.profile = { email: 'asha@example.com', name: 'Asha', phoneNumber: '' };
  });

  it('shows "You\'re all set" even when the live preview turns "claimed by you" before the claim answers', async () => {
    let answer: (value: { tripId: string }) => void = () => undefined;
    mockClaim.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await renderWithTheme(<Invite />);
    await fireEvent.press(screen.getByRole('button', { name: 'Accept invite' }));
    expect(mockClaim).toHaveBeenCalledWith({ token: TOKEN });

    // The claim lands on the server; the preview subscription hears first.
    mockAnswers.preview = { status: 'claimed_by_you', tripId: 'trip-1' };
    await screen.rerender(themed(<Invite />));
    expect(screen.queryByText('opened trip trip-1')).toBeNull();
    expect(screen.getByText('Hello Asha')).toBeOnTheScreen();

    await act(async () => answer({ tripId: 'trip-1' }));
    expect(screen.getByText('all set trip-1')).toBeOnTheScreen();
  });

  it('tells a parent whose children they are linked to, over the sentence they tick', async () => {
    mockAnswers.preview = { ...valid, minors: [{ firstName: 'Mira', travellerId: 'mira' }] } as InvitePreview;
    await renderWithTheme(<Invite />);
    expect(screen.getByText('Citius Holidays has linked these children to you as their parent or guardian. You’ll see their trip details too.')).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'I am Mira’s parent or guardian. I consent to Citius Holidays using Mira’s details to run this trip.' })).not.toBeChecked();
  });

  it('shows the trip as a pass before consent: destination, dates and the group code', async () => {
    mockAnswers.preview = { ...valid, trip: { ...(valid.status === 'valid' ? valid.trip! : null!), groupCode: 'BALI-07' } } as InvitePreview;
    await renderWithTheme(<Invite />);
    expect(screen.getByText('Bali')).toBeOnTheScreen();
    expect(screen.getByText('1 Dec – 5 Dec 2026 · 4 nights')).toBeOnTheScreen();
    expect(screen.getByText('Group BALI-07')).toBeOnTheScreen();
    expect(screen.getByText('Accept to add this trip to your account.')).toBeOnTheScreen();
  });

  it('leaves the group chip out while the server does not send a code', async () => {
    await renderWithTheme(<Invite />);
    expect(screen.getByText('Bali')).toBeOnTheScreen();
    expect(screen.queryByText(/^Group /)).toBeNull();
  });

  it('opens the trip at once when the invite was already accepted on this account', async () => {
    mockAnswers.preview = { status: 'claimed_by_you', tripId: 'trip-1' };
    await renderWithTheme(<Invite />);
    expect(screen.getByText('opened trip trip-1')).toBeOnTheScreen();
  });

  it('says why Accept failed and lets the traveller try again', async () => {
    mockClaim.mockRejectedValueOnce(new Error('offline'));
    await renderWithTheme(<Invite />);
    await fireEvent.press(screen.getByRole('button', { name: 'Accept invite' }));
    expect(screen.getByText('The invite was not accepted. Try again.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Accept invite' })).toBeEnabled();
  });

  it('says it is offline from the first frame, not after the skeleton\'s 300 ms wait (R9 holds back skeletons only)', async () => {
    mockSession.offline = true;
    mockAnswers.preview = undefined;
    await renderWithTheme(<Invite />);
    expect(screen.getByText('You’re offline. Connect to the internet to accept.')).toBeVisible();
  });

  it("counts its own sheet's safe area, not the window's: no clock to clear, so no empty band over Close", async () => {
    await renderWithTheme(<Invite />);
    const top = () => StyleSheet.flatten(screen.getByTestId('invite-close').props.style).top;
    // Full screen, under the clock (47 in the test's window).
    expect(top()).toBe(55);
    // The screen's own, nearest, inside the window's.
    const measured = [];
    for (let node = screen.getByTestId('invite-close').parent; node; node = node.parent) if (node.props.onInsetsChange) measured.push(node);
    expect(measured).toHaveLength(2);
    await fireEvent(measured[0]!, 'insetsChange', { nativeEvent: { frame: { height: 780, width: 390, x: 0, y: 0 }, insets: { bottom: 34, left: 0, right: 0, top: 0 } } });
    expect(top()).toBe(8);
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await renderWithTheme(<Invite />, darkTheme);
    expect(screen.getByRole('button', { name: 'Accept invite' })).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
  });
});

describe('invite view', () => {
  it('maps every preview to one view', () => {
    expect(inviteView(undefined, READY)).toEqual({ kind: 'loading' });
    expect(inviteView({ status: 'expired' }, READY)).toEqual({ kind: 'refused', reason: 'expired' });
    expect(inviteView({ status: 'used' }, READY)).toEqual({ kind: 'refused', reason: 'used' });
    expect(inviteView({ status: 'invalid' }, READY)).toEqual({ kind: 'refused', reason: 'invalid' });
    expect(inviteView(valid, READY)).toEqual({ accepting: false, invite: valid, kind: 'invite', problem: null });
  });

  it('holds the accepted invite while Accept is out, whatever the preview says', () => {
    expect(inviteView({ status: 'used' }, { invite: valid as ValidInvite, kind: 'accepting' })).toMatchObject({
      accepting: true,
      kind: 'invite',
    });
  });
});
