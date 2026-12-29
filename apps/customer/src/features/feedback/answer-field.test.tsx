import { customerTheme } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme, themed } from '@/test/render';

import { AnswerField } from './answer-field';
import { fieldHeight } from './field-height';

jest.mock('@/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const { lineHeight } = customerTheme.type.body;
const usual = Dimensions.get('window');

const field = (value: string, room: number | null = null) => (
  <AnswerField category="hotel" label="Hotel stay" locked={false} onBlur={jest.fn()} onChange={jest.fn()} onFocus={jest.fn()} prompt="Comfort, rooms and service." room={room} value={value} />
);
const style = () => StyleSheet.flatten(screen.getByTestId('answer-hotel').props.style);

afterEach(() => act(async () => Dimensions.set({ window: usual })));

/** iPhone's usual and largest text, Android's largest. */
describe.each([1, 2, 3.1])('an answer field with text %s times its size', (fontScale) => {
  const line = lineHeight * fontScale;
  beforeEach(() => Dimensions.set({ window: { ...usual, fontScale } }));

  it('never cuts its prompt: empty, it is as tall as that needs, and at least three lines', async () => {
    await renderWithTheme(field(''));
    expect(style().maxHeight).toBeUndefined();
    expect(style().minHeight).toBeGreaterThanOrEqual(line * 3);
  });

  it('grows with what is typed to eight whole lines', async () => {
    await renderWithTheme(field('Quiet rooms'));
    const words = style().maxHeight - style().paddingVertical * 2;
    expect(words).toBeGreaterThanOrEqual(line * 8);
    expect(words).toBeLessThan(line * 8.5);
  });

  it('keeps to the room over the keyboard while it is typed in, and only then', async () => {
    const room = 200;
    await renderWithTheme(field('Quiet rooms', room));
    const free = style().maxHeight;
    await fireEvent(screen.getByTestId('answer-hotel'), 'focus');
    // The outline, 2 points either side, is part of what has to fit.
    expect(style().maxHeight + 4).toBe(Math.min(room, free + 2));
    expect(style().minHeight).toBeLessThanOrEqual(style().maxHeight);
    await fireEvent(screen.getByTestId('answer-hotel'), 'blur');
    expect(style().maxHeight).toBe(free);
    await screen.rerender(themed(field('', room)));
    expect(style().maxHeight).toBeUndefined();
  });
});

it('is the approved 96 points at the usual text size', () => {
  expect(fieldHeight({ empty: true, fontScale: 1, lineHeight, room: null }).least).toBe(96);
});
