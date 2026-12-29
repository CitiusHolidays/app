import type { PlanStop, TripPlan } from '@citius/backend/customer';

import { upNextText } from '@/features/trips/card-text';
import { upNext } from '@/features/trips/up-next';
import { createI18n } from '@/i18n/create-i18n';
import { languageFor } from '@/i18n/languages';
import { seedDetail } from '@/specimens/seed';

import { planSchedule } from './plan-schedule';
import { upNextWords } from './up-next-words';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));

const i18n = createI18n(languageFor('en')!);
const TODAY = new Date(2026, 11, 11).getTime();

function wordsFor(seed: string, clock: string, change: (plan: TripPlan) => TripPlan = (plan) => plan) {
  const { plan, trip } = seedDetail(seed, TODAY)!;
  const choice = upNext(planSchedule(change(plan!), trip, TODAY).steps, { phase: trip.phase }, TODAY);
  const [hours, minutes] = clock.split(':').map(Number);
  return choice && upNextWords(i18n, choice, hours! * 60 + minutes!);
}

describe("the up-next card, from the plan's own days", () => {
  it('leads a trip not started with its first stop, and how far away it is', () => {
    expect(wordsFor('seed-planAhead', '09:00')).toMatchObject({
      after: 'After that: Houseboat check-in on Dal Lake',
      day: false,
      figure: '14:20',
      figureNote: 'In 9\u00a0days',
      label: 'Up next',
      title: 'Arrive in Srinagar',
    });
  });

  it('moves on from stop to stop through the day, with where to meet and the note', () => {
    expect(wordsFor('seed-planToday', '08:00')).toMatchObject({ figure: '08:30', meeting: 'Meeting point: Hotel lobby', rest: null });
    expect(wordsFor('seed-planToday', '08:30')).toMatchObject({
      after: 'After that: 13:00 Lunch in the meadow',
      figure: '10:15',
      figureNote: 'today',
      label: 'Today',
      meeting: 'Meeting point: Gondola base station',
      rest: 'Carry warm clothes.',
      title: 'Gulmarg gondola to Kongdoori',
    });
  });

  it('says the last stop is on now, then leads with the day once the last time has passed', () => {
    expect(wordsFor('seed-planToday', '20:30')).toMatchObject({ after: 'After that: Day\u00a04: Pahalgam', figure: '20:00', figureNote: null, label: 'Now' });
    expect(wordsFor('seed-planLate', '09:00')).toMatchObject({ after: 'After that: Day\u00a04: Pahalgam', day: true, figure: 'Day\u00a03', label: 'Today', rest: null, title: 'Gulmarg' });
  });

  describe('while a stop is on', () => {
    const blank = { endTime: null, mapPlace: null, meetingPoint: null, note: null };
    const today = (stops: PlanStop[]) => (plan: TripPlan) => ({ ...plan, days: plan.days!.map((day) => (day.day === 3 ? { ...day, stops } : day)) });
    const conference = { ...blank, endTime: '13:00', id: 'a', meetingPoint: 'Hotel lobby', place: 'Conference', time: '09:30' };
    const visit = { ...blank, id: 'b', place: 'Fort visit', time: '15:00' };
    const dinner = { ...blank, id: 'c', place: 'Beach dinner', time: null };

    it('keeps one with an end, and where to meet, until that end', () => {
      const plan = today([conference, visit]);
      const on = { after: 'After that: 15:00 Fort visit', figure: '09:30', figureNote: null, label: 'Now', meeting: 'Meeting point: Hotel lobby', title: 'Conference' };
      expect(wordsFor('seed-planToday', '09:29', plan)).toMatchObject({ ...on, figureNote: 'today', label: 'Today' });
      expect(wordsFor('seed-planToday', '09:30', plan)).toMatchObject(on);
      expect(wordsFor('seed-planToday', '12:59', plan)).toMatchObject(on);
      expect(wordsFor('seed-planToday', '13:00', plan)).toMatchObject({ after: 'After that: Day\u00a04: Pahalgam', figure: '15:00', label: 'Today', meeting: null, title: 'Fort visit' });
    });

    it('keeps it while a stop with only a start comes and goes inside it', () => {
      const tea = { ...blank, id: 'd', place: 'Tea', time: '11:00' };
      const plan = today([conference, tea, visit]);
      expect(wordsFor('seed-planToday', '10:00', plan)).toMatchObject({ after: 'After that: 11:00 Tea', title: 'Conference' });
      expect(wordsFor('seed-planToday', '11:05', plan)).toMatchObject({ after: 'After that: 15:00 Fort visit', label: 'Now', title: 'Conference' });
    });

    it('gives way to the next timed stop when it has only a start', () => {
      const plan = today([{ ...conference, endTime: null }, visit]);
      expect(wordsFor('seed-planToday', '09:30', plan)).toMatchObject({ figure: '15:00', label: 'Today', title: 'Fort visit' });
    });

    it('is not pushed off by a last stop with no time', () => {
      const plan = today([conference, visit, dinner]);
      expect(wordsFor('seed-planToday', '15:00', plan)).toMatchObject({ after: 'After that: Beach dinner', figure: '15:00', label: 'Now', title: 'Fort visit' });
      // Two hours on, a stop with no end is taken as done.
      expect(wordsFor('seed-planToday', '17:00', plan)).toMatchObject({ day: true, figure: 'Day\u00a03', label: 'Today', title: 'Beach dinner' });
    });

    it('keeps one that runs past midnight for the rest of the day', () => {
      const plan = today([visit, { ...blank, endTime: '01:00', id: 'e', place: 'Gala night', time: '22:00' }]);
      expect(wordsFor('seed-planToday', '21:59', plan)).toMatchObject({ figure: '22:00', label: 'Today' });
      for (const clock of ['22:00', '23:59']) {
        expect(wordsFor('seed-planToday', clock, plan)).toMatchObject({ after: 'After that: Day\u00a04: Pahalgam', figure: '22:00', label: 'Now', title: 'Gala night' });
      }
    });
  });

  it('says nothing of a stop gone by on a day with no title', () => {
    const words = wordsFor('seed-planLate', '09:00', (plan) => ({ ...plan, days: plan.days!.map((day) => ({ ...day, title: null })) }));
    expect(words).toMatchObject({ figure: 'Day\u00a03', rest: null, title: null });
  });

  it('leads a day with no times by its own name', () => {
    const words = wordsFor('seed-planToday', '09:00', (plan) => ({
      ...plan,
      days: plan.days!.map((day) => ({ ...day, stops: day.stops.map((stop) => ({ ...stop, time: null })) })),
    }));
    expect(words).toMatchObject({ day: true, figure: 'Day\u00a03', rest: 'Coaches leave Srinagar. Gulmarg gondola to Kongdoori. Lunch in the meadow. Dinner on the houseboat.', title: 'Gulmarg' });
  });

  it('shows nothing once the trip is over', () => {
    expect(wordsFor('seed-planDone', '09:00')).toBeNull();
  });

  it('keeps the words read out of a plan sent as text', () => {
    const { plan, trip } = seedDetail('seed-kashmir', TODAY)!;
    const choice = upNext(planSchedule(plan, trip, TODAY).steps, { phase: 'ongoing' }, TODAY)!;
    expect(upNextWords(i18n, choice, 600)).toEqual({ ...upNextText(i18n, choice), day: true, meeting: null });
  });
});
