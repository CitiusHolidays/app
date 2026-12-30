import { fireEvent, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { CallButton } from './kit';

describe('CallButton', () => {
  it('dials only the digits and + of a number typed with spaces, dashes and notes', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderWithTheme(<CallButton label="Call Asha" phone="+91 90000-00000 (mobile)" />);
    fireEvent.press(screen.getByRole('button', { name: 'Call Asha' }));
    expect(openURL).toHaveBeenCalledWith('tel:+919000000000');
    openURL.mockRestore();
  });

  it('leaves out the zero in brackets after a country code, and is not there for a number it cannot be sure of', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const view = await renderWithTheme(<CallButton label="Call Asha" phone="+81 (0)3 3833 0111" />);
    fireEvent.press(screen.getByRole('button', { name: 'Call Asha' }));
    expect(openURL).toHaveBeenCalledWith('tel:+81338330111');
    openURL.mockRestore();
    await view.unmount();
    await renderWithTheme(<CallButton label="Call Asha" phone="+91 194 000 0001 (24)" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
