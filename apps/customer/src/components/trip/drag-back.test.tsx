import { render, screen } from '@testing-library/react-native';
import { StyleSheet, View } from 'react-native';

import { customerTheme, ThemeProvider } from '@citius/ui';

import { flightMotion } from '@/components/journeys/flight';

import { DragBack } from './drag-back';

jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  GestureStateManager: { activate: jest.fn(), fail: jest.fn() },
  usePanGesture: () => ({}),
}));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));

const scrollY = { get: () => 0, set: () => undefined } as never;

async function page(revealOnLanding?: boolean) {
  await render(
    <ThemeProvider theme={customerTheme}>
      <DragBack flying heroHeight={600} onRelease={jest.fn()} revealOnLanding={revealOnLanding} scrollY={scrollY}>
        <View testID="trip" />
      </DragBack>
    </ThemeProvider>
  );
  return StyleSheet.flatten(screen.getByTestId('trip').parent?.props.style) as { borderRadius?: number; opacity?: number; overflow?: string };
}

describe('the trip page that drags back into its card', () => {
  afterEach(() => flightMotion.progress.set(0));

  it('sits square to the screen at rest, clipped so its corners can round once it is pulled', async () => {
    flightMotion.progress.set(1);
    expect(await page()).toMatchObject({ borderRadius: 0, opacity: 1, overflow: 'hidden' });
  });

  it('stays unseen while the photo is still flying in, when it is to come up as the photo lands', async () => {
    flightMotion.progress.set(0.6);
    expect((await page(true)).opacity).toBe(0);
  });

  it('shows at once when it is not waiting for a landing (iOS, a pushed trip)', async () => {
    flightMotion.progress.set(0.6);
    expect((await page(false)).opacity).toBe(1);
  });
});
