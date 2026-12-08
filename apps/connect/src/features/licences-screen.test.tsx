import { screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import Licences from '@/app/licences';
import { darkTheme, lightColoursDrawn, renderWithTheme } from '@/test/render';

describe('licences screen', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it('names each bundled font with its copyright and licence, then the OFL in full', async () => {
    Platform.OS = 'ios';
    await renderWithTheme(<Licences />);
    for (const name of ['Allo', 'Halant', 'JetBrains Mono']) expect(screen.getByText(name)).toBeOnTheScreen();
    expect(screen.getByText(/Copyright 2026 Josh Puckett/)).toBeOnTheScreen();
    expect(screen.getByText('SIL Open Font License 1.1')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'PERMISSION AND CONDITIONS' })).toBeOnTheScreen();
    // iOS draws icons with SF Symbols, so no Material Symbols font ships there.
    expect(screen.queryByText('Material Symbols')).toBeNull();
    expect(screen.queryByText('Apache License 2.0')).toBeNull();
  });

  it('adds Material Symbols and the Apache licence on Android, where they draw the icons', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<Licences />);
    expect(screen.getByText('Material Symbols')).toBeOnTheScreen();
    expect(screen.getByText('Apache License 2.0')).toBeOnTheScreen();
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await renderWithTheme(<Licences />, darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
  });
});
