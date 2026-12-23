import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import type { ReceiptFile } from './outbox';
import { ReceiptField } from './receipt-field';

const window = Dimensions.get('window');
const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));

/** How a button takes its share of the line: the nearest box around it that says so. */
function share(name: string) {
  let at = screen.getByRole('button', { name }).parent;
  while (at) {
    const { flex, flexBasis, flexGrow } = (StyleSheet.flatten(at.props.style) ?? {}) as Record<string, unknown>;
    if (flex !== undefined || flexGrow !== undefined) return { flex, flexBasis, flexGrow };
    at = at.parent;
  }
  throw new Error(`${name} takes no share of the line`);
}

afterEach(() => textSize(window.fontScale));

describe('Retake and Library', () => {
  it('are equal halves at normal text sizes, and start from their own words only at large text', async () => {
    await textSize(1);
    await renderWithTheme(<ReceiptField onChoose={jest.fn()} onTake={jest.fn()} receipt={{ uri: 'file:///receipt.jpg' } as ReceiptFile} />);
    for (const name of ['Retake', 'Library']) expect(share(name)).toEqual({ flex: 1 });
    await textSize(3.571);
    for (const name of ['Retake', 'Library']) expect(share(name)).toEqual({ flexBasis: 'auto', flexGrow: 1 });
  });
});
