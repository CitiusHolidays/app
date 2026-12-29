import type { TripSummary } from '@citius/backend/customer';

import { clearFlight, type Flight, flightMotion, flightStore, openThrough, pageHere, settleFlight } from './flight';

/** The UI thread as a phone has it: what is sent to it is done later, all in the order it was sent. */
const mockQueue: (() => void)[] = [];
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => mockQueue.push(() => fn(...args)),
}));
jest.mock('react-native-reanimated', () => ({
  makeMutable: (initial: unknown) => {
    let value = initial;
    return { get: () => value, set: (next: unknown) => mockQueue.push(() => (value = next)) };
  },
  withTiming: (to: unknown) => to,
}));
const settleUi = () => {
  while (mockQueue.length) mockQueue.shift()!();
};

describe('leaving the app while the UI thread has yet to hear of the opening', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    clearFlight();
    settleUi();
    jest.useRealTimers();
  });

  it('has the trip open, with no layer over it, when it is sent away before the pictures are drawn', () => {
    const go = jest.fn(() => pageHere('kashmir'));
    openThrough({ cardPixelWidth: 1, trip: { cover: null, tripId: 'kashmir' } as TripSummary, tripId: 'kashmir' } as Omit<Flight, 'phase'>, go);
    settleFlight();
    expect(go).toHaveBeenCalledTimes(1);
    expect(flightStore.get()).toBeNull();
    settleUi();
    jest.advanceTimersByTime(1000);
    settleUi();
    expect(go).toHaveBeenCalledTimes(1);
    expect([flightMotion.shown.get(), flightMotion.progress.get()]).toEqual([0, 0]);
  });
});
