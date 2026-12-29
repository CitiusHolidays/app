import { type FinishedPartUpload, type HasReceipt, MAX_PART_UPLOAD_BYTES, PART_UPLOAD_ERRORS, type StartedPartUpload, type StartProofUploadArgs } from '@citius/backend';

import { isServerRefusal, refusalText } from '@/lib/refusal';

import type { ReceiptFile } from './outbox';

/**
 * A receipt sent in parts, for a line too slow or too shaky to carry it whole: the server keeps
 * each part it gets, so a dropped connection costs one part, and after a restart only the missing
 * ones are sent. The server says how large a part is and which are missing; nothing about that is
 * remembered here.
 */

/** Saved with an expense whose single upload failed without a refusal: how its receipt goes from then on. */
export interface PartsState {
  /** How often the server found the joined photo broken. */
  damaged: number;
  /** Parts do not work for this photo: it goes whole again. */
  gaveUp?: true;
  /** The server had an unfinished upload of this photo when it was last tried. */
  open?: true;
  /** The receipt on the server the person agreed to replace: that one and no other. */
  replaces?: string;
}

/** The receipt's bytes and their SHA-256 (64 lower-case hex digits), read from the phone. */
export interface ReceiptBytes {
  bytes: Uint8Array<ArrayBuffer>;
  sha256: string;
}

export interface PartPost {
  bytes: Uint8Array<ArrayBuffer>;
  index: number;
  signal: AbortSignal;
  token: string;
  uploadId: string;
}

export interface PartsDeps {
  finish: (uploadId: string) => Promise<FinishedPartUpload>;
  /**
   * Whether the expense may still be deleted while it is being sent: true while parts are going,
   * false from the moment the server is asked to attach the receipt.
   */
  interruptible: (can: boolean) => void;
  /** False once the phone's data was wiped (sign-out, another person). */
  isCurrent: () => boolean;
  /** How much of the receipt the server has, in whole percent; null once it goes whole after all. */
  onArrived: (percent: number | null) => void;
  online: () => boolean;
  /** Whether an expense that needs no parts is due: it is quick, and may pass between two parts. */
  othersDue: () => boolean;
  /**
   * Whether another expense here has an upload it can still finish, and so free its place, without
   * the person: only then is it worth waiting when too much is on the way.
   */
  othersOpen: () => boolean;
  /** Sends one part. Rejects when no answer came. */
  postPart: (part: PartPost) => Promise<{ body: string; status: number }>;
  readReceipt: (receipt: ReceiptFile) => Promise<ReceiptBytes>;
  start: (args: StartProofUploadArgs) => Promise<StartedPartUpload>;
  /** Aborted when the expense being sent was deleted, or this screen's data is gone. */
  stop: () => AbortSignal;
  /** The Convex token of the person who queued the expense; `renew` asks for a new one. */
  token: (renew: boolean) => Promise<string>;
}

/** What is being sent, and for which expense. */
export interface ReceiptSend {
  expenseId: string;
  receipt: ReceiptFile;
  replaces?: string;
}

/** The run was stopped from this phone. The expense is left exactly as it was saved. */
export class SendStopped extends Error {}

/** Another expense may pass now. The parts that arrived are kept, and the rest go right after it. */
export class SteppedAside extends Error {}

/** The line failed with the upload open on the server. */
export class PartsInterrupted extends Error {
  /** At least one more part had arrived, so the wait before the next try starts short again. */
  readonly headway: boolean;
  constructor(cause: unknown, headway: boolean) {
    super('The line failed while the parts were going', { cause });
    this.headway = headway;
  }
}

/** Half of the longest time a slow part was seen to take and still be accepted. */
export const PART_WAIT_MS = 180_000;
/** An upload that is gone (404) is started again once in a run, and missing parts are filled in this many rounds. */
const OPENINGS = 2;
const ROUNDS = 3;

/**
 * One request, asked only while the expense may still be sent, and given up when it is stopped or
 * `waitMs` is over. An answer that comes after a stop leads nowhere.
 */
async function ask<T>(deps: PartsDeps, request: (signal: AbortSignal) => Promise<T>, waitMs?: number): Promise<T> {
  const stop = deps.stop();
  const stopped = () => !deps.isCurrent() || stop.aborted;
  if (stopped()) throw new SendStopped('Stopped before the next request');
  if (!deps.online()) throw new TypeError('The connection was lost');
  const abandoned = new AbortController();
  let settle: () => void = () => undefined;
  const givenUp = new Promise<never>((_resolve, reject) => {
    const giveUp = (error: Error) => {
      reject(error);
      abandoned.abort();
    };
    const onStop = () => giveUp(new SendStopped('Stopped during a request'));
    const timer = waitMs === undefined ? undefined : setTimeout(() => giveUp(new TypeError('No answer in time')), waitMs);
    stop.addEventListener('abort', onStop);
    settle = () => {
      clearTimeout(timer);
      stop.removeEventListener('abort', onStop);
    };
  });
  try {
    const answer = await Promise.race([request(abandoned.signal), givenUp]);
    if (stopped()) throw new SendStopped('Stopped during a request');
    return answer;
  } finally {
    settle();
  }
}

/**
 * Only the server's own word that it has no such function. A crash is no such word: were it taken
 * for one, a receipt could be replaced, or an expense submitted, without asking.
 */
const unknownToServer = (error: unknown) => error instanceof Error && !isServerRefusal(error) && /Could not find public function/i.test(error.message);

/**
 * `cannot`: this server takes no receipts in parts, so nothing is known about the expense. The
 * others refuse no receipt either, and come only once the server has seen that none is in the way.
 */
type Opened = StartedPartUpload | { state: 'cannot' } | { state: 'invalid' } | { state: 'limit' } | { state: 'tooLarge' };

/**
 * Starts the upload, or picks it up where it stopped. It answers `finished` when this very photo is
 * already the expense's receipt, and `hasReceipt` when another one is there, before anything else.
 */
async function openUpload(send: ReceiptSend, file: { sha256: string; size: number }, deps: PartsDeps): Promise<Opened> {
  try {
    return await ask(deps, () =>
      deps.start({
        expenseId: send.expenseId,
        fileName: send.receipt.fileName,
        fileSize: file.size,
        mimeType: send.receipt.mimeType,
        ...(send.replaces ? { replaces: send.replaces } : null),
        sha256: file.sha256,
      })
    );
  } catch (error) {
    const said = refusalText(error);
    if (said === PART_UPLOAD_ERRORS.limit) return { state: 'limit' };
    if (said === PART_UPLOAD_ERRORS.invalid) return { state: 'invalid' };
    if (said === PART_UPLOAD_ERRORS.tooLarge) return { state: 'tooLarge' };
    if (unknownToServer(error)) return { state: 'cannot' };
    throw error;
  }
}

/** The hash of no photo: it stands in for one that is no longer on this phone. */
const NO_PHOTO = '0'.repeat(64);

/**
 * Which receipt the expense has on the server: this very photo (`finished`), another one
 * (`hasReceipt`) or `none`. `cannot`: this server has no way to ask. The photo is announced as larger
 * than parts take, because the server answers for a receipt that is there before it looks at the
 * size: so asking never leaves an empty upload open, which would hold a place for three days.
 */
export async function askForReceipt(send: ReceiptSend, deps: PartsDeps): Promise<HasReceipt | { state: 'cannot' | 'finished' | 'none' }> {
  let sha256 = NO_PHOTO;
  try {
    ({ sha256 } = await deps.readReceipt(send.receipt));
  } catch (error) {
    if (!isServerRefusal(error)) throw error;
  }
  const answer = await openUpload(send, { sha256, size: MAX_PART_UPLOAD_BYTES + 1 }, deps);
  switch (answer.state) {
    case 'cannot':
      return { state: 'cannot' };
    case 'finished':
    case 'hasReceipt':
      return answer;
    default:
      return { state: 'none' };
  }
}

/** The fields the part answers carry, or nothing when the body is not ours (a hotel's sign-in page, say). */
function answerIn(body: string): { error?: unknown; stored?: unknown } {
  try {
    const answer: unknown = JSON.parse(body);
    return typeof answer === 'object' && answer !== null ? answer : {};
  } catch {
    return {};
  }
}

async function sendPart(part: Omit<PartPost, 'signal' | 'token'>, deps: PartsDeps): Promise<'gone' | 'invalid' | 'kept'> {
  let renewed = false;
  for (;;) {
    const renew = renewed;
    const token = await ask(deps, () => deps.token(renew), PART_WAIT_MS);
    const { body, status } = await ask(deps, (signal) => deps.postPart({ ...part, signal, token }), PART_WAIT_MS);
    const { error, stored } = answerIn(body);
    if (status === 200 && stored === true) return 'kept';
    // Other bytes are kept for this part. Finishing compares the whole photo and decides.
    if (status === 409 && error === PART_UPLOAD_ERRORS.conflict) return 'kept';
    if (status === 404 && error === PART_UPLOAD_ERRORS.notFound) return 'gone';
    if ((status === 400 || status === 413) && error === PART_UPLOAD_ERRORS.invalid) return 'invalid';
    if (status === 403 && typeof error === 'string') throw Object.assign(new Error('The server refused the receipt'), { data: error });
    if (status !== 401 || renewed) throw new TypeError(`Part failed with status ${status}`);
    renewed = true;
  }
}

type Filled = Exclude<FinishedPartUpload, { state: 'incomplete' }> | { state: 'gone' } | { state: 'invalid' };

async function finishUpload(uploadId: string, deps: PartsDeps): Promise<FinishedPartUpload | { state: 'gone' }> {
  // From here the receipt may be on the expense, so a delete has to wait for the answer.
  deps.interruptible(false);
  try {
    return await ask(deps, () => deps.finish(uploadId));
  } catch (error) {
    const said = refusalText(error);
    if (said === PART_UPLOAD_ERRORS.notFound) return { state: 'gone' };
    // Convex renews its own token. The receipt is not refused: the next try asks again.
    if (said === PART_UPLOAD_ERRORS.unauthorized) throw new TypeError('The token ran out');
    throw error;
  }
}

/** Sends what is missing, one part at a time, and has the server join it. */
async function fillUpload(
  upload: Extract<StartedPartUpload, { state: 'open' }>,
  { bytes }: ReceiptBytes,
  deps: PartsDeps,
  onKept: () => void
): Promise<Filled> {
  const { partBytes, uploadId } = upload;
  const total = Math.ceil(bytes.byteLength / partBytes);
  const report = (missing: number) => deps.onArrived(Math.floor(((total - missing) / total) * 100));
  let missing = upload.missingParts;
  for (let round = 0; round < ROUNDS; round += 1) {
    deps.interruptible(true);
    report(missing.length);
    for (const [sent, index] of missing.entries()) {
      // A part goes before each such pause, so every run gets on.
      if (sent > 0 && deps.othersDue()) throw new SteppedAside('Another expense goes first');
      const answer = await sendPart({ bytes: bytes.slice(index * partBytes, (index + 1) * partBytes), index, uploadId }, deps);
      if (answer !== 'kept') return { state: answer };
      if (round === 0) onKept();
      report(missing.length - sent - 1);
    }
    const finished = await finishUpload(uploadId, deps);
    if (finished.state !== 'incomplete') return finished;
    missing = finished.missingParts;
  }
  throw new TypeError('Parts keep going missing');
}

/**
 * Sends the receipt in parts until the server has attached it, or says why not. `cannot` means
 * today's single upload is the way this time, `invalid` that the server found a part or the hash
 * malformed. A line that fails rejects, and so does too much on the way at once while something on
 * this phone can still make room: the expense waits and tries again.
 */
export async function sendInParts(send: ReceiptSend, deps: PartsDeps): Promise<HasReceipt | { state: 'cannot' | 'damaged' | 'finished' | 'invalid' }> {
  if (send.receipt.size > MAX_PART_UPLOAD_BYTES) return { state: 'cannot' };
  let kept = 0;
  let open = false;
  deps.interruptible(true);
  try {
    const file = await deps.readReceipt(send.receipt);
    for (let opening = 0; opening < OPENINGS; opening += 1) {
      deps.interruptible(true);
      const upload = await openUpload(send, { sha256: file.sha256, size: file.bytes.byteLength }, deps);
      if (upload.state === 'limit') {
        if (deps.othersOpen()) throw new TypeError('Too many receipts on the way');
        return { state: 'cannot' };
      }
      if (upload.state === 'tooLarge') return { state: 'cannot' };
      if (upload.state !== 'open') return upload;
      open = true;
      // Parts sent again for an upload that went missing are no headway.
      const filled = await fillUpload(upload, file, deps, () => (kept += opening === 0 ? 1 : 0));
      if (filled.state !== 'gone') return filled;
      kept = 0;
      open = false;
    }
    throw new TypeError('The upload went missing again');
  } catch (error) {
    if (!open || error instanceof SendStopped || error instanceof SteppedAside || isServerRefusal(error)) throw error;
    throw new PartsInterrupted(error, kept > 0);
  } finally {
    deps.interruptible(false);
  }
}
