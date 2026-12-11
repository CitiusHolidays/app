import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import InviteEntry from '@/app/invite-entry';
import { renderWithTheme } from '@/test/render';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  return { useI18n: () => ({ t: (key: string) => en[key] as string }) };
});

const TOKEN = 'A'.repeat(43);

describe('pasting an invite link (N4, N5)', () => {
  beforeEach(() => jest.mocked(router.replace).mockClear());

  it('answers the button with no link yet, instead of sitting disabled', async () => {
    await renderWithTheme(<InviteEntry />);
    const open = screen.getByRole('button', { name: 'Open invite' });
    expect(open).not.toBeDisabled();
    await act(async () => fireEvent.press(open));
    expect(screen.getByText('Paste your invite link here first.')).toBeOnTheScreen();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('says how to fix a link that is not an invite, and opens one that is', async () => {
    await renderWithTheme(<InviteEntry />);
    const field = screen.getByLabelText('Invite link');
    await act(async () => fireEvent.changeText(field, 'https://example.com/hello'));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Open invite' })));
    expect(screen.getByText(/Copy the whole link from the message we sent/)).toBeOnTheScreen();
    await act(async () => fireEvent.changeText(field, `https://www.citiusholidays.com/invite#token=${TOKEN}`));
    expect(screen.queryByText(/Copy the whole link/)).toBeNull();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Open invite' })));
    expect(router.replace).toHaveBeenCalledWith({ params: { token: TOKEN }, pathname: '/invite' });
  });
});
