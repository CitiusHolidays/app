import type { JourneySection } from '@/features/trips/model';
import type { MessageKey } from '@/i18n/locales/en';

/** Each Journeys section's heading. */
export const SECTION_TITLE: Record<JourneySection, MessageKey> = {
  next: 'journeys.nextTrip',
  now: 'journeys.happeningNow',
  past: 'journeys.past',
  upcoming: 'journeys.upcoming',
};
