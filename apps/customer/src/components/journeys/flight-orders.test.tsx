import type { TripSummary } from '@citius/backend/customer';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, View } from 'react-native';

import { DragBack } from '@/components/trip/drag-back';
import { picturesDrawn } from '@/test/flight';
import { renderWithTheme } from '@/test/render';

import { clearFlight, type Flight, flightMotion, flightStore, journeysBack, journeysHidden, journeysTakes, openThrough, settleFlight, turnFlight, useFlightPhase } from './flight';
import { flightCourse } from './flight-course';
import { FlightOverlay } from './flight-overlay';

type Handler = (event: Record<string, unknown>) => void;
/** The two pans as they were last set up: the layer's, and the trip page's own. A finger keeps the one it came down on. */
const mockPans: Record<'layer' | 'page', Record<string, Handler>> = { layer: {}, page: {} };
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('react-native-screens', () => ({ FullWindowOverlay: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => children,
  GestureStateManager: { activate: () => undefined, fail: () => undefined },
  useNativeGesture: () => ({}),
  usePanGesture: (config: Record<string, Handler>) => {
    mockPans['block' in config ? 'page' : 'layer'] = config;
    return {};
  },
}));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/lib/network', () => ({ useOnline: () => true }));

const { flying, progress, wall } = flightMotion;
const size = Dimensions.get('window');
const flight = {
  back: { height: 60, width: 60, x: 12, y: 60 },
  cardPixelWidth: 1,
  course: flightCourse({ centre: { x: size.width / 2, y: 320 }, hero: size.height - 96, photo: null, screen: { height: size.height, width: size.width }, unit: 7, up: 0.95 }),
  trip: { cover: null, tripId: 'kashmir' } as TripSummary,
  tripId: 'kashmir',
  up: 0.95,
} satisfies Omit<Flight, 'phase'>;

/** The trip's page, there from the push until the flight has landed, as the router has it. */
function Page() {
  const phase = useFlightPhase('kashmir');
  if (!phase || phase === 'landing') return null;
  return (
    <DragBack flown onRelease={() => undefined} scrollY={{ get: () => 0 } as never}>
      <View />
    </DragBack>
  );
}

/** Numbers that look random and are the same on every run (mulberry32). */
function numbers(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const hidden = () => journeysHidden(flying.get(), progress.get(), wall.get());
/** What each finger holds on to: the pan it landed on, for as long as it is down. */
type Finger = { on: Record<string, Handler>; which: 'layer' | 'page'; y: number } | null;

async function resize(turned: boolean) {
  const next = turned ? { ...size, height: size.width, width: size.height } : size;
  await act(async () => Dimensions.set({ screen: next, window: next }));
}

describe('every order of touch, clear, resize and tab change', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(async () => {
    await act(async () => clearFlight());
    await resize(false);
    jest.useRealTimers();
  });

  it.each(Array.from({ length: 60 }, (_, index) => index + 1))('leaves Journeys drawn once it is at rest, order %i', async (seed) => {
    const next = numbers(seed);
    const pick = <Item,>(items: readonly Item[]) => items[Math.floor(next() * items.length)]!;
    const said: string[] = [];
    let finger: Finger = null;
    let turned = false;
    await renderWithTheme(
      <>
        <Page />
        <FlightOverlay />
      </>
    );
    const touch = (y: number, count = 1) => ({ absoluteY: y, changedTouches: [{ absoluteX: size.width / 2, absoluteY: y }], numberOfTouches: count, velocityY: pick([-900, 0, 900]) });
    const steps = {
      away: () => settleFlight(),
      back: () => turnFlight(0),
      clear: () => clearFlight(),
      down: () => {
        if (finger) return;
        const which = pick(['layer', 'page'] as const);
        finger = { on: mockPans[which], which, y: 400 };
        finger.on.onTouchesDown?.(touch(400));
        if (which === 'page') finger.on.onActivate?.(touch(400));
      },
      move: () => {
        if (!finger) return;
        finger.y += pick([-160, -40, 40, 160]);
        finger.on[finger.which === 'page' ? 'onUpdate' : 'onTouchesMove']?.(touch(finger.y));
      },
      // With its pictures there, or still on their way.
      open: () => {
        openThrough(flight, () => undefined);
        if (next() < 0.7) picturesDrawn();
      },
      // iOS says its change of page has ended: in time, late, twice, or for another page.
      ended: () => journeysTakes(),
      resize: () => undefined,
      tab: () => journeysBack(pick(['android', 'ios'] as const)),
      up: () => {
        if (!finger) return;
        if (finger.which === 'page') finger.on.onDeactivate?.(touch(finger.y));
        else {
          finger.on.onTouchesUp?.(touch(finger.y, 0));
          finger.on.onFinalize?.(touch(finger.y, 0));
        }
        finger = null;
      },
    };
    const check = () => {
      // With nothing in flight Journeys is what is on the screen, at every step on the way as well.
      if (!flightStore.get()) expect({ hidden: hidden(), said }).toEqual({ hidden: false, said });
    };
    await act(async () => {
      steps.open();
      picturesDrawn();
    });
    for (let step = 0; step < 24; step += 1) {
      const name = pick(['down', 'move', 'move', 'move', 'up', 'back', 'back', 'clear', 'resize', 'tab', 'away', 'open', 'ended'] as const);
      said.push(name);
      if (name === 'resize') await resize((turned = !turned));
      else await act(async () => steps[name]());
      check();
      await act(async () => jest.advanceTimersByTime(pick([0, 17, 60, 200, 900])));
      check();
    }
    // Everything is let go of, and the person goes back to Journeys.
    await act(async () => {
      steps.up();
      jest.advanceTimersByTime(1500);
    });
    await act(async () => {
      steps.back();
      jest.advanceTimersByTime(1500);
    });
    await act(async () => {
      steps.tab();
      jest.advanceTimersByTime(1500);
    });
    expect({ flight: flightStore.get()?.phase, hidden: hidden(), p: progress.get(), said }).toEqual({ flight: undefined, hidden: false, p: 0, said });
    expect(screen.queryByTestId('flight-layer', { includeHiddenElements: true })).toBeNull();
  });
});
