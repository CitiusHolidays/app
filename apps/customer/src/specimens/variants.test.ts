import { RECOMMENDED, resolveSeed, resolveVariants, SURFACES } from './variants';

describe('specimen variants', () => {
  it('draws the recommended variant of every surface in a normal build, whatever is stored', () => {
    expect(resolveVariants({ variants: { journeys: 'A', open: 'B' } }, false)).toEqual(RECOMMENDED);
    expect(RECOMMENDED.journeys).toBe(SURFACES.journeys.recommended);
  });

  it('draws the stored choice in a specimen build', () => {
    expect(resolveVariants({ variants: { journeys: 'B', plan: 'B' } }, true)).toMatchObject({ actions: RECOMMENDED.actions, journeys: 'B', plan: 'B' });
  });

  it('falls back to the recommended variant for a choice that no longer exists', () => {
    expect(resolveVariants({ variants: { hero: 'C', journeys: 'Z', open: 'A' } }, true)).toMatchObject({ hero: RECOMMENDED.hero, journeys: RECOMMENDED.journeys, open: 'A' });
    expect(resolveVariants(null, true)).toEqual(RECOMMENDED);
  });

  it('recommends a variant that exists on every surface', () => {
    for (const spec of Object.values(SURFACES)) expect(Object.keys(spec.options)).toContain(spec.recommended);
  });

  it('seeds fake data only in a specimen build, and only a known seed', () => {
    expect(resolveSeed({ seed: 'trips' }, true)).toBe('trips');
    expect(resolveSeed({ seed: 'trips' }, false)).toBe('off');
    expect(resolveSeed({ seed: 'everything' }, true)).toBe('off');
  });
});
