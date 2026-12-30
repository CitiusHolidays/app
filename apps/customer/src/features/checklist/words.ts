import type { TripStage } from '@/features/trips/model';
import type { I18n } from '@/i18n/i18n';

import { type ChecklistPerson, type ChecklistRow, type CitiusStatus, type Due, firstName, rowKey } from './model';
import { type Planned, PLANNED_PREFIX, type Reminder } from './reminders';

/** "Was due Wed, 9 Dec", "Due tomorrow", "Due in 2 days", "Due Tue, 22 Dec". */
export function dueText(i18n: I18n, { day, days, kind }: Due) {
  const date = i18n.weekday(day);
  if (kind === 'overdue') return i18n.t('checklist.overdue', { date });
  if (days === 0) return i18n.t('checklist.dueToday');
  if (days === 1) return i18n.t('checklist.dueTomorrow');
  return kind === 'soon' ? i18n.tn('checklist.dueSoon', days) : i18n.t('checklist.due', { date });
}

const PLAIN = { confirmed: 'checklist.confirmed', notConfirmed: 'checklist.notConfirmed', notRecorded: 'doc.notRecorded' } as const;

/** The same for a screen reader, which does not see the mark: "Late, was due Wed, 9 Dec". */
export const dueSpoken = (i18n: I18n, due: Due) => (due.kind === 'overdue' ? i18n.t('checklist.overdueSpoken', { date: i18n.weekday(due.day) }) : dueText(i18n, due));

export function statusText(i18n: I18n, status: CitiusStatus) {
  if (status.kind === 'notNeeded') return i18n.t('checklist.notNeeded');
  if (status.kind === 'plain') return i18n.t(PLAIN[status.word]);
  return i18n.tWord(`status.${status.source}.${status.word}`, status.word);
}

export const personName = (i18n: I18n, person: Pick<ChecklistPerson, 'fullName'>) => person.fullName ?? i18n.t('checklist.traveller');

/** The words of a text, lower case and a space around each, so that a name is only found whole: "Om" is not in "Complete". */
const wholeWords = (text: string) => ` ${text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')} `;

/** Where a tick made here stands while Citius does not have it: held until there is a connection, or tried and not through yet. */
export function waitingText(i18n: I18n, row: Pick<ChecklistRow, 'tried' | 'waiting'>, offline: boolean) {
  if (!row.waiting) return null;
  if (offline) return i18n.t('checklist.willSend');
  return row.tried ? i18n.t('checklist.notSent') : null;
}

/**
 * A row's title away from its traveller's own card: a child's row says whose it is, unless
 * the title already does ("Passport for Mira", "Pack for Mira").
 */
export function titleFor(i18n: I18n, row: Pick<ChecklistRow, 'title' | 'travellerId'>, people: readonly ChecklistPerson[]) {
  const person = people.find((entry) => entry.travellerId === row.travellerId);
  if (!person?.fullName || (!person.isChild && people[0] === person)) return row.title;
  const name = firstName(person.fullName);
  return wholeWords(row.title).includes(wholeWords(name)) ? row.title : i18n.t('checklist.forPerson', { name, title: row.title });
}

/** The list's own page is "Before you go" until the trip begins. */
export const pageTitle = (i18n: I18n, phase: TripStage['phase'] | undefined) => i18n.t(phase === 'ongoing' || phase === 'past' ? 'checklist.titleBegun' : 'checklist.title');

/** "You leave in 12 days"; nothing once the trip has begun, or while its dates are not known. */
export function leavingText(i18n: I18n, { timing }: TripStage) {
  if (timing.kind !== 'countdown') return null;
  if (timing.days === 0) return i18n.t('checklist.leaveToday');
  return timing.days === 1 ? i18n.t('checklist.leaveTomorrow') : i18n.tn('checklist.leaveIn', timing.days);
}

function clockText(i18n: I18n, at: number) {
  return new Intl.DateTimeFormat(i18n.language.intl, { hour: 'numeric', hour12: true, minute: '2-digit' }).format(new Date(at));
}

/** "Tomorrow, 9:00 am: Pack for cold evenings". */
export function nextReminderText(i18n: I18n, next: Reminder | undefined, people: readonly ChecklistPerson[], today: number) {
  if (!next) return i18n.t('checklist.remindNone');
  const vars = { items: next.rows.map((row) => titleFor(i18n, row, people)).join(', '), time: clockText(i18n, next.at) };
  const day = new Date(next.at);
  const days = Math.round((new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime() - today) / 86_400_000);
  if (days === 0) return i18n.t('checklist.remindNextToday', vars);
  if (days === 1) return i18n.t('checklist.remindNextTomorrow', vars);
  return i18n.t('checklist.remindNextDay', { ...vars, date: i18n.weekday(next.at) });
}

/** The notification for one reminder. Its id is the trip and the day, so a moved date moves it. */
export function plannedNotification(i18n: I18n, trip: { destination: string; tripId: string }, reminder: Reminder, people: readonly ChecklistPerson[]): Planned {
  return {
    at: reminder.at,
    body: reminder.rows.map((row) => titleFor(i18n, row, people)).join(', '),
    id: `${PLANNED_PREFIX}${trip.tripId}:${reminder.rows[0]?.dueDate ?? reminder.at}`,
    rows: reminder.rows.map(rowKey),
    title: i18n.t('checklist.remindTitle', { place: trip.destination }),
    tripId: trip.tripId,
  };
}
