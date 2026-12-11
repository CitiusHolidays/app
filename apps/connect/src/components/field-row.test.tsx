import { act, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { FieldRow } from './field-row';

const window = Dimensions.get('window');
const textSize = async (fontScale: number) => {
  await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
};

afterEach(() => textSize(window.fontScale));

describe('FieldRow at large text', () => {
  it('shows every word of the title and subtitle, where the default size cuts them (Inbox at AX5: "Expense rejected…")', async () => {
    await textSize(1);
    await renderWithTheme(<FieldRow onPress={jest.fn()} subtitle="F&B expense on 8 Dec was rejected" subtitleLines={1} title="Expense rejected by manager" />);
    expect(screen.getByText('Expense rejected by manager').props.numberOfLines).toBe(2);
    expect(screen.getByText('F&B expense on 8 Dec was rejected').props.numberOfLines).toBe(1);
    await textSize(3.571);
    expect(screen.getByText('Expense rejected by manager').props.numberOfLines).toBeUndefined();
    expect(screen.getByText('F&B expense on 8 Dec was rejected').props.numberOfLines).toBeUndefined();
  });
});
