import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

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

  it('reads its words without the soft hyphens that only help a long word break', async () => {
    await renderWithTheme(<FieldRow subtitle={'Trip packs and announce\u00ADments'} title="Offline data" />);
    expect(screen.getByLabelText('Offline data, Trip packs and announcements')).toBeOnTheScreen();
  });
});

it('gives a title that can wrap the 24-point line, so two lines are not set tight (17/24, not 17/21)', async () => {
  await renderWithTheme(<FieldRow title="Expense rejected by manager" />);
  expect(StyleSheet.flatten(screen.getByText('Expense rejected by manager').props.style)).toMatchObject({ fontSize: 17, lineHeight: 24 });
});
