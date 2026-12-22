import { embeddedFamilies, families } from '@citius/ui';
import { screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import Licences from '@/app/licences';
import { darkTheme, lightColoursDrawn, renderWithTheme } from '@/test/render';

jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});

describe('licences screen', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it('names each bundled font with what it does, its copyright and licence, then the OFL in full', async () => {
    Platform.OS = 'ios';
    await renderWithTheme(<Licences />);
    for (const family of embeddedFamilies('customer')) expect(screen.getByText(families[family].name)).toBeOnTheScreen();
    expect(screen.getByText(/The interface in Hindi\sCopyright 2022 The Noto Project Authors/)).toBeOnTheScreen();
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
