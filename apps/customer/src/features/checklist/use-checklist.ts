import type { TripDetail } from '@citius/backend/customer';
import { useLiveCollection } from '@citius/data';
import { haptic } from '@citius/ui';

import { useAppStore } from '@/lib/app-store';

import { canTick, type ChecklistRow, checklistOf } from './model';
import { newTick, type Tick, tickKey, TICKS_PREFIX, withTicks } from './ticks';

/** The ticks this phone still holds, and whether they have been read yet. */
export function useTicks() {
  return useLiveCollection<Tick>(useAppStore().live, TICKS_PREFIX);
}

/**
 * A trip's checklist with this phone's ticks over it, and the way to tick a row. Null when the trip
 * has no list for this traveller: no field (an older server, none published), or an empty one (an
 * organizer who is not travelling).
 */
export function useChecklist(detail: TripDetail) {
  const { live } = useAppStore();
  const [ticks] = useTicks();
  if (!detail.checklist?.length) return null;
  const { tripId } = detail.trip;
  const toggle = (row: ChecklistRow) => {
    if (!canTick(row)) return;
    haptic('tick');
    // Saved first; `ChecklistRuntime` sees it and sends it.
    void live.set(tickKey({ itemId: row.id, travellerId: row.travellerId, tripId }), newTick(tripId, row, row.state !== 'done', Date.now()));
  };
  return { ...checklistOf(detail, withTicks(tripId, detail.checklist, ticks)), toggle };
}
