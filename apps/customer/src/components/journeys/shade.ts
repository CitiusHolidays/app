import type { DestinationPhoto } from '@citius/backend/customer';

import type { TripStage } from '@/features/trips/model';

import { GLASS, SHADE_TRAVEL } from './window-art';

/** How many days before a trip its shade starts to lift. */
const LIFTS_FROM = 15;
/** All but fully up: the lip stays in sight. */
const UP = 0.95;

/** An invite not opened yet: a line of light under the shade. */
export const INVITE_SHADE = 0.13;

/**
 * How far up a trip's shade is, from 0 (shut) to 1: up while the trip is under way, half down once
 * it is over, and lifting day by day over the last fifteen before it. Shut until then, and
 * while its dates are not known.
 */
export function shadeUp({ phase, timing }: TripStage) {
  if (phase === 'ongoing') return UP;
  if (phase === 'past') return 0.5;
  if (timing.kind !== 'countdown') return 0;
  return Math.min(UP, Math.max(0, (LIFTS_FROM - timing.days) / LIFTS_FROM));
}

/**
 * How tall the photo stands behind the glass, in units, from the glass's top. The shade covers the
 * top of the view, so the lower it is the taller the photo, up to where its focus is in
 * the middle of what shows: a palm is seen under a shade half down, not the path below it.
 */
export function viewHeight(photo: DestinationPhoto | null, up: number) {
  const middle = GLASS.height - (up * SHADE_TRAVEL) / 2;
  const most = GLASS.height * (1 + 0.9 * (1 - up));
  return Math.min(most, Math.max(GLASS.height, middle / Math.max(0.1, photo?.focus?.y ?? 0.5)));
}
