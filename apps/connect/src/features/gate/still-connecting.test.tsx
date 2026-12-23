import { fireEvent, screen } from '@testing-library/react-native';

import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme } from '@/test/render';

import { StillConnecting } from './still-connecting';

const mockRetry = jest.fn();
const mockSignOut = jest.fn(async () => undefined);
jest.mock('./session', () => ({ useStaffSession: () => ({ retry: mockRetry, signOut: mockSignOut }) }));

describe('still connecting', () => {
  it('offers a retry and a way out instead of a bare spinner', async () => {
    await renderWithTheme(<StillConnecting />);
    expect(screen.getByText('Still connecting')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetry).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await renderWithTheme(<StillConnecting />, darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });

  it('is caught by the dark check when drawn from the light tokens, so the check can fail', async () => {
    await renderWithTheme(<StillConnecting />);
    expect(lightColoursDrawn().length).toBeGreaterThan(0);
  });
});
