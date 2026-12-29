import type { TripDetail } from '@citius/backend/customer';

import { AboutPlaceCard } from '@/features/destination/about-place-card';

/**
 * Where the trip page's later parts go. Each takes the trip and nothing else, brings no outer space
 * of its own (the sheet spaces its blocks), and draws nothing when the trip has nothing for it.
 */
export interface SheetPlaceProps {
  detail: TripDetail;
}

/** After the day plan: about the destination. */
export function AboutPlace({ detail }: SheetPlaceProps) {
  return <AboutPlaceCard detail={detail} />;
}
