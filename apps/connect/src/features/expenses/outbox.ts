import type { CreateExpenseArgs, ExpenseCategory, ExpenseCurrency, StaffApi } from '@citius/backend';
import type { FunctionArgs } from 'convex/server';

import { backoff, isServerRefusal, knownRefusal } from '@/lib/refusal';

import { askForReceipt, PartsInterrupted, type PartsDeps, type PartsState, type ReceiptSend, SendStopped, sendInParts, SteppedAside } from './receipt-parts';

/**
 * Queued expense submissions. Each item walks create → upload → attach → submit, and is saved
 * after every step so a crash or a dropped connection resumes where it stopped. The receipt file
 * stays on the device until the expense is submitted (`needsReceipt`); nothing here deletes it.
 *
 * The receipt is first sent whole. Once that failed without a refusal it goes in parts
 * (`receipt-parts.ts`), which the server attaches itself: `created` then leads to `attached`.
 */

type OutboxStage = 'queued' | 'created' | 'uploaded' | 'attached' | 'submitted';

export interface ExpenseDraft {
  amount: number;
  category: ExpenseCategory;
  currency: ExpenseCurrency;
  expenseDate: string;
  paidBy: string;
  particulars: string;
}

export interface ReceiptFile {
  fileName: string;
  mimeType: string;
  size: number;
  uri: string;
}

/** What every item carries, whatever its stage. */
interface OutboxBase {
  attempts: number;
  /**
   * Sent with the create as `clientRef` (the item's id). The server returns the first expense for
   * the same author and ref, so a create sent again after a timeout or an app kill files once.
   * Items queued by earlier versions have none until their create is sent.
   */
  clientRef?: string;
  createdAt: number;
  /**
   * Earlier versions set (and saved) this just before sending a create without `clientRef`. On
   * such an item the server may hold the expense under its notes ref only, so it is looked up first.
   */
  createStartedAt?: number;
  draft: ExpenseDraft;
  id: string;
  jobCardId: string;
  nextAttemptAt: number;
  /** Set once sending the receipt whole failed without a refusal: it goes in parts from then on. */
  parts?: PartsState;
  receipt: ReceiptFile;
  /** The staff member who queued it; only they may send it. */
  staffId: string;
  updatedAt: number;
  /**
   * Only ever on the disk: sending the receipt whole has begun. Read back, it says the app was
   * closed before that came to an end.
   */
  wholeBegun?: true;
}

/**
 * Where the item is in create → upload → attach → submit. Each stage carries exactly what the next
 * step needs: from `created` on there is a server expense, and only `uploaded` holds a storage id
 * (the server deletes the file once it is attached, or when it refuses it).
 */
type OutboxStep =
  | { expenseId?: undefined; keeps?: undefined; stage: 'queued'; storageId?: undefined }
  | { expenseId: string; keeps?: undefined; stage: 'created'; storageId?: undefined }
  | { expenseId: string; keeps?: undefined; stage: 'uploaded'; storageId: string }
  /** `keeps`: the receipt already on the server that the person chose over the phone's own photo. */
  | { expenseId: string; keeps?: string; stage: 'attached'; storageId?: undefined }
  | { expenseId: string; keeps?: undefined; stage: 'submitted'; storageId?: undefined };

type Pending = OutboxStep & { final?: undefined; otherReceipt?: undefined; problem?: undefined; status: 'pending' };
/**
 * Refused by the server, with plain words for the person. A refused upload starts again at `created`.
 * `final`: no further try can work, so there is only Delete.
 */
type Refused = Exclude<OutboxStep, { stage: 'uploaded' }> & { final?: true; otherReceipt?: undefined; problem: string; status: 'needsAttention' };
/** The expense has another receipt (`otherReceipt`), and only the person can say which one stays. */
type AsksWhichReceipt = Extract<OutboxStep, { stage: 'created' }> & { final?: undefined; otherReceipt: string; problem: string; status: 'needsAttention' };
type NeedsAttention = Refused | AsksWhichReceipt;
/** Only a submitted item is done. */
type Done = Extract<OutboxStep, { stage: 'submitted' }> & { final?: undefined; otherReceipt?: undefined; problem?: undefined; status: 'done' };

export type OutboxItem = OutboxBase & (Pending | NeedsAttention | Done);
export type PendingItem = Extract<OutboxItem, { status: 'pending' }>;

/** An expense as the server has it now. */
export interface ServerExpense {
  approved: boolean;
  receiptId: string | null;
  submitted: boolean;
}

export interface OutboxDeps {
  attachProof: (args: FunctionArgs<StaffApi['attachExpenseProof']['ref']>) => Promise<void>;
  createExpense: (args: CreateExpenseArgs) => Promise<string>;
  /**
   * Finds an expense an earlier version of the app created for the item (matched on the ref it
   * wrote into the notes). Only items sent before `clientRef` need it. Best effort: it searches a
   * bounded number of pages of the trip's expenses.
   */
  findExpenseByRef: (jobCardId: string, ref: string) => Promise<string | null>;
  generateUploadUrl: (expenseId: string) => Promise<string>;
  /** The expense on the server, or null when it is not there any more. */
  lookUp: (expenseId: string) => Promise<ServerExpense | null>;
  now: () => number;
  /** Sending in parts. Missing where it cannot be done (the web preview): receipts then always go whole. */
  parts?: PartsDeps;
  save: (item: OutboxItem) => Promise<void>;
  submitExpense: (expenseId: string) => Promise<void>;
  uploadReceipt: (url: string, receipt: ReceiptFile) => Promise<string>;
}

export const outboxKey = 'outbox:expenses';
const OTHER_RECEIPT = 'This expense already has another receipt.';
/** After this many joined photos the server found broken, the photo goes whole. */
const DAMAGED_LIMIT = 2;
const UNKNOWN_REFUSAL = 'The server did not accept this expense. Check the details and try again.';

/** The notes ref earlier versions wrote on each expense, so they could find it again. */
const refFor = (item: Pick<OutboxItem, 'id'>) => `Connect ref ${item.id}`;

export function createOutboxItem(input: {
  draft: ExpenseDraft;
  id: string;
  jobCardId: string;
  now: number;
  receipt: ReceiptFile;
  staffId: string;
}): Extract<OutboxItem, { stage: 'queued'; status: 'pending' }> {
  return {
    attempts: 0,
    clientRef: input.id,
    createdAt: input.now,
    draft: input.draft,
    id: input.id,
    jobCardId: input.jobCardId,
    nextAttemptAt: input.now,
    receipt: input.receipt,
    stage: 'queued',
    staffId: input.staffId,
    status: 'pending',
    updatedAt: input.now,
  };
}

/** Pending items whose time has come, queued by this staff member. Nobody sends another's. */
export function dueItems(items: OutboxItem[], now: number, staffId: string): PendingItem[] {
  return items.filter((item): item is PendingItem => item.staffId === staffId && item.status === 'pending' && item.nextAttemptAt <= now);
}

const goesInParts = (item: OutboxItem) => item.stage === 'created' && (item.parts ? !item.parts.gaveUp : item.wholeBegun === true);

/** Due items that need no parts: quick to send, so they may pass one whose receipt goes in parts. */
export function mayPass(items: OutboxItem[], now: number, staffId: string) {
  return dueItems(items, now, staffId).filter((item) => !goesInParts(item));
}

/**
 * Whether the item still needs its receipt photo on this phone: until the expense is submitted for
 * approval. From `attached` on the server holds the photo on the draft and a retried submit uses
 * it (nothing is uploaded again), but until the submit goes through the phone keeps its own copy:
 * a refused expense may have to be filed again, and the photo is then still at hand.
 */
export function needsReceipt(item: OutboxItem) {
  return item.stage !== 'submitted';
}

/** Whether another of this staff member's expenses has an upload in parts it can finish by itself. */
export function othersOpen(items: OutboxItem[], id: string | null, staffId: string) {
  return items.some(
    (item) => item.id !== id && item.staffId === staffId && item.status === 'pending' && goesInParts(item) && item.parts?.open === true
  );
}

/** A refused item goes back in the queue, due at once. Anything else is left as it is. */
export function retryNow(item: OutboxItem, now: number): OutboxItem {
  if (item.status !== 'needsAttention') return item;
  const { final: _final, otherReceipt: _asked, problem: _problem, status: _status, ...rest } = item;
  return { ...rest, attempts: 0, nextAttemptAt: now, status: 'pending', updatedAt: now };
}

/** Which receipt the person chose for an expense that already had one: the phone's photo, or the one there. */
export type ReceiptChoice = 'mine' | 'theirs';

/**
 * The person's answer to `OTHER_RECEIPT`, due at once. It counts for the receipt they were asked
 * about: if yet another one is there by the time the server is reached, they are asked again. Kept
 * at `attached`, an expense whose own photo is not wanted is submitted by earlier versions too.
 */
export function chooseReceipt(item: OutboxItem, choice: ReceiptChoice, now: number): OutboxItem {
  if (item.status !== 'needsAttention' || item.otherReceipt === undefined) return item;
  const { final: _final, otherReceipt, parts, problem: _problem, stage: _stage, status: _status, ...rest } = item;
  const base = { ...rest, attempts: 0, nextAttemptAt: now, status: 'pending' as const, updatedAt: now };
  return choice === 'theirs'
    ? { ...base, keeps: otherReceipt, stage: 'attached' }
    : { ...base, parts: { ...(parts ?? { damaged: 0 }), replaces: otherReceipt }, stage: 'created' };
}

/** The office was faster: no further try can work, and the expense can only be deleted from this phone. */
const FINAL_REFUSALS: [RegExp, string][] = [
  [/expense not found/i, 'This expense is no longer on the server. Add it again if you still need it.'],
  [/approved expenses/i, 'This expense is already approved, so its receipt can’t be changed.'],
];

/** Known server refusals, in words a tour manager can act on. Server text is never shown raw. */
const KNOWN_REFUSALS: [RegExp, string][] = [
  ...FINAL_REFUSALS,
  [/APP_PILOT_OFF/, 'This trip is not live in the app any more, so this expense was not sent. Give the receipt to Operations.'],
  [/reporting manager/i, 'No reporting manager is set for you. Ask HR to add one, then try again.'],
  [/not assigned to you|job card not found/i, 'This trip is no longer assigned to you.'],
  [/file type|mime/i, 'This receipt file type is not accepted. Take a new photo.'],
  [/15 MB|between 1 byte/i, 'This receipt file is too large. Take a new photo.'],
  [/receipt file missing/i, 'The receipt photo is no longer on this phone. Delete this expense and add it again.'],
  [/forbidden/i, 'Your account is not allowed to submit this expense.'],
];

export function refusalMessage(error: unknown) {
  return knownRefusal(error, KNOWN_REFUSALS, UNKNOWN_REFUSAL);
}

type Created = Extract<PendingItem, { stage: 'created' }>;
type Uploaded = Extract<PendingItem, { stage: 'uploaded' }>;
type Attached = Extract<PendingItem, { stage: 'attached' }>;

/** Stops the item until the person says which receipt stays. */
function askWhichReceipt(item: Created | Uploaded | Attached, otherReceipt: string): OutboxItem {
  const { keeps: _keeps, parts, storageId: _storageId, ...rest } = item;
  const { replaces: _replaces, ...state } = parts ?? { damaged: 0 };
  return { ...rest, otherReceipt, parts: state, problem: OTHER_RECEIPT, stage: 'created', status: 'needsAttention' };
}

const receiptAttached = ({ parts: _parts, storageId: _storageId, ...rest }: Created | Uploaded): OutboxItem => ({ ...rest, stage: 'attached' });

const sendOf = (item: Created | Uploaded | Attached): ReceiptSend => ({
  expenseId: item.expenseId,
  receipt: item.receipt,
  ...(item.parts?.replaces ? { replaces: item.parts.replaces } : null),
});

/** Today's way: one POST to a Convex upload address. */
async function uploadWhole(item: Created, deps: OutboxDeps): Promise<OutboxItem> {
  deps.parts?.onArrived(null);
  if (deps.parts && !item.parts) await deps.save({ ...item, wholeBegun: true });
  const url = await deps.generateUploadUrl(item.expenseId);
  const storageId = await deps.uploadReceipt(url, item.receipt);
  return { ...item, stage: 'uploaded', storageId };
}

async function uploadInParts(item: Created, state: PartsState, deps: OutboxDeps, parts: PartsDeps): Promise<OutboxItem> {
  const result = await sendInParts(sendOf(item), parts);
  switch (result.state) {
    case 'finished':
      return receiptAttached(item);
    case 'hasReceipt':
      return askWhichReceipt(item, result.attachmentId);
    case 'damaged': {
      const damaged = state.damaged + 1;
      return { ...item, parts: { ...state, damaged, ...(damaged >= DAMAGED_LIMIT ? { gaveUp: true } : null) } };
    }
    case 'invalid':
      return { ...item, parts: { ...state, gaveUp: true } };
    case 'cannot':
      return uploadWhole(item, deps);
  }
}

/**
 * What an expense that has its receipt still needs, from how it is on the server now, when an
 * earlier submit may have arrived without its answer or the person kept a receipt that was there.
 * Null: the submit goes ahead. Submitting an expense the manager has approved would start its
 * review again, and none may go for approval without a receipt.
 */
async function beforeSubmit(item: Attached, deps: OutboxDeps): Promise<OutboxItem | null> {
  const there = await deps.lookUp(item.expenseId);
  // Gone: the submit gets the server's own words for it.
  if (there === null) return null;
  const { keeps, ...rest } = item;
  if (there.receiptId === null) return { ...rest, parts: { damaged: 0 }, stage: 'created' };
  const theOne = keeps === undefined || there.receiptId === keeps;
  if (there.submitted && (theOne || there.approved)) return { ...rest, stage: 'submitted' };
  return theOne ? null : askWhichReceipt(item, there.receiptId);
}

/**
 * One step forward. Each case returns the next stage with exactly the fields that stage carries.
 * `resumed`: a run begins with this step, so an earlier try of it may have got further than the
 * phone knows.
 */
async function advance(item: PendingItem, deps: OutboxDeps, resumed: boolean): Promise<OutboxItem> {
  switch (item.stage) {
    case 'queued': {
      if (!item.clientRef && item.createStartedAt !== undefined) {
        // An earlier version sent this create without clientRef: the server may already hold it.
        const existing = await deps.findExpenseByRef(item.jobCardId, refFor(item));
        if (existing) {
          return { ...item, expenseId: existing, stage: 'created' };
        }
      }
      // Safe to resend as often as needed: the same clientRef always returns the same expense.
      const clientRef = item.clientRef ?? item.id;
      const expenseId = await deps.createExpense({
        amount: item.draft.amount,
        category: item.draft.category,
        clientRef,
        currency: item.draft.currency,
        expenseDate: item.draft.expenseDate,
        jobCardId: item.jobCardId,
        paidBy: item.draft.paidBy,
        particulars: item.draft.particulars,
      });
      return { ...item, clientRef, expenseId, stage: 'created' };
    }
    case 'created':
      return item.parts && !item.parts.gaveUp && deps.parts ? uploadInParts(item, item.parts, deps, deps.parts) : uploadWhole(item, deps);
    case 'uploaded': {
      // Attaching replaces whatever receipt is there without a word. After a failure (an attach may
      // have landed with its answer lost, and time has passed) the server is asked first.
      const there = item.parts && deps.parts ? await askForReceipt(sendOf(item), deps.parts) : null;
      if (there?.state === 'finished') return receiptAttached(item);
      if (there?.state === 'hasReceipt') return askWhichReceipt(item, there.attachmentId);
      await deps.attachProof({
        expenseId: item.expenseId,
        fileName: item.receipt.fileName,
        fileSize: item.receipt.size,
        mimeType: item.receipt.mimeType,
        storageId: item.storageId,
      });
      return receiptAttached(item);
    }
    case 'attached': {
      const { keeps, ...rest } = item;
      const instead = resumed || keeps !== undefined ? await beforeSubmit(item, deps) : null;
      if (instead) return instead;
      await deps.submitExpense(item.expenseId);
      return { ...rest, stage: 'submitted' };
    }
    case 'submitted':
      return { ...item, status: 'done' };
  }
}

/** The server said no: the item stops until the person retries or deletes it. */
function refused(item: PendingItem, error: unknown, now: number): OutboxItem {
  const why = { ...(knownRefusal(error, FINAL_REFUSALS, '') ? { final: true as const } : null), problem: refusalMessage(error) };
  if (item.stage === 'uploaded') {
    // The server deletes an uploaded file it refuses to attach, so a retry must upload again.
    const { storageId: _deleted, ...rest } = item;
    return { ...rest, ...why, stage: 'created', status: 'needsAttention', updatedAt: now };
  }
  return { ...item, ...why, status: 'needsAttention', updatedAt: now };
}

/** The line failed, or the server is busy: another try after a pause that grows until something gets through. */
function waitAndRetry(item: PendingItem, error: unknown, deps: OutboxDeps): OutboxItem {
  const now = deps.now();
  const interrupted = error instanceof PartsInterrupted;
  const attempts = interrupted && error.headway ? 1 : item.attempts + 1;
  const receiptFailed = deps.parts !== undefined && (item.stage === 'created' || item.stage === 'uploaded');
  const { open: _open, ...parts } = item.parts ?? { damaged: 0 };
  return {
    ...item,
    ...(receiptFailed ? { parts: { ...parts, ...(interrupted ? { open: true } : null) } } : null),
    attempts,
    nextAttemptAt: now + backoff(attempts),
    updatedAt: now,
  };
}

/**
 * One run over the queue: sends this staff member's due items one at a time, in queue order but
 * those that go in parts last, and saves each outcome. True when one of those stepped aside for an
 * expense that came due meanwhile: the queue is then to be run again at once. Sequential on purpose:
 * each item's saved stage is what a crash resumes from, and a sign-out (`isCurrent` turning false)
 * must stop the run before its next request.
 *
 * `claim(id)` is asked just before each item is sent: false skips it (it was deleted, or is waiting
 * to be deleted, since the run began). Once claimed, the item is the one being sent until
 * `release(id)`, which runs however the send ends.
 */
export async function drainOutbox(run: {
  claim?: (id: string) => boolean;
  deps: OutboxDeps;
  isCurrent: () => boolean;
  items: OutboxItem[];
  onSettled: (item: OutboxItem) => void;
  release?: (id: string) => void;
  staffId: string;
}): Promise<boolean> {
  const now = run.deps.now();
  const quick = mayPass(run.items, now, run.staffId);
  for (const item of [...quick, ...dueItems(run.items, now, run.staffId).filter(goesInParts)]) {
    if (!run.isCurrent()) return false;
    if (run.claim && !run.claim(item.id)) continue;
    try {
      const result = await processItem(item, run.deps);
      if (!run.isCurrent()) return false;
      await run.deps.save(result);
      run.onSettled(result);
      // Still due: it stepped aside. A failure would have to wait first.
      if (dueItems([result], run.deps.now(), run.staffId).length > 0) return true;
    } finally {
      run.release?.(item.id);
    }
  }
  return false;
}

/**
 * An item the app was closed on while its receipt went whole or was being attached: a try that
 * failed, though the app was not there to see it. It goes on as after any failed try.
 */
function afterClosing(item: OutboxItem, deps: OutboxDeps): OutboxItem {
  const { wholeBegun, ...rest } = item;
  const failed = deps.parts && !item.parts && item.status === 'pending' && (item.stage === 'uploaded' || (item.stage === 'created' && wholeBegun));
  return failed ? { ...rest, parts: { damaged: 0 } } : rest;
}

export async function processItem(start: OutboxItem, deps: OutboxDeps): Promise<OutboxItem> {
  const first = afterClosing(start, deps);
  let item = first;
  while (item.status === 'pending') {
    const current: PendingItem = item;
    try {
      item = { ...(await advance(current, deps, current === first)), updatedAt: deps.now() };
      if (item.status === 'pending') {
        await deps.save(item);
      }
    } catch (error) {
      if (error instanceof SendStopped) return current;
      if (error instanceof SteppedAside) {
        return { ...current, parts: { ...(current.parts ?? { damaged: 0 }), open: true }, updatedAt: deps.now() };
      }
      if (isServerRefusal(error)) {
        return refused(current, error, deps.now());
      }
      return waitAndRetry(current, error, deps);
    }
  }
  return item;
}

const STAGES: readonly OutboxStage[] = ['queued', 'created', 'uploaded', 'attached', 'submitted'];
const isStage = (value: unknown): value is OutboxStage => STAGES.some((stage) => stage === value);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);

function readParts(saved: unknown): PartsState | undefined {
  if (!isRecord(saved)) return undefined;
  const replaces = text(saved.replaces);
  return {
    damaged: typeof saved.damaged === 'number' ? saved.damaged : 0,
    ...(saved.gaveUp === true ? { gaveUp: true } : null),
    ...(saved.open === true ? { open: true } : null),
    ...(replaces ? { replaces } : null),
  };
}

/**
 * One saved item, checked where it comes off the disk. Earlier versions saved stage and status as
 * two loose fields, so a saved item may hold a combination the union rules out (a created item
 * without its expense id, an upload without its storage id). Each is moved back to the last stage
 * it can resume from; the server's clientRef replay makes repeating a step safe.
 */
function readItem(saved: unknown): OutboxItem | null {
  if (!isRecord(saved) || !text(saved.id) || !isRecord(saved.draft) || !isRecord(saved.receipt)) {
    return null;
  }
  const {
    expenseId: savedExpenseId,
    final: savedFinal,
    keeps: savedKeeps,
    otherReceipt: savedOther,
    parts: savedParts,
    problem: savedProblem,
    stage: savedStage,
    status: savedStatus,
    storageId: savedStorageId,
    ...base
  } = saved as unknown as Omit<OutboxBase, 'parts'> & Record<'expenseId' | 'final' | 'keeps' | 'otherReceipt' | 'parts' | 'problem' | 'stage' | 'status' | 'storageId', unknown>;
  const parts = readParts(savedParts);
  const rest: OutboxBase = parts ? { ...base, parts } : base;
  const keeps = text(savedKeeps);
  const otherReceipt = text(savedOther);
  const expenseId = text(savedExpenseId);
  const storageId = text(savedStorageId);
  const stage = isStage(savedStage) ? savedStage : 'queued';

  if (savedStatus === 'done') {
    return expenseId ? { ...rest, expenseId, stage: 'submitted', status: 'done' } : null;
  }
  let step: OutboxStep;
  if (!expenseId || stage === 'queued') step = { stage: 'queued' };
  else if (stage === 'uploaded' && storageId) step = { expenseId, stage, storageId };
  else if (stage === 'uploaded') step = { expenseId, stage: 'created' };
  else if (stage === 'attached' && keeps) step = { expenseId, keeps, stage };
  else step = { expenseId, stage };

  if (savedStatus === 'needsAttention') {
    const problem = text(savedProblem) ?? UNKNOWN_REFUSAL;
    const why = savedFinal === true ? { final: true as const, problem } : { problem };
    if (step.stage === 'created' && otherReceipt) return { ...rest, ...step, otherReceipt, problem, status: 'needsAttention' };
    // A refused upload's file is gone from the server, so it starts again from `created`.
    return step.stage === 'uploaded'
      ? { ...rest, ...why, expenseId: step.expenseId, stage: 'created', status: 'needsAttention' }
      : { ...rest, ...step, ...why, status: 'needsAttention' };
  }
  return { ...rest, ...step, status: 'pending' };
}

/** The saved outbox as typed items. Anything unreadable is left out rather than crashing the tab. */
export function readOutbox(saved: unknown): OutboxItem[] {
  if (!Array.isArray(saved)) return [];
  return saved.map(readItem).filter((item): item is OutboxItem => item !== null);
}
