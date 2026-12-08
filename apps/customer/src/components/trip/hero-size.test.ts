import { space } from '@citius/ui';

import { HERO_TOP_GAP, statusVeilRange } from './hero-size';

describe('the status bar veil over the trip hero', () => {
  it('is out at rest and fully in as the back button reaches the status bar', () => {
    expect(statusVeilRange(HERO_TOP_GAP)).toEqual([0, HERO_TOP_GAP]);
  });

  it('never makes an empty range, which would divide by zero in the interpolation', () => {
    const [from, to] = statusVeilRange(0);
    expect(to).toBeGreaterThan(from);
  });

  it('keeps the gap in step with the spacing scale the heroes are laid out on', () => {
    expect(HERO_TOP_GAP).toBe(space.sm);
  });
});
