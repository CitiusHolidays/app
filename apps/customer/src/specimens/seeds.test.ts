import { resolveSeed } from './seeds';

describe('specimen seeds', () => {
  it('seeds fake data only in a specimen build, and only a known seed', () => {
    expect(resolveSeed({ seed: 'trips' }, true)).toBe('trips');
    expect(resolveSeed({ seed: 'trips' }, false)).toBe('off');
    expect(resolveSeed({ seed: 'everything' }, true)).toBe('off');
    expect(resolveSeed(null, true)).toBe('off');
  });

  it('ignores the variant picks an older build stored beside the seed', () => {
    expect(resolveSeed({ seed: 'offline', variants: { journeys: 'A' } } as never, true)).toBe('offline');
  });
});
