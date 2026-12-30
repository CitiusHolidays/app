import { CUSTOMER_ERRORS, type FeedbackPhotoError } from '@citius/backend/customer';
import { ConvexError } from 'convex/values';

import { serverCode } from '@/features/trips/errors';
import type { MessageKey } from '@/i18n/locales/en';

/**
 * Why words or a photo did not go.
 * - network: no answer. offline: the phone has no connection. signIn: no valid sign-in just now.
 * - notYours, closed, alreadySent: Citius will not take it, now or later.
 * - wordsFirst: a photo came before its words. tooLarge, tooMany (too fast), missing: about one photo.
 * - says: Citius's own sentence, shown as it came.
 */
export type Problem = { code: ProblemCode } | { code: 'says'; text: string };
export type ProblemCode = 'alreadySent' | 'closed' | 'missing' | 'network' | 'notYours' | 'offline' | 'signIn' | 'tooLarge' | 'tooMany' | 'wordsFirst';

/** Nothing to try again: the answer would be the same. */
const FINAL: ReadonlySet<Problem['code']> = new Set(['closed', 'missing', 'notYours', 'says', 'tooLarge']);
/** True of every photo, not of one: the rest would get the same answer now. */
const FOR_ALL: ReadonlySet<Problem['code']> = new Set(['closed', 'notYours', 'offline', 'signIn', 'tooMany']);

export const isFinal = (problem: Problem | null) => problem !== null && FINAL.has(problem.code);
export const stopsAll = (problem: Problem) => FOR_ALL.has(problem.code);

/** Whether words refused like this can be sent again. A sentence is about the words, so changing them may help. */
export const wordsCanGo = (problem: Problem | null) => problem === null || problem.code === 'says' || !isFinal(problem);

function named(code: string | null): Problem | null {
  switch (code) {
    case CUSTOMER_ERRORS.unauthorized:
      return { code: 'signIn' };
    case CUSTOMER_ERRORS.feedbackNotYours:
      return { code: 'notYours' };
    case CUSTOMER_ERRORS.feedbackClosed:
      return { code: 'closed' };
    case CUSTOMER_ERRORS.feedbackAlreadySent:
      return { code: 'alreadySent' };
    case CUSTOMER_ERRORS.feedbackNotSent:
      return { code: 'wordsFirst' };
    default:
      return null;
  }
}

/** Why the words were refused, or `network` when no answer came. */
export function wordsProblem(error: unknown): Problem {
  const known = named(serverCode(error));
  if (known) return known;
  return error instanceof ConvexError && typeof error.data === 'string' && error.data.trim() ? { code: 'says', text: error.data } : { code: 'network' };
}

const BY_STATUS: Partial<Record<number, ProblemCode>> = { 401: 'signIn', 403: 'notYours', 409: 'wordsFirst', 410: 'closed', 413: 'tooLarge', 429: 'tooMany' };

/** Why a photo was refused, from the answer to its upload; null when it arrived. */
export function photoProblem(status: number, body: string): Problem | null {
  if (status >= 200 && status < 300) return null;
  const code = BY_STATUS[status];
  if (code) return { code };
  let sentence: unknown;
  try {
    sentence = (JSON.parse(body) as Partial<FeedbackPhotoError> | null)?.error;
  } catch {
    sentence = null;
  }
  if (status !== 400 || typeof sentence !== 'string' || !sentence.trim()) return { code: 'network' };
  return named(sentence) ?? { code: 'says', text: sentence };
}

/** What is said under "Not sent". */
export const WORDS_PROBLEM: Record<ProblemCode, MessageKey> = {
  alreadySent: 'feedback.elsewhereBody',
  closed: 'feedback.closedWords',
  missing: 'feedback.keptBody',
  network: 'feedback.keptBody',
  notYours: 'feedback.notYours',
  offline: 'feedback.offlineBody',
  signIn: 'feedback.signIn',
  tooLarge: 'feedback.keptBody',
  tooMany: 'signIn.tooMany',
  wordsFirst: 'feedback.keptBody',
};

/**
 * What stands at the foot of the form instead of the way to send, for the eye and for a screen reader
 * alike; null when there is nothing to say. `open`: Citius takes feedback. `unsure`: it has some, and
 * whether it is this is not known yet. `kept`: they did not go, and the body does not say that they are saved here.
 */
export function problemShown({ open, problem, unsure }: { open: boolean; problem: Problem | null; unsure: boolean }): { again: boolean; body: MessageKey | { text: string }; kept: boolean; title: MessageKey } | null {
  const again = open || unsure;
  const shown: Problem | null = !again ? { code: 'closed' } : (problem ?? (unsure ? { code: 'network' } : null));
  if (!shown) return null;
  const title = unsure ? 'feedback.unsureTitle' : again ? 'feedback.notSent' : 'feedback.closedTitle';
  const notSent = title === 'feedback.notSent';
  if (shown.code === 'says') return { again, body: { text: shown.text }, kept: notSent, title };
  const body = unsure && shown.code === 'network' ? 'feedback.unsureBody' : WORDS_PROBLEM[shown.code];
  return { again, body, kept: notSent && body !== 'feedback.keptBody' && body !== 'feedback.offlineBody', title };
}

/** What is said of a photo that did not go. */
export const PHOTO_PROBLEM: Record<ProblemCode, MessageKey> = {
  alreadySent: 'feedback.elsewhereBody',
  closed: 'feedback.closedPhoto',
  missing: 'feedback.photoMissing',
  network: 'feedback.photosKept_one',
  notYours: 'feedback.notYours',
  offline: 'feedback.photoOffline',
  signIn: 'feedback.signIn',
  tooLarge: 'feedback.photoTooLarge',
  tooMany: 'signIn.tooMany',
  wordsFirst: 'feedback.photoWordsFirst',
};
