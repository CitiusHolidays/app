import { customerTheme } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Dimensions, Platform, StyleSheet, type ViewStyle } from 'react-native';

import { darkTheme, renderWithTheme } from '@/test/render';

import { Foot, NotSent } from './foot';
import { PhotoStrip } from './photo-strip';
import { PrivacyNote } from './privacy-note';

/**
 * A hardware keyboard on the form. On Android a scroll view keeps Tab to itself while anything on its page
 * reaches further down, or further right, than what has the focus (React Native's `ReactScrollView.focusSearch`
 * and `FocusOrderingHelper`). So Tab gets from the photos to Send only over a last stop on the page that
 * reaches as far down and as far to the right as anything there: the privacy note.
 */

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('./photo-files', () => ({ photoUri: (name: string) => name }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const i18n = createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});

const os = Platform.OS;
const usual = Dimensions.get('window');
beforeEach(() => Dimensions.set({ window: { ...usual, fontScale: 1 } }));
afterEach(() => {
  Platform.OS = os;
  Dimensions.set({ window: usual });
});

const photos = [0, 1].map((at) => ({ id: `p${at}`, name: `${at}.jpg` })) as never;
const strip = () => <PhotoStrip locked={false} onAdd={jest.fn()} onRemove={jest.fn()} photos={photos} preparing={false} />;
const rings = () => screen.queryAllByTestId('focus-ring', { includeHiddenElements: true });
const ringColour = () => StyleSheet.flatten<ViewStyle>(rings()[0]!.props.style)?.borderColor;

describe.each([
  ['day', customerTheme],
  ['night', darkTheme],
] as const)('by %s', (_when, theme) => {
  it('the cross on a photo shows the focus while it has it, and no other does', async () => {
    await renderWithTheme(strip(), theme);
    expect(rings()).toHaveLength(0);
    const cross = screen.getByRole('button', { name: 'Remove photo 2' });
    await fireEvent(cross, 'focus');
    expect(rings()).toHaveLength(1);
    expect(ringColour()).toBe(theme.color.link);
    await fireEvent(cross, 'blur');
    expect(rings()).toHaveLength(0);
  });

  it('so does the button at the foot', async () => {
    await renderWithTheme(<NotSent onBack={jest.fn()} onRetry={jest.fn()} shown={{ again: true, body: 'feedback.needOne', title: 'feedback.needOne' } as never} />, theme);
    const again = screen.getByRole('button', { name: 'Try again' });
    await fireEvent(again, 'focus');
    expect(rings()).toHaveLength(1);
    expect(ringColour()).toBe(theme.color.link);
  });
});

describe('the privacy note, the last stop of the page', () => {
  const note = () => screen.getByTestId('feedback-privacy');

  it('takes the focus on Android, shows it, and reaches past the crosses that stick out of the photos', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<>{strip()}<PrivacyNote /></>);
    expect(note().props.accessible).toBe(true);
    // `focusable` would make it clickable, and TalkBack offer a double tap that does nothing.
    for (const prop of ['focusable', 'onClick', 'accessibilityRole', 'accessibilityHint']) expect(note().props[prop]).toBeUndefined();
    const cross = screen.getByRole('button', { name: 'Remove photo 1' });
    let out = 0;
    for (let up = cross.parent; up && !out; up = up.parent) out = -(Number(StyleSheet.flatten<ViewStyle>(up.props.style)?.right) || 0);
    expect(out).toBeGreaterThan(0);
    const { marginHorizontal, paddingHorizontal } = StyleSheet.flatten<ViewStyle>(note().props.style) ?? {};
    expect(-Number(marginHorizontal)).toBeGreaterThanOrEqual(out);
    // Its words stand where they stood.
    expect(paddingHorizontal).toBe(-Number(marginHorizontal));
    await fireEvent(note(), 'focus');
    expect(rings()).toHaveLength(1);
  });

  it('is no stop where Send is on the page itself, at a large text size, nor on iPhone', async () => {
    Platform.OS = 'ios';
    await renderWithTheme(<PrivacyNote />);
    expect(note().props.accessible).toBeFalsy();
    await screen.unmount();
    Platform.OS = 'android';
    await act(async () => Dimensions.set({ window: { ...usual, fontScale: 2, width: 360 } }));
    await renderWithTheme(<PrivacyNote />);
    expect(note().props.accessible).toBeFalsy();
  });
});

it('keeps the foot one piece, so its button comes before Back in the order of the keyboard', async () => {
  await renderWithTheme(<Foot inPage={false}>{null}</Foot>);
  expect(screen.getByTestId('feedback-foot').props.collapsable).toBe(false);
});
