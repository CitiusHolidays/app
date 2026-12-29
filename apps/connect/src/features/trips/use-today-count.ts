import { useMemo } from 'react';

import { coachGroups } from '@/features/headcount/coach-groups';
import { type HeadcountState, headcountAnswer, summarize } from '@/features/headcount/headcount';
import { useHeadcount } from '@/features/headcount/use-headcount';
import { type FakeOf, fakedPresent, useFake } from '@/features/specimens/fakes';
import type { TripPack } from '@/features/trip-pack/trip-pack';

import { namedGroups } from './plan-groups';
import type { PanelGroup } from './today-coaches-layout';

const NOBODY: ReadonlySet<string> = new Set();

/**
 * Everyone travelling, by coach, under the names the day plan uses, then those with no bus. A coach
 * nobody travels in is left out. Without marks (`present`) it says how many travel.
 */
export function panelGroups(pack: Pick<TripPack, 'batches' | 'roster'>, present: ReadonlySet<string> = NOBODY): PanelGroup[] {
  const names = new Map(namedGroups(pack).map((group) => [group.id, group.name]));
  return coachGroups(pack, present)
    .filter((group) => group.total > 0)
    .map(({ here, kind, label, total, value }) => ({ here, kind, name: names.get(value) ?? label, total, value }));
}

/**
 * Today's count at the current stop for one trip, as Today's cards show it: the answer, each
 * coach's count, and who is still to mark. Null until today's record is read, so nothing shows a false 0.
 * A count faked on the specimen screen (everyone, half, or some) is applied here, for display only.
 */
export function useTodayCount(pack: TripPack | null, jobCardId: string | null) {
  const { loaded, state } = useHeadcount(jobCardId);
  const fake = useFake('headcount');
  // The same count object until the pack or today's record changes, so the memoized count band and
  // its ticks are not redrawn by the screen's other renders (the clock's minute, a pull to refresh).
  return useMemo(() => (pack && loaded && state ? todayCount(pack, state, fake) : null), [fake, loaded, pack, state]);
}

function todayCount(pack: TripPack, state: HeadcountState, fake: FakeOf<'headcount'>) {
  const travelling = pack.roster.filter((entry) => entry.travelling);
  const stop = state.stops.at(-1);
  const present: ReadonlySet<string> =
    fake === 'real'
      ? new Set(stop?.present ?? [])
      : fakedPresent(
          fake,
          travelling.map((entry) => entry.id)
        );
  const summary = summarize({ ...state, stops: [...state.stops.slice(0, -1), { ...stop!, present: [...present] }] }, pack.roster);
  const answer = headcountAnswer(summary, pack);
  return {
    answer,
    everyone: answer.startsWith('All'),
    groups: panelGroups(pack, present),
    missing: summary.missing,
    present: summary.present,
    /** Who is marked here at the current stop (with the specimen fake applied, as shown). */
    presentIds: present,
    expected: summary.expected,
    stopLabel: summary.stopLabel,
    updatedAt: stop?.updatedAt,
  };
}

export type TodayCount = ReturnType<typeof todayCount>;
