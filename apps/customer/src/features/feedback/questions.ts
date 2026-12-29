import type { FeedbackCategory } from '@citius/backend/customer';

import type { MessageKey } from '@/i18n/locales/en';

interface Question {
  category: FeedbackCategory;
  label: MessageKey;
  prompt: MessageKey;
}

/** The website's six questions, in its groups and its order. */
export const QUESTIONS: readonly { questions: readonly Question[]; title: MessageKey }[] = [
  { questions: [{ category: 'overall', label: 'feedback.overall', prompt: 'feedback.overallPrompt' }], title: 'feedback.experience' },
  {
    questions: [
      { category: 'itinerary', label: 'feedback.itinerary', prompt: 'feedback.itineraryPrompt' },
      { category: 'hotel', label: 'feedback.hotel', prompt: 'feedback.hotelPrompt' },
      { category: 'food', label: 'feedback.food', prompt: 'feedback.foodPrompt' },
    ],
    title: 'feedback.details',
  },
  {
    questions: [
      { category: 'whatWentWell', label: 'feedback.whatWentWell', prompt: 'feedback.whatWentWellPrompt' },
      { category: 'improvements', label: 'feedback.improvements', prompt: 'feedback.improvementsPrompt' },
    ],
    title: 'feedback.reflection',
  },
];
