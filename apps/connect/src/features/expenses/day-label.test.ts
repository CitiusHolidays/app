import { dayLabel } from './day-label';

describe('the expense date', () => {
  it('names today and yesterday, and shows other days by their date', () => {
    expect(dayLabel('2026-12-08', '2026-12-08')).toBe('Today · Tue 8 Dec');
    expect(dayLabel('2026-12-07', '2026-12-08')).toBe('Yesterday · Mon 7 Dec');
    expect(dayLabel('2026-11-30', '2026-12-01')).toBe('Yesterday · Mon 30 Nov');
    expect(dayLabel('2026-12-04', '2026-12-08')).toBe('Fri 4 Dec');
    expect(dayLabel('', '2026-12-08')).toBe('Choose a date');
  });
});
