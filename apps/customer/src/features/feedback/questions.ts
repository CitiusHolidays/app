import type { FeedbackCategory } from '@citius/backend/customer';

import type { MessageKey } from '@/i18n/locales/en';

interface Question {
  category: FeedbackCategory;
  label: MessageKey;
}

/** The website's six questions, in its order. */
export const QUESTIONS: readonly Question[] = [
  { category: 'overall', label: 'feedback.overall' },
  { category: 'itinerary', label: 'feedback.itinerary' },
  { category: 'hotel', label: 'feedback.hotel' },
  { category: 'food', label: 'feedback.food' },
  { category: 'whatWentWell', label: 'feedback.whatWentWell' },
  { category: 'improvements', label: 'feedback.improvements' },
];
