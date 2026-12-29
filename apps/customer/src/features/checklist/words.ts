import type { TripStage } from '@/features/trips/model';
import type { I18n } from '@/i18n/i18n';

import { type Checklist, type ChecklistPerson, type ChecklistRow, type CitiusStatus, type Due, dueDay, firstName, rowKey } from './model';
import { type Planned, PLANNED_PREFIX, type Reminder } from './reminders';

/** "Overdue, was due Wed, 9 Dec", "Due tomorrow", "Due in 2 days, Sun, 13 Dec", "Due Tue, 22 Dec". */
export function dueText(i18n: I18n, { day, days, kind }: Due) {
  const date = i18n.weekday(day);
  if (kind === 'overdue') return i18n.t('checklist.overdue', { date });
  if (days === 0) return i18n.t('checklist.dueToday');
  if (days === 1) return i18n.t('checklist.dueTomorrow');
  return kind === 'soon' ? i18n.tn('checklist.dueSoon', days, { date }) : i18n.t('checklist.due', { date });
}

const PLAIN = { confirmed: 'checklist.confirmed', notConfirmed: 'checklist.notConfirmed', notRecorded: 'doc.notRecorded' } as const;

export function statusText(i18n: I18n, status: CitiusStatus) {
  if (status.kind === 'notNeeded') return i18n.t('checklist.notNeeded');
  if (status.kind === 'plain') return i18n.t(PLAIN[status.word]);
  return i18n.tWord(`status.${status.source}.${status.word}`, status.word);
}

/** "Asha", "Asha and Mira", "Asha, Mira and Dev". */
function namesText(i18n: I18n, names: readonly string[]) {
  const [first = '', second, ...more] = names;
  if (second === undefined) return first;
  if (!more.length) return i18n.t('trip.partyTwo', { first, second });
  return i18n.t('trip.partyMany', { last: names.at(-1) ?? '', names: names.slice(0, -1).join(', ') });
}

export const personName = (i18n: I18n, person: Pick<ChecklistPerson, 'fullName'>) => person.fullName ?? i18n.t('checklist.traveller');

/** Everyone on the list by first name, for "Asha and Mira are ready"; null when one of them has no name to say. */
export function readyNames(i18n: I18n, { people }: Pick<Checklist, 'people'>) {
  const names = people.map((person) => (person.fullName ? firstName(person.fullName) : null));
  return names.every((name) => name !== null) && names.length ? namesText(i18n, names) : null;
}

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

/** "You leave in 12 days."; nothing once the trip has begun, or while its dates are not known. */
export function leavingText(i18n: I18n, { timing }: TripStage) {
  if (timing.kind !== 'countdown') return null;
  if (timing.days === 0) return i18n.t('checklist.leaveToday');
  return timing.days === 1 ? i18n.t('checklist.leaveTomorrow') : i18n.tn('checklist.leaveIn', timing.days);
}

/** "You leave on Wed, 23 Dec.", for a trip still to come. */
export function leavingOnText(i18n: I18n, { phase }: TripStage, start: string | null) {
  const day = dueDay(start);
  return phase === 'upcoming' && day !== null ? i18n.t('checklist.leaveOn', { date: i18n.weekday(day) }) : null;
}

function clockText(i18n: I18n, at: number) {
  return new Intl.DateTimeFormat(i18n.language.intl, { hour: 'numeric', hour12: true, minute: '2-digit' }).format(new Date(at));
}

/** "Next: tomorrow at 9:00 am. Pack for cold evenings". */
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
