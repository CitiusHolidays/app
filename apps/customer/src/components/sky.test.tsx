import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { Sky } from './sky';
import { SKY_SIZE } from './sky-picture';

const { readFileSync } = jest.requireActual<{ readFileSync: (path: string) => Uint8Array }>('node:fs');

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});

describe('the drawn sky', () => {
  it('fills what holds it, or goes where it is placed', async () => {
    await renderWithTheme(<Sky />);
    expect(StyleSheet.flatten(screen.getByTestId('drawn-sky').props.style)).toMatchObject({ bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 });
    await screen.unmount();
    await renderWithTheme(<Sky style={{ height: 100, width: 50 }} />);
    expect(StyleSheet.flatten(screen.getByTestId('drawn-sky').props.style)).toEqual({ height: 100, width: 50 });
  });

  it('says its size as the file has it', () => {
    // A lossy WebP keeps its width and height in 14 bits each, 26 bytes in.
    const file = readFileSync(`${process.cwd()}/assets/images/sky/last-light.webp`);
    const at = (byte: number) => (file[byte]! | (file[byte + 1]! << 8)) & 0x3fff;
    expect({ height: at(28), width: at(26) }).toEqual(SKY_SIZE);
  });
});
