import type { ChecklistItem, TripDetail } from '@citius/backend/customer';
import type { StatusKind } from '@citius/ui';

import { shownVisaStatus, statusKind } from '@/features/trips/model';
import { parseCalendarDay } from '@/lib/calendar-day';

/** One row as it is drawn: the server's item, with a tick made on this phone laid over it. */
export interface ChecklistRow extends ChecklistItem {
  /** Sent, but no answer came: it will be tried again. Only while `waiting`. */
  tried: boolean;
  /** A tick made on this phone that Citius does not have yet. */
  waiting: boolean;
}

/** One traveller's rows: what they tick themselves, and what only Citius can confirm. */
export interface ChecklistPerson {
  citius: ChecklistRow[];
  /** Null when no part of the trip names this traveller. */
  fullName: string | null;
  isChild: boolean;
  /** How many rows are not ready yet, Citius's own included. */
  left: number;
  own: ChecklistRow[];
  travellerId: string;
}

export interface Checklist {
  people: ChecklistPerson[];
  ready: number;
  rows: ChecklistRow[];
  total: number;
}

/** A row is only unique with its traveller: two people have the same "passport". */
export const rowKey = (row: Pick<ChecklistItem, 'id' | 'travellerId'>) => `${row.travellerId}:${row.id}`;

/** Done, or not needed for this traveller. */
export const isReady = (row: Pick<ChecklistItem, 'state'>) => row.state !== 'todo';

/** Only the traveller's own rows have a tick, and not one Citius has said is not needed. */
export const canTick = (row: Pick<ChecklistItem, 'kind' | 'state'>) => row.kind === 'traveller' && row.state !== 'not_needed';

type Party = Pick<TripDetail, 'documents' | 'me' | 'minors'>;

function person(party: Party, travellerId: string) {
  const minor = party.minors.find((row) => row.travellerId === travellerId);
  const document = party.documents.find((row) => row.travellerId === travellerId);
  const me = party.me?.travellerId === travellerId ? party.me : null;
  return { fullName: (me ?? minor ?? document)?.fullName ?? null, isChild: Boolean(minor) || document?.isMinor === true };
}

/** The rows by traveller, in the server's order: the caller first, then each child in their care. */
export function checklistOf(party: Party, rows: readonly ChecklistRow[]): Checklist {
  const people = new Map<string, ChecklistPerson>();
  for (const row of rows) {
    let entry = people.get(row.travellerId);
    if (!entry) {
      entry = { ...person(party, row.travellerId), citius: [], left: 0, own: [], travellerId: row.travellerId };
      people.set(row.travellerId, entry);
    }
    (row.kind === 'traveller' ? entry.own : entry.citius).push(row);
    if (!isReady(row)) entry.left += 1;
  }
  return { people: [...people.values()], ready: rows.filter(isReady).length, rows: [...rows], total: rows.length };
}

/** The document's own status word for a row that follows one; null when nothing is recorded, undefined for any other row. */
function documentStatus(row: Pick<ChecklistItem, 'source' | 'travellerId'>, documents: TripDetail['documents']) {
  if (!row.source) return undefined;
  const document = documents.find((entry) => entry.travellerId === row.travellerId);
  if (!document) return undefined;
  if (row.source === 'passport') return document.passportStatus;
  return row.source === 'visa' ? shownVisaStatus(document) : document.ticketStatus;
}

/** What a Citius row says: the document's own word, or whether Citius has confirmed it. */
export type CitiusStatus =
  | { kind: 'notNeeded' }
  | { kind: 'plain'; look: StatusKind; word: 'confirmed' | 'notConfirmed' | 'notRecorded' }
  | { kind: 'document'; look: StatusKind; source: NonNullable<ChecklistItem['source']>; word: string };

export function citiusStatus(row: Pick<ChecklistItem, 'source' | 'state' | 'travellerId'>, documents: TripDetail['documents']): CitiusStatus {
  if (row.state === 'not_needed') return { kind: 'notNeeded' };
  const done = row.state === 'done';
  const word = documentStatus(row, documents);
  // The row's state decides what is ready; the word only says where the document stands.
  if (word && row.source) return { kind: 'document', look: done ? 'good' : statusKind(word) === 'danger' ? 'danger' : 'neutral', source: row.source, word };
  if (done) return { kind: 'plain', look: 'good', word: 'confirmed' };
  return { kind: 'plain', look: 'neutral', word: word === null ? 'notRecorded' : 'notConfirmed' };
}

/** Local midnight of a due date, or null when there is none to read. */
export function dueDay(value: string | null) {
  const day = parseCalendarDay(value);
  return day ? new Date(day.year, day.month, day.day).getTime() : null;
}

/** When a row that is not ready is due. `soon` is today and the three days after it. */
export type Due = { day: number; days: number; kind: 'overdue' | 'soon' | 'later' };

const SOON_DAYS = 3;

/** `today` is the phone's own midnight. */
export function dueOf(row: Pick<ChecklistItem, 'dueDate' | 'state'>, today: number): Due | null {
  const day = isReady(row) ? null : dueDay(row.dueDate);
  if (day === null) return null;
  const days = Math.round((day - today) / 86_400_000);
  return { day, days, kind: days < 0 ? 'overdue' : days <= SOON_DAYS ? 'soon' : 'later' };
}

export const NEXT_SHOWN = 3;

/**
 * What the trip page shows of the list: the traveller's next things to do, and anything Citius
 * is late with, soonest due first. The rest of Citius's rows ask nothing of anyone, so they stay on the
 * list's own screen.
 */
export function nextRows(rows: readonly ChecklistRow[], today: number) {
  const day = (row: ChecklistRow) => dueDay(row.dueDate) ?? Number.POSITIVE_INFINITY;
  return rows
    .filter((row) => !isReady(row) && (row.kind === 'traveller' || dueOf(row, today)?.kind === 'overdue'))
    .sort((a, b) => (day(a) === day(b) ? 0 : day(a) - day(b)))
    .slice(0, NEXT_SHOWN);
}

export const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] ?? fullName;
