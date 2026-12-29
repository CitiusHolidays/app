import { dragBackExit, grownTripOptions } from './grown-trip';

describe('how a trip comes in and leaves', () => {
  it('has no animation of its own when it is opened through its window: the layer is the animation', () => {
    expect(grownTripOptions('android', true)).toMatchObject({ animation: 'none', gestureEnabled: false, headerShown: false });
    // On iOS one that nobody sees, which keeps Journeys on the screen until the wall is over it.
    expect(grownTripOptions('ios', true)).toMatchObject({ animation: 'fade', animationDuration: 100, gestureEnabled: false, headerShown: false });
  });

  it('fades in on both phones when it is opened any other way: a row, the today bar, a link, reduced motion', () => {
    for (const os of ['android', 'ios'] as const) expect(grownTripOptions(os)).toMatchObject({ animation: 'fade', animationDuration: 220, gestureEnabled: false });
  });

  it('keeps Journeys drawn under it on Android, and stays on the plain stack on iOS, so the plan and updates keep their headers', () => {
    expect(grownTripOptions('android', true).presentation).toBe('transparentModal');
    expect(grownTripOptions('android').presentation).toBe('transparentModal');
    expect(grownTripOptions('ios', true).presentation).toBe('card');
    expect(grownTripOptions('ios').presentation).toBe('card');
  });

  it('fades out by itself on Android when dragged back, and leaves by the route’s own fade on iOS', () => {
    expect(dragBackExit('android')).toBe('fade');
    expect(dragBackExit('ios')).toBe('native');
  });
});
