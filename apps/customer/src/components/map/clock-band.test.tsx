import { customerDarkTheme, customerTheme, ThemeProvider } from '@citius/ui';
import { render, renderHook, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import { useUnderClock, type Under } from '@/components/clock-over';

import { ClockBand } from './clock-band';

jest.mock('expo-router', () => ({ useFocusEffect: (effect: () => () => void) => jest.requireActual('react').useEffect(effect, [effect]) }));
let mockTop = 59;
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: mockTop }) }));

const band = (theme: typeof customerTheme) => (
  <ThemeProvider theme={theme}>
    <ClockBand />
  </ThemeProvider>
);
interface Drawn {
  backgroundImage: { colorStops: { color: string; positions: string[] }[] }[];
  height: number;
}
const drawn = () => StyleSheet.flatten(screen.getByTestId('clock-band', { includeHiddenElements: true }).props.style) as unknown as Drawn;
const ground = () => drawn().backgroundImage[0]!.colorStops[0]!.color;

/** How far a colour is from another, as WCAG 2 counts it. */
function contrast(a: string, b: string) {
  const light = (color: string) => {
    const [r, g, b_] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((part) => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b_!;
  };
  const [high, low] = [light(a), light(b)].sort((one, two) => two - one);
  return (high! + 0.05) / (low! + 0.05);
}

const os = Platform.OS;
afterEach(() => {
  Platform.OS = os;
});

it.each([
  ['a notch', 47],
  ['an island', 59],
  ['Android', 24],
])('is solid behind the whole clock with %s, and clear just below', async (_phone, top) => {
  mockTop = top;
  await render(band(customerTheme));
  const { backgroundImage, height } = drawn();
  const stops = backgroundImage[0]!.colorStops;
  expect(height).toBe(top + 16);
  expect(stops.map(({ color }) => color)).toEqual([customerTheme.color.mapGround, customerTheme.color.mapGround, `${customerTheme.color.mapGround}00`]);
  expect((parseFloat(stops[1]!.positions[0]!) / 100) * height).toBeCloseTo(top, 2);
  mockTop = 59;
});

/** The clock is white or black; which, the page under the map and the phone say. */
const [WHITE, BLACK] = ['#ffffff', '#000000'];
it.each([
  ['the plan', 'paper', customerTheme, BLACK],
  ['the plan at night', 'paper', customerDarkTheme, WHITE],
  ['the photo of a trip', 'photo', customerTheme, WHITE],
  ['the photo of a trip at night', 'photo', customerDarkTheme, WHITE],
] as const)('suits the clock as it was over %s', async (_page, under, theme, clock) => {
  await renderHook(() => useUnderClock(under));
  await render(band(theme));
  expect(contrast(ground(), clock)).toBeGreaterThanOrEqual(7);
});

it.each([
  ['ios', customerTheme.color.navy],
  ['android', customerTheme.color.mapGround],
] as const)('follows the phone to dark and back on %s, as the clock does', async (phone, back) => {
  Platform.OS = phone;
  await renderHook(() => useUnderClock('photo'));
  const { rerender } = await render(band(customerTheme));
  expect(ground()).toBe(customerTheme.color.navy);
  await rerender(band(customerDarkTheme));
  expect(ground()).toBe(customerDarkTheme.color.mapGround);
  await rerender(band(customerTheme));
  expect(ground()).toBe(back);
});

it('forgets a photo once its page is no longer in front', async () => {
  const { rerender, unmount } = await renderHook(({ under }: { under: Under }) => useUnderClock(under), { initialProps: { under: 'photo' } });
  await rerender({ under: 'paper' });
  await rerender({ under: 'photo' });
  await unmount();
  await render(band(customerTheme));
  expect(ground()).toBe(customerTheme.color.mapGround);
});
