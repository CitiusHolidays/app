import { DEFAULTS, readChoices, SURFACES } from './variants';

describe('specimen choices', () => {
  it('defaults every surface to its first, recommended take, and fakes nothing', () => {
    expect(DEFAULTS.variants).toEqual({ accessory: 'A', roster: 'A', status: 'A', todayCount: 'A', todayNext: 'A' });
    expect(Object.values(DEFAULTS.fakes).every((fake) => fake === 'real')).toBe(true);
  });

  it('offers two or three takes per surface', () => {
    for (const surface of Object.values(SURFACES)) {
      expect(Object.keys(surface.options).length).toBeGreaterThanOrEqual(2);
      expect(Object.keys(surface.options).length).toBeLessThanOrEqual(3);
    }
  });

  it('keeps saved choices it knows and drops the rest', () => {
    const saved = JSON.stringify({ fakes: { connection: 'offline', island: 'nonsense' }, variants: { gone: 'B', roster: 'C', todayNext: 'Z' } });
    const choices = readChoices(saved);
    expect(choices.variants).toEqual({ ...DEFAULTS.variants, roster: 'C' });
    expect(choices.fakes).toEqual({ ...DEFAULTS.fakes, connection: 'offline' });
  });

  it('falls back to the defaults for nothing saved or broken JSON', () => {
    expect(readChoices(null)).toEqual(DEFAULTS);
    expect(readChoices('{oops')).toEqual(DEFAULTS);
  });
});
