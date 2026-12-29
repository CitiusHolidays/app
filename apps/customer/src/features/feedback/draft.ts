import { FEEDBACK_CATEGORIES, type FeedbackCategory, type FeedbackComments, type TripFeedbackStatus } from '@citius/backend/customer';

import { type Problem, wordsCanGo } from './problems';

export interface DraftPhoto {
  id: string;
  /** The file's own name in the feedback photos folder: iOS may move the folder itself when the app is updated. Empty once the file has been deleted. */
  name: string;
  /** Why it did not go; null while it has not been tried. */
  problem: Problem | null;
  sent: boolean;
}

/**
 * A traveller's feedback for one trip, as the phone keeps it from the first letter until all of it has arrived.
 */
export interface FeedbackDraft {
  /**
   * Words sent without an answer coming back. Citius may have them, so they are asked about again,
   * exactly as they were, when it says there is feedback already. Once the words have arrived, the
   * one version Citius has, for as long as it is needed.
   */
  asked: FeedbackComments[];
  /** How many questions were answered in the words that arrived. */
  answered: number;
  /** What the traveller wrote, as it stands now. It can be newer than what arrived (`newerWords`). */
  comments: FeedbackComments;
  /** Made once, when the form opens, and sent with every try: it is how Citius knows a retry from a second answer. */
  id: string;
  photos: DraftPhoto[];
  /** Why the words did not go. */
  problem: Problem | null;
  /** elsewhere: Citius has feedback from this traveller already, and it is not this one. */
  words: 'arrived' | 'elsewhere' | 'writing';
}

const NO_WORDS: FeedbackComments = { food: '', hotel: '', improvements: '', itinerary: '', overall: '', whatWentWell: '' };

export function newDraft(id: string): FeedbackDraft {
  return { answered: 0, asked: [], comments: NO_WORDS, id, photos: [], problem: null, words: 'writing' };
}

export const draftKey = (tripId: string) => `feedback:draft:${tripId}`;

/** The draft the phone kept, or null when there is none (or it is not one this build can read). */
export function readDraft(stored: unknown): FeedbackDraft | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const draft = stored as Partial<FeedbackDraft>;
  const readable = typeof draft.id === 'string' && typeof draft.comments === 'object' && draft.comments !== null && Array.isArray(draft.photos) && Array.isArray(draft.asked);
  return readable ? { ...newDraft(''), ...draft, comments: { ...NO_WORDS, ...draft.comments } } : null;
}

/** The words as they are sent: no space at either end. */
export function trimmed(comments: FeedbackComments): FeedbackComments {
  return Object.fromEntries(FEEDBACK_CATEGORIES.map((category) => [category, comments[category].trim()])) as FeedbackComments;
}

export function answerCount(comments: FeedbackComments) {
  return FEEDBACK_CATEGORIES.filter((category) => comments[category].trim()).length;
}

export function sameWords(one: FeedbackComments, other: FeedbackComments) {
  return FEEDBACK_CATEGORIES.every((category) => one[category] === other[category]);
}

export function withComment(draft: FeedbackDraft, category: FeedbackCategory, text: string): FeedbackDraft {
  return { ...draft, comments: { ...draft.comments, [category]: text }, problem: wordsCanGo(draft.problem) ? null : draft.problem };
}

export function withPhoto(draft: FeedbackDraft, id: string, change: Partial<DraftPhoto>): FeedbackDraft {
  return { ...draft, photos: draft.photos.map((photo) => (photo.id === id ? { ...photo, ...change } : photo)) };
}

/** The photos still on this phone alone. */
export const photosLeft = (draft: FeedbackDraft) => draft.photos.filter((photo) => !photo.sent);

/** Whether Citius has feedback that may be this draft's: words went out, no answer came back, and only asking again can tell. */
export const isUnsure = (draft: FeedbackDraft, status: TripFeedbackStatus | undefined) => status?.state === 'sent' && draft.words === 'writing' && draft.asked.length > 0;

/**
 * The draft with what Citius says of this trip's feedback taken in: feedback it has, when this phone
 * never sent any, came from elsewhere. When this phone did send some it is not decided here (`isUnsure`).
 */
export function settled(draft: FeedbackDraft, status: TripFeedbackStatus | undefined): FeedbackDraft {
  return status?.state === 'sent' && draft.words === 'writing' && !draft.asked.length ? { ...draft, words: 'elsewhere' } : draft;
}

/** The words are with Citius, in this version. What is written here is left alone: it may be newer (see `tidied`). */
export function arrived(draft: FeedbackDraft, version: FeedbackComments): FeedbackDraft {
  return { ...draft, answered: answerCount(version), asked: [version], problem: null, words: 'arrived' };
}

export interface NewerAnswer {
  category: FeedbackCategory;
  /** What Citius has for this question; null when that is another phone's, which is not known here. */
  has: string | null;
  /** What is written here; empty when the answer was taken out. */
  text: string;
}

/** The answers written on this phone that Citius does not have and will not take: feedback is given once. */
export function newerWords(draft: FeedbackDraft): NewerAnswer[] {
  const now = trimmed(draft.comments);
  const every = FEEDBACK_CATEGORIES.map((category) => ({ category, has: draft.asked.at(-1)?.[category] ?? null, text: now[category] }));
  if (draft.words === 'elsewhere') return every.filter(({ text }) => text).map((answer) => ({ ...answer, has: null }));
  return draft.words === 'arrived' ? every.filter(({ has, text }) => has !== null && has !== text) : [];
}

/** The traveller has read, copied or given up the newer words. */
export function withoutNewer(draft: FeedbackDraft): FeedbackDraft {
  return { ...draft, comments: draft.words === 'arrived' ? (draft.asked.at(-1) ?? NO_WORDS) : NO_WORDS };
}

/**
 * What can go from the phone once nothing more of the draft will be sent: its photos' files, and the
 * words, unless some of them are only here. Null when there is nothing to clear.
 */
export function tidied(draft: FeedbackDraft): { draft: FeedbackDraft; files: string[] } | null {
  if (draft.words === 'writing' || (draft.words === 'arrived' && photosLeft(draft).length > 0)) return null;
  const files = draft.photos.map(({ name }) => name).filter(Boolean);
  const words = newerWords(draft).length === 0 && (answerCount(draft.comments) > 0 || draft.asked.length > 0);
  if (!files.length && !words) return null;
  // Kept without their files: the page says how many went, or that they were removed.
  const photos = draft.photos.map((photo) => ({ ...photo, name: '' }));
  return { draft: { ...draft, photos, ...(words ? { asked: [], comments: NO_WORDS } : null) }, files };
}

/** What is on its way just now: everything, from the words on; one photo tried again; or only a question about words sent before. */
export type Sending = { step: 'check' } | { of: number; photo: number; step: 'photos' } | { photoId: string; step: 'photo' } | { photos: number; step: 'words' };

/** How far along the line the plane is: near the end of the photo on its way, and never at the end before all of it is there. */
export function along(sending: Exclude<Sending, { step: 'photo' }>) {
  if (sending.step === 'photos') return (sending.photo - 0.15) / sending.of;
  return sending.step === 'words' && sending.photos ? 0.12 : 0.7;
}

export type Stage = 'closed' | 'elsewhere' | 'form' | 'photosLeft' | 'sending' | 'thanks';

const hasContent = (draft: FeedbackDraft) => draft.photos.length > 0 || answerCount(draft.comments) > 0;

/** What the feedback screen shows. */
export function stageOf(kept: FeedbackDraft, status: TripFeedbackStatus | undefined, sending: Sending | null): Stage {
  if (sending && sending.step !== 'photo') return 'sending';
  const draft = settled(kept, status);
  if (draft.words === 'arrived') return photosLeft(draft).length ? 'photosLeft' : 'thanks';
  if (draft.words === 'elsewhere') return newerWords(draft).length || draft.photos.length ? 'elsewhere' : 'thanks';
  if (isUnsure(draft, status)) return 'form';
  // Closed while someone was writing: their words stay in front of them, with the reason.
  return status?.state === 'open' || hasContent(draft) ? 'form' : 'closed';
}

/** unsure: to be asked about again. words: some are only on this phone. */
export type Card = 'ask' | 'photosLeft' | 'sent' | 'unsure' | 'words';

/** What the trip page shows: the way in, that it is sent, what of it is still only here, or nothing at all. */
export function cardOf(kept: FeedbackDraft | null, status: TripFeedbackStatus | undefined, sending: Sending | null): Card | null {
  if (!status) return null;
  const draft = kept ? settled(kept, status) : null;
  if (draft && !sending) {
    if (draft.words === 'arrived' && photosLeft(draft).length) return 'photosLeft';
    if (newerWords(draft).length) return 'words';
    if (isUnsure(draft, status)) return 'unsure';
  }
  if (draft?.words === 'arrived') return 'sent';
  if (status.state === 'sent' || draft?.words === 'elsewhere') return 'sent';
  return status.state === 'open' ? 'ask' : null;
}
