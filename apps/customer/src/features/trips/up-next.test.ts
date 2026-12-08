import { tripSchedule } from '@citius/core/src/schedule';

import { planStart, stepTitle, upNext } from './up-next';

const PLAN = 'Day 1: Arrive in Srinagar.\nDay 2: Shikara on Dal Lake.\nDay 3: Gulmarg gondola\nLunch in the meadow.\nDay 4: Pahalgam.';
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10).getTime();

describe('up next', () => {
  it('leads with today, and the day after it, while the trip is under way', () => {
    const now = at(2026, 12, 9);
    const { steps } = tripSchedule(PLAN, '2026-12-07', '2026-12-10', now);
    const choice = upNext(steps, { phase: 'ongoing' }, now);
    expect(choice?.kind).toBe('today');
    if (choice?.kind !== 'today') return;
    expect(choice.step.dayLabel).toBe('Day 3');
    expect(choice.next?.dayLabel).toBe('Day 4');
  });

  it('has no next day on the last day', () => {
    const now = at(2026, 12, 10);
    const { steps } = tripSchedule(PLAN, '2026-12-07', '2026-12-10', now);
    expect(upNext(steps, { phase: 'ongoing' }, now)).toMatchObject({ kind: 'today', next: null });
  });

  it('leads with the first day, and how far away it is, before the trip starts', () => {
    const now = at(2026, 12, 1);
    const { steps } = tripSchedule(PLAN, '2026-12-07', '2026-12-10', now);
    expect(upNext(steps, { phase: 'upcoming' }, now)).toMatchObject({ daysAway: 6, kind: 'next', step: { dayLabel: 'Day 1' } });
  });

  it('uses the travel dates when the plan has no days yet', () => {
    const now = at(2026, 12, 8);
    const { steps } = tripSchedule('A week in Kashmir.', '2026-12-07', '2026-12-10', now);
    expect(upNext(steps, { phase: 'ongoing' }, now)).toMatchObject({ kind: 'today', step: { dayLabel: 'Day 2', text: '' } });
  });

  it('shows nothing for a finished trip or a plan with no dated days', () => {
    const now = at(2026, 12, 20);
    expect(upNext(tripSchedule(PLAN, '2026-12-07', '2026-12-10', now).steps, { phase: 'past' }, now)).toBeNull();
    expect(upNext(tripSchedule(PLAN, '', '', now).steps, { phase: 'upcoming' }, now)).toBeNull();
  });

  it('titles a day by its first line', () => {
    expect(stepTitle({ text: 'Gulmarg gondola\nLunch in the meadow.' })).toBe('Gulmarg gondola');
    expect(stepTitle({ text: 'Arrive in Srinagar.' })).toBe('Arrive in Srinagar');
  });
});

describe('where the plan opens', () => {
  const steps = (states: string[]) => states.map((state) => ({ state: state as 'current' | 'done' | 'upcoming' }));

  it('opens on today', () => {
    expect(planStart(steps(['done', 'done', 'current', 'upcoming', 'upcoming', 'upcoming']), 'ongoing')).toBe(2);
  });

  it('opens on the first day of a trip not started yet', () => {
    expect(planStart(steps(['upcoming', 'upcoming']), 'upcoming')).toBe(0);
  });

  it('opens a finished trip on its first day', () => {
    expect(planStart(steps(['done', 'done', 'done', 'done']), 'past')).toBe(0);
  });
});
