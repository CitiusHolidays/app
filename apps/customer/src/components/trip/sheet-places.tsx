import type { TripDetail } from '@citius/backend/customer';

import { ChecklistSection } from '@/features/checklist/section';
import { AboutPlaceCard } from '@/features/destination/about-place-card';
import { FeedbackCard } from '@/features/feedback/card';

/**
 * Where the trip page's later parts go. Each takes the trip and nothing else, brings no outer space
 * of its own (the sheet spaces its blocks), and draws nothing when the trip has nothing for it.
 */
export interface SheetPlaceProps {
  detail: TripDetail;
}

/** Directly after Up next: the traveller's checklist. */
export function ChecklistPlace({ detail }: SheetPlaceProps) {
  return <ChecklistSection detail={detail} />;
}

/** In Up next's place once the trip is over: how the trip was. */
export function FeedbackPlace({ detail }: SheetPlaceProps) {
  return <FeedbackCard detail={detail} />;
}

/** After the day plan: about the destination. */
export function AboutPlace({ detail }: SheetPlaceProps) {
  return <AboutPlaceCard detail={detail} />;
}
