import { readFakes, REAL } from './fakes';

describe('specimen fakes', () => {
  it('fakes nothing by default', () => {
    expect(Object.values(REAL).every((fake) => fake === 'real')).toBe(true);
  });

  it('keeps saved fakes it knows and drops the rest', () => {
    const saved = JSON.stringify({ connection: 'offline', gone: 'x', island: 'nonsense' });
    expect(readFakes(saved)).toEqual({ ...REAL, connection: 'offline' });
  });

  it('falls back to the real states for nothing saved or broken JSON', () => {
    expect(readFakes(null)).toEqual(REAL);
    expect(readFakes('{oops')).toEqual(REAL);
    expect(readFakes('[1]')).toEqual(REAL);
  });
});
