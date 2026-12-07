import type { TripSummary } from '@citius/backend/customer';

import type { I18n } from '@/i18n/i18n';

import { timingText } from './labels';
import { tripStage } from './model';

/** The traveller's own facts on a trip: their name, group and children. */
export function partyChips(i18n: I18n, trip: TripSummary) {
  return [
    trip.travellerName ? i18n.t('trip.you', { name: trip.travellerName }) : null,
    trip.groupCode ? i18n.t('trip.group', { code: trip.groupCode }) : null,
    trip.minorCount > 0 ? i18n.tn('journeys.withChildren', trip.minorCount) : null,
  ].filter((item): item is string => Boolean(item));
}

/** The trip's timing, and its words, by the phone's calendar day. */
export function tripTimingText(i18n: I18n, trip: TripSummary, now: number) {
  const stage = tripStage(trip, now);
  return { live: stage.phase === 'ongoing', stage, text: timingText(i18n, stage.timing) };
}
