import type { TripSummary } from '@citius/backend/customer';
import type { ReactNode } from 'react';

import type { JourneyRow } from '@/features/trips/model';

import type { CardOpen } from './photo-card';

/** What every Journeys layout (A stack, B rails, C cover) draws from; `index.tsx` builds it. */
export interface JourneysLayoutProps {
  /** The invite pass under the trips (or alone, under the empty state). */
  footer: ReactNode;
  kicker: string;
  /** Asking for the first answer: draw the layout's own placeholders. */
  loading: boolean;
  onOpen: (open: CardOpen) => void;
  onPressIn: (trip: TripSummary) => void;
  refresh: { onRefresh: () => void; refreshing: boolean };
  rows: JourneyRow[];
  /** Freshness, "not saved", the empty state and the interactive marker: what sits above the trips. */
  status: ReactNode;
  title: string;
  today: number;
}
