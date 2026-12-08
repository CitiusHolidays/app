import { flightMotion, hideFlight, primeStore, showFlightAt } from './flight';

const photo = { path: '/images/kashmir.jpg', placeholder: 'L00000fQfQfQfQfQfQfQfQfQfQfQ' };

describe('the card in flight', () => {
  it('puts the photo where the page was let go, at full strength, in one step', () => {
    hideFlight();
    expect(flightMotion.shown.get()).toBe(0);
    const rect = { height: 400, width: 300, x: 45, y: 260 };
    showFlightAt(rect);
    expect(flightMotion.to.get()).toEqual(rect);
    expect(flightMotion.progress.get()).toBe(1);
    expect(flightMotion.shown.get()).toBe(1);
  });

  it('mounts the pressed card once, however often it is pressed', () => {
    const listener = jest.fn();
    const stop = primeStore.subscribe(listener);
    primeStore.set({ cardPixelWidth: 1080, photo, tripId: 'trip-1' });
    primeStore.set({ cardPixelWidth: 1080, photo: { ...photo }, tripId: 'trip-1' });
    expect(listener).toHaveBeenCalledTimes(1);
    primeStore.set({ cardPixelWidth: 750, photo, tripId: 'trip-2' });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(primeStore.get()).toMatchObject({ cardPixelWidth: 750, tripId: 'trip-2' });
    stop();
  });
});
