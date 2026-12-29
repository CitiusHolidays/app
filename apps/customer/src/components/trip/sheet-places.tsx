import type { TripDetail } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';

import { DocumentsCard } from '@/components/trip-sections';
import { ChecklistSection } from '@/features/checklist/section';
import { useOpenChecklist } from '@/features/checklist/use-checklist';
import { AboutPlaceCard } from '@/features/destination/about-place-card';
import { FeedbackCard } from '@/features/feedback/card';
import { tripStage } from '@/features/trips/model';
import { TravelSection } from '@/features/travel/section';

/**
 * Where the trip page's later parts go. Each takes the trip (and today, where it matters), brings no outer space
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

/** After the day plan: the flights and hotels, as they stand on the day that begins at `today`. */
export function TravelPlace({ detail, today }: SheetPlaceProps & { today: number }) {
  return <TravelSection detail={detail} today={today} />;
}

/** After the flights and hotels: about the destination. */
export function AboutPlace({ detail }: SheetPlaceProps) {
  return <AboutPlaceCard detail={detail} />;
}

/** The documents of a trip with a checklist: that says where each stands, until it has made way during the trip. */
function DocumentsAfterList({ detail }: SheetPlaceProps) {
  const list = useOpenChecklist(detail);
  const over = tripStage(detail.trip, useToday()).phase === 'past';
  return list || over ? null : <DocumentsCard documents={detail.documents} />;
}

/** Near the end of the page: where each person's documents stand, if the checklist above does not say it. */
export function DocumentsPlace({ detail }: SheetPlaceProps) {
  if (!detail.documents.length) return null;
  return detail.checklist?.length ? <DocumentsAfterList detail={detail} /> : <DocumentsCard documents={detail.documents} />;
}
