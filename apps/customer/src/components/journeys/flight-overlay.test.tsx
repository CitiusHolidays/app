import { act } from '@testing-library/react-native';

import { renderWithTheme } from '@/test/render';

import { flightMotion, flightStore, hiddenTrip } from './flight';
import { FlightOverlay } from './flight-overlay';
import { COPY_WAIT_MS } from './grown-trip';

const mockShown: { current: (() => void) | null } = { current: null };
jest.mock('@/components/destination-cover', () => ({
  CoverScrim: () => null,
  DestinationCover: ({ onShown }: { onShown?: () => void }) => {
    mockShown.current = onShown ?? null;
    return null;
  },
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));

const card = { height: 200, width: 300, x: 16, y: 300 };
const photo = { path: 'bali/1.jpg' } as never;

function fly(tripId: string) {
  flightStore.set({ card, cardPixelWidth: 720, phase: 'out', photo, tripId });
}

beforeEach(() => {
  jest.useFakeTimers();
  flightMotion.shown.set(0);
  hiddenTrip.set('');
});

afterEach(async () => {
  await act(async () => flightStore.set(null));
  jest.useRealTimers();
});

describe('the photo growing out of a card (C-M3)', () => {
  it('keeps the sharp card in place until the copy in flight has drawn its own sharp photo, then grows', async () => {
    fly('trip-1');
    await renderWithTheme(<FlightOverlay />);
    // The copy is still decoding: the card stays, nothing blurrier is drawn over it.
    expect(flightMotion.shown.get()).toBe(0);
    expect(hiddenTrip.get()).toBe('');
    await act(async () => mockShown.current?.());
    expect(flightMotion.shown.get()).toBe(1);
    expect(hiddenTrip.get()).toBe('trip-1');
  });

  it('grows all the same if the copy is slow to draw, so a tap is never ignored', async () => {
    fly('trip-2');
    await renderWithTheme(<FlightOverlay />);
    expect(flightMotion.shown.get()).toBe(0);
    await act(async () => jest.advanceTimersByTime(COPY_WAIT_MS));
    expect(flightMotion.shown.get()).toBe(1);
  });

  it('waits again for a photo it drew before once the copy has shown another, never growing its preview', async () => {
    await renderWithTheme(<FlightOverlay />);
    await act(async () => fly('trip-a'));
    await act(async () => mockShown.current?.());
    expect(flightMotion.shown.get()).toBe(1);
    await act(async () => flightStore.set(null));
    flightMotion.shown.set(0);
    hiddenTrip.set('');
    // Another trip with another photo: its copy is still decoding when that flight is turned back.
    await act(async () => flightStore.set({ card, cardPixelWidth: 720, phase: 'out', photo: { path: 'bali/2.jpg' } as never, tripId: 'trip-b' }));
    await act(async () => flightStore.set(null));
    // The first trip again: the copy now shows its photo afresh, so the grow waits for it.
    await act(async () => fly('trip-a'));
    expect(flightMotion.shown.get()).toBe(0);
    await act(async () => mockShown.current?.());
    expect(flightMotion.shown.get()).toBe(1);
  });

  it('never grows a flight turned back before its copy was drawn', async () => {
    fly('trip-c');
    await renderWithTheme(<FlightOverlay />);
    await act(async () => flightStore.set({ ...flightStore.get()!, phase: 'back' }));
    await act(async () => jest.advanceTimersByTime(COPY_WAIT_MS));
    expect(flightMotion.shown.get()).toBe(0);
    expect(hiddenTrip.get()).toBe('');
  });
});
