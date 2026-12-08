import { cardOpacity, flightMotion, hideFlight, primeStore, showFlightAt } from './flight';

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

  it('is on its way home once let go, and not while the page is still under the finger', () => {
    showFlightAt({ height: 400, width: 300, x: 45, y: 260 });
    expect(flightMotion.homeward.get()).toBe(true);
    hideFlight();
    expect(flightMotion.homeward.get()).toBe(false);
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

describe('a Journeys card while its photo flies', () => {
  it('draws every other card as usual', () => {
    expect(cardOpacity('bali', 'kashmir', false, false)).toBe(1);
    expect(cardOpacity('bali', '', true, false)).toBe(1);
  });

  it('hides the card whose photo grows out, and while its trip is up, so the photo is never drawn twice', () => {
    expect(cardOpacity('kashmir', 'kashmir', false, true)).toBe(0);
    expect(cardOpacity('kashmir', 'kashmir', false, false)).toBe(0);
  });

  it('draws the cover again under the photo flying home, so the top of Journeys is never a blank ground', () => {
    expect(cardOpacity('kashmir', 'kashmir', true, true)).toBe(1);
  });

  it('keeps a rail card hidden on the way home, where its photo would show beside the one in flight', () => {
    expect(cardOpacity('kashmir', 'kashmir', true, false)).toBe(0);
  });
});
