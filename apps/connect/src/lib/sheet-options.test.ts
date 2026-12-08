import { COMPOSE_DETENTS, COMPOSE_WRITING_DETENTS, composeOptions, passportOptions } from './sheet-options';

describe('passportOptions', () => {
  it('is the native sheet on iOS, full height with a grabber', () => {
    expect(passportOptions('ios')).toEqual({
      headerShown: false,
      presentation: 'formSheet',
      sheetAllowedDetents: [1],
      sheetGrabberVisible: true,
      title: 'Passport',
    });
  });

  it('is a transparent modal on Android, so the pull to close shows the screen under it', () => {
    const options = passportOptions('android');
    expect(options.presentation).toBe('transparentModal');
    expect(options.contentStyle).toEqual({ backgroundColor: 'transparent' });
    expect(options.headerShown).toBe(false);
    // The stack's own animation (a fade under reduced motion) and the system back stay in charge.
    expect(options).not.toHaveProperty('animation');
    expect(options).not.toHaveProperty('gestureEnabled');
  });

  it('stays a full-screen modal on the web preview', () => {
    expect(passportOptions('web').presentation).toBe('fullScreenModal');
  });
});

describe('composeOptions', () => {
  it('opens at 60% on iOS, with a grabber, a header and a full-height detent', () => {
    expect(composeOptions('ios')).toEqual({
      presentation: 'formSheet',
      sheetAllowedDetents: [0.6, 1],
      sheetGrabberVisible: true,
      title: 'New announcement',
    });
    expect(COMPOSE_DETENTS).toEqual([0.6, 1]);
  });

  it('takes the full height once the keyboard is up', () => {
    expect(COMPOSE_WRITING_DETENTS).toEqual([1]);
  });

  it('stays a modal on Android', () => {
    expect(composeOptions('android')).toEqual({ presentation: 'modal', title: 'New announcement' });
  });
});
