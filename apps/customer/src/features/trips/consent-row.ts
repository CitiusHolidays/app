import { type ConsentAnswer, type ConsentChoice, type ConsentState, PARENTAL_CONSENT_TEXT_VERSION, type TripDetail } from '@citius/backend/customer';

import type { MessageKey } from '@/i18n/locales/en';
import type { WaitingRow } from '@/lib/waiting-rows';

export type ConsentAction = 'granted' | 'withdrawn';

/**
 * A consent choice for one child: on its way to the server, refused or never sent (`failed`), or sent without an answer,
 * so the server may hold it (`unanswered`). Each child has its own, so one child's choice never touches another's.
 */
export interface ConsentChange {
  action: ConsentAction;
  kind: 'sending' | 'failed' | 'unanswered';
}

/** What the server said a child's consent is, and the turn it stood at: of two, the higher turn is newer. */
export type HeldConsent = Pick<ConsentAnswer, 'consent' | 'consentTurn'>;

interface SavedBase {
  /** The user id of whoever tapped. Nothing about the choice goes out as anyone else. */
  by: string;
  /** The server's last answer. It stays, so an older trip or the copy saved on the phone never puts the old state back. */
  held: HeldConsent | null;
  minorTravellerId: string;
  tripId: string;
}

/**
 * Why the server refused a choice, where the parent must be told: `guardian`: this account may not choose for the child
 * now (the trip is paused, access has ended, or they are no longer the guardian). `wording`: it no longer took the
 * wording the app then had.
 */
export type ConsentRefusal = { kind: 'guardian' } | { kind: 'wording'; version: string };

/** A tap the server has not answered for. Saved before it is sent, and closed, never sent again, when no answer comes. */
export interface OpenConsent extends ConsentChoice, SavedBase, WaitingRow {
  action: ConsentAction;
  kind: 'open';
  refused: ConsentRefusal | null;
}

export interface SettledConsent extends SavedBase {
  kind: 'settled';
  /** The choice that did not count, while the parent is to be told of it. */
  missed: Pick<OpenConsent, 'action' | 'refused'> | null;
}

/** One child's consent on this phone: one row, so an answer and the end of its choice are saved together or not at all. */
export type SavedConsent = OpenConsent | SettledConsent;

export const CONSENT_PREFIX = 'consent:choice:';
export const consentRowKey = (tripId: string, minorTravellerId: string) => `${CONSENT_PREFIX}${tripId}:${minorTravellerId}`;

export const isOpen = (row: SavedConsent | null | undefined): row is OpenConsent => row?.kind === 'open';

/** The row once the server has said what became of its choice. */
export function settled({ action, by, held, minorTravellerId, refused, tripId }: OpenConsent, answer: ConsentAnswer): SettledConsent {
  const newest = held && held.consentTurn > answer.consentTurn ? held : { consent: answer.consent, consentTurn: answer.consentTurn };
  const missed = answer.outcome === 'not_counted' && stillMissed(action, newest.consent) ? { action, refused } : null;
  return { by, held: newest, kind: 'settled', minorTravellerId, missed, tripId };
}

/** Whether a choice that did not count still leaves the parent with something to do. */
const stillMissed = (action: ConsentAction, consent: ConsentState) => (action === 'withdrawn' ? consent === 'granted' : consent !== 'granted');

export interface ShownConsent {
  /** It is the server's answer to a choice, and no trip read since then says the same or more. */
  answer: boolean;
  consent: ConsentState;
  /** Missing: the server does not number choices, or has not said so yet. */
  turn?: number;
  /** A trip saved from a server that did not number choices. This one may, so nothing is chosen before its own trip is in. */
  waits: boolean;
}

/** The consent to show: the server's answer or the trip, whichever has the higher turn. `live`: the trip is the server's own, not the saved copy. */
export function shownConsent({ consent, consentTurn }: TripDetail['minors'][number], saved: SavedConsent | undefined, live: boolean): ShownConsent {
  const held = saved?.held;
  if (consentTurn === undefined && live) return { answer: false, consent, waits: false };
  if (held && held.consentTurn > (consentTurn ?? -1)) return { answer: true, consent: held.consent, turn: held.consentTurn, waits: false };
  return { answer: false, consent, turn: consentTurn, waits: consentTurn === undefined };
}

/** The server already holds the choice, whatever became of its answer. */
export const isHeld = (change: ConsentChange | undefined, consent: ConsentState) => change?.action === consent;

/** What one child's row shows. The server's state wins over a choice that says the same. */
export function consentRow(change: ConsentChange | undefined, consent: ConsentState): 'idle' | ConsentChange['kind'] {
  return !change || isHeld(change, consent) ? 'idle' : change.kind;
}

/**
 * The choice that did not count, for as long as the parent is to be told of it: until consent is what they wanted, or
 * a newer choice was made since, whatever it was.
 */
export function toldOf(saved: SavedConsent | undefined, { consent, turn }: ShownConsent) {
  if (saved?.kind !== 'settled' || !saved.missed || !stillMissed(saved.missed.action, consent)) return null;
  return turn !== undefined && saved.held && turn > saved.held.consentTurn ? null : saved.missed;
}

/** The line under a child's button, if there is something to say. */
export function consentLine(change: ConsentChange | undefined, saved: SavedConsent | undefined, shown: ShownConsent): MessageKey | null {
  if (change?.kind === 'sending') return null;
  if (isOpen(saved)) return 'trip.consentUnknown';
  if (consentRow(change, shown.consent) === 'failed') return change?.action === 'withdrawn' ? 'trip.consentNotWithdrawn' : 'trip.consentFailed';
  const missed = toldOf(saved, shown);
  if (!missed) return null;
  // A trip lists only the children its reader may choose for, so one read after the refusal ends it.
  if (missed.action === 'withdrawn') return missed.refused?.kind === 'guardian' && shown.answer ? 'trip.consentContact' : 'trip.consentStillOn';
  // An update brings the wording the server takes.
  return missed.refused?.kind === 'wording' && missed.refused.version === PARENTAL_CONSENT_TEXT_VERSION ? 'trip.consentUpdateApp' : 'trip.consentFailed';
}
