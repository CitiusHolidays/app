import type { TripFeedbackStatus } from '@citius/backend/customer';

import { type DraftPhoto, type FeedbackDraft, newDraft } from '@/features/feedback/draft';
import type { SendDeps } from '@/features/feedback/send';
import { originalCoverUri } from '@/features/trips/cover';

import type { Seed } from './seeds';

/**
 * Fake feedback for the specimen route's seeds: the trip that is over asks for it, already written and
 * with photos where the seed is about sending it. A seeded trip's feedback is never sent anywhere:
 * `sampleSender` stands in for Citius.
 */

const isFeedbackSeed = (seed: Seed) => seed.startsWith('feedback');

/** What Citius says of a seeded trip's feedback: open once it is over. */
export function seedFeedback(phase: string): TripFeedbackStatus | undefined {
  return phase === 'past' ? { closesAt: null, state: 'open' } : undefined;
}

/** Each seed keeps its own draft, so one tried on a phone does not change the next. */
export const sampleKey = (tripId: string, seed: Seed) => (tripId.startsWith('seed-') ? `feedback:sample:${tripId}:${seed}` : null);

const PHOTOS: DraftPhoto[] = ['bali', 'kashi', 'ayodhya'].map((name) => ({ id: name, name: originalCoverUri(`/images/event-photo-booth/${name}.webp`), problem: null, sent: false }));

/** The draft a feedback seed starts from; null for any other seed or trip. */
export function feedbackSample(tripId: string, seed: Seed): FeedbackDraft | null {
  if (!tripId.startsWith('seed-') || !isFeedbackSeed(seed) || seed === 'feedback') return null;
  const draft: FeedbackDraft = {
    ...newDraft('seed'),
    comments: {
      food: 'Breakfast at the hotel was the best part of the morning.',
      hotel: '',
      improvements: '',
      itinerary: '',
      overall: 'Mira still talks about the rice terraces. It felt calm, never rushed.',
      whatWentWell: 'Our tour manager always knew where everyone was.',
    },
    photos: PHOTOS,
  };
  if (seed === 'feedbackElsewhere') return { ...draft, words: 'elsewhere' };
  if (seed === 'feedbackNewer') return { ...draft, answered: 2, asked: [{ ...draft.comments, food: '', overall: 'It felt calm.' }], photos: [], words: 'arrived' };
  return seed === 'feedbackSent' ? { ...draft, answered: 3, photos: PHOTOS.map((photo) => ({ ...photo, sent: true })), words: 'arrived' } : draft;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Stands in for Citius on a seeded trip, and does what its seed says. Nothing for a real trip. */
export function sampleSender(tripId: string, seed: Seed): Partial<SendDeps> {
  if (!tripId.startsWith('seed-')) return {};
  const failed = new Set<string>();
  return {
    online: () => true,
    sendPhoto: async (photo, number) => {
      await pause(seed === 'feedbackSlow' && number === 2 ? 600_000 : 700);
      if (seed !== 'feedbackPhotoLeft' || number !== 3 || failed.has(photo.id)) return null;
      failed.add(photo.id);
      return { code: 'network' };
    },
    sendWords: async () => {
      await pause(700);
      if (seed === 'feedbackNotSent') throw new TypeError('A sample that does not go');
    },
  };
}
