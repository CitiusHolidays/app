import { CUSTOMER_ERRORS, customerApi, PARENTAL_CONSENT_TEXT_VERSION } from '@citius/backend/customer';
import type { createAppConvexClient } from '@citius/core';
import type { LiveStore } from '@citius/data';
import { haptic } from '@citius/ui';
import { randomUUID } from 'expo-crypto';

import { timesConnected } from '@/lib/connection';
import { logEvent } from '@/lib/safe-log';
import { isDue, later, type WaitingDeps } from '@/lib/waiting-rows';

import { type ConsentAction, type ConsentRefusal, consentRowKey, isOpen, type OpenConsent, type SavedConsent, settled, type SettledConsent } from './consent-row';
import { CONSENT_LIMIT_MS, consentKey, type End, overOwnConnection, running, show, signedInUser } from './consent-send';
import { serverCode } from './errors';

/**
 * Consent choices for a server that numbers them (`consentTurn`). A choice is saved on the phone, then sent once. With
 * no answer it is closed: the server says whether it counted, and refuses it from then on if it had not. Only the server
 * says that a choice did not count; until it does, the phone does not know. Nothing is ever sent a second time.
 */

type Convex = ReturnType<typeof createAppConvexClient>;

/** A call that ends without an answer when the parent signs out: null then. */
type Call = <T>(make: (convex: Convex) => Promise<T>, by: string) => Promise<End<T> | null>;

/** Runs the work for one child, which the sign-out ends (`dropConsentChoices`): `over` says so, and nothing is shown or saved after it. */
async function workOn(key: string, task: (call: Call, over: () => boolean) => Promise<void>) {
  let over = false;
  let end: () => void = () => undefined;
  running.set(key, () => {
    over = true;
    end();
  });
  const call: Call = (make, by) =>
    new Promise((resolve) => {
      const close = overOwnConnection(make, resolve, by);
      end = () => {
        close();
        resolve(null);
      };
    });
  try {
    await task(call, () => over);
  } finally {
    if (!over) running.delete(key);
  }
}

/** Where a choice's row is kept, for as long as the phone is not wiped. */
type Rows = Pick<WaitingDeps<SavedConsent>, 'hurry' | 'isCurrent' | 'remove' | 'save'>;

/** The codes that end a choice for good. Any other error to a close is a passing one: the choice stays open. */
const NOTHING_TO_CLOSE = new Set<unknown>([
  CUSTOMER_ERRORS.accountDeleted,
  CUSTOMER_ERRORS.consentChoiceInvalid,
  CUSTOMER_ERRORS.consentNotGuardian,
  CUSTOMER_ERRORS.consentRequestReused,
]);

function refusal(error: unknown): ConsentRefusal | null {
  const code = serverCode(error);
  if (code === CUSTOMER_ERRORS.consentNotGuardian) return { kind: 'guardian' };
  return code === CUSTOMER_ERRORS.consentTextVersion ? { kind: 'wording', version: PARENTAL_CONSENT_TEXT_VERSION } : null;
}

/** Closes a choice: what became of it, or null when there is no child or trip left for it to count for. */
async function closeOrRead(convex: Convex, row: OpenConsent): Promise<SettledConsent | null> {
  const { minorTravellerId, requestId, seenTurn, tripId } = row;
  try {
    return settled(row, await convex.mutation(customerApi.closeParentalConsentChoice.ref, { minorTravellerId, requestId, seenTurn, tripId }));
  } catch (error) {
    if (!NOTHING_TO_CLOSE.has(serverCode(error))) throw error;
    logEvent('trip.consent-nothing-to-close', error);
  }
  const trip = await convex.query(customerApi.getMyTrip.ref, { referenceNow: Date.now(), tripId });
  const minor = trip?.minors.find(({ travellerId }) => travellerId === minorTravellerId);
  if (!minor) return null;
  // The trip lists the child, so the parent may choose for them now.
  const refused = row.refused?.kind === 'guardian' ? null : row.refused;
  return settled({ ...row, refused }, { consent: minor.consent, consentTurn: minor.consentTurn ?? seenTurn, outcome: 'not_counted' });
}

/** Asks the server what became of an open choice, and saves what it said, or when to ask again. Whether it is still open. */
async function close(call: Call, row: OpenConsent, { hurry, isCurrent, remove, save }: Rows) {
  const { minorTravellerId, tripId } = row;
  const rowKey = consentRowKey(tripId, minorTravellerId);
  const end = await call((convex) => closeOrRead(convex, row), row.by);
  if (!end) return false;
  show(consentKey(tripId, minorTravellerId), null);
  if (!isCurrent()) return false;
  if (end.kind !== 'answered') {
    void save(rowKey, later(row, Date.now(), hurry));
    return true;
  }
  if (end.value) void save(rowKey, end.value);
  else void remove(rowKey);
  return false;
}

export interface ConsentTap {
  action: ConsentAction;
  minorTravellerId: string;
  /** The turn on the screen when the parent was asked. */
  seenTurn: number;
  tripId: string;
}

const savedAt = (store: LiveStore, rowKey: string) => (store.snapshot(rowKey)?.value ?? null) as SavedConsent | null;

const saveFirst = (store: LiveStore, rowKey: string, row: OpenConsent) =>
  store.setOnDisk(rowKey, row).then(
    () => true,
    (error: unknown) => {
      logEvent('trip.consent-not-saved', error);
      return false;
    }
  );

/** Saves a parent's choice for one child, then sends it. Does nothing while an earlier one for that child is open. */
export async function chooseConsentAtTurn(store: LiveStore, { action, minorTravellerId, seenTurn, tripId }: ConsentTap) {
  const key = consentKey(tripId, minorTravellerId);
  const rowKey = consentRowKey(tripId, minorTravellerId);
  const before = savedAt(store, rowKey);
  if (running.has(key) || isOpen(before)) return;
  const by = signedInUser();
  const choice = { requestId: randomUUID(), seenTurn };
  const rows: Rows = { isCurrent: store.fence(), remove: (at) => store.remove(at), save: (at, row) => store.set(at, row) };
  let limit: ReturnType<typeof setTimeout> | undefined;
  show(key, { action, kind: 'sending' });
  await workOn(key, async (call, over) => {
    const row: OpenConsent | null = by
      ? { ...choice, action, attempts: 0, by, held: before?.held ?? null, kind: 'open', minorTravellerId, nextAttemptAt: Date.now(), refused: null, tripId }
      : null;
    const saved = row !== null && (await saveFirst(store, rowKey, row));
    if (over()) return;
    if (!saved) return show(key, { action, kind: 'failed' });
    if (!rows.isCurrent()) return show(key, null);
    // The parent is told in time that it is not known yet; closing the choice goes on behind it.
    limit = setTimeout(() => show(key, null), CONSENT_LIMIT_MS);
    const end = await call(
      (convex) => convex.mutation(customerApi.setParentalConsent.ref, { action, choice, minorTravellerId, textVersion: PARENTAL_CONSENT_TEXT_VERSION, tripId }),
      row.by
    );
    if (!end) return;
    if (end.kind !== 'answered' || !end.value) {
      // An earlier copy may have landed even when the server refused this one, so only closing it tells.
      const refused = end.kind === 'refused' ? refusal(end.error) : null;
      const sent = { ...row, refused };
      if (refused && rows.isCurrent()) void rows.save(rowKey, sent);
      // The runtime leaves a choice alone while its tap is at work, so a line that is back meanwhile is made use of here.
      let before: number;
      do before = timesConnected();
      while ((await close(call, sent, rows)) && timesConnected() > before);
      return;
    }
    show(key, null);
    if (!rows.isCurrent()) return;
    const done = settled(row, end.value);
    if (!done.missed) haptic('success');
    void rows.save(rowKey, done);
  }).finally(() => clearTimeout(limit));
}

/** Closes every choice that is due and that no tap is still sending. The children do not wait for one another. */
export async function closeOpenChoices(keys: readonly string[], deps: WaitingDeps<SavedConsent>) {
  const person = signedInUser();
  await Promise.all(
    keys.map(async (rowKey) => {
      const row = deps.current(rowKey);
      if (!row) return;
      // Left by someone else on this phone: not theirs to see or to close.
      if (person !== null && row.by !== person) return deps.remove(rowKey);
      const key = consentKey(row.tripId, row.minorTravellerId);
      if (!isOpen(row) || running.has(key) || !isDue(row, deps)) return;
      await workOn(key, async (call) => void (await close(call, row, deps)));
    })
  );
}

/** A choice that did not count is not told of again (`toldOf`), nor when an older trip is read later. */
export function forgetMissed(store: LiveStore, tripId: string, minorTravellerId: string) {
  const rowKey = consentRowKey(tripId, minorTravellerId);
  const row = savedAt(store, rowKey);
  if (row?.kind === 'settled' && row.missed) void store.set(rowKey, { ...row, missed: null });
}
