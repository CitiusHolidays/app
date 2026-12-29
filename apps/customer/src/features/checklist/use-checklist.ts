import type { TripDetail } from '@citius/backend/customer';
import { useLiveCollection } from '@citius/data';
import { useToday } from '@citius/core/clock';
import { haptic } from '@citius/ui';
import { useState } from 'react';

import { tripStage } from '@/features/trips/model';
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
  const [ticks, loaded] = useTicks();
  if (!detail.checklist?.length) return null;
  const { tripId } = detail.trip;
  const toggle = (row: ChecklistRow) => {
    if (!canTick(row)) return;
    haptic('tick');
    // Saved first; `ChecklistRuntime` sees it and sends it.
    void live.set(tickKey({ itemId: row.id, travellerId: row.travellerId, tripId }), newTick(tripId, row, row.state !== 'done', Date.now()));
  };
  return { ...checklistOf(detail, withTicks(tripId, detail.checklist, ticks)), loaded, toggle };
}

/**
 * The checklist as the trip page has it: before the trip always, once it has begun only while something is open, and
 * never when it is over. One that was open stays until the page is left, so a tick made by mistake can be taken back.
 */
export function useOpenChecklist(detail: TripDetail) {
  const checklist = useChecklist(detail);
  const { phase } = tripStage(detail.trip, useToday());
  const open = checklist !== null && checklist.loaded && checklist.ready < checklist.total;
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) setWasOpen(true);
  if (!checklist || phase === 'past') return null;
  return phase === 'upcoming' || open || wasOpen ? { ...checklist, begun: phase === 'ongoing' } : null;
}
