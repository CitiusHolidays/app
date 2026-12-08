import { QuietState, SkeletonReveal, space, Surface, Text } from '@citius/ui';

import { CountLabel } from '@/features/headcount/count-block';
import { nobodyTravelling, PARTIAL_ROSTER_NOTICE } from '@/features/headcount/headcount';
import { PackMissing } from '@/features/trip-pack/pack-missing';
import { packOf, packPending, type PackStatus } from '@/features/trip-pack/pack-status';
import type { TripPack } from '@/features/trip-pack/trip-pack';

import { HeadcountSkeleton } from './skeletons';
import { TickBarCard } from './today-count-card';
import { tripsPending } from './trips-list';
import { useTrips } from './trips-context';
import { useTodayCount } from './use-today-count';

const NOBODY_TRAVELLING = 'Nobody on this trip is travelling, so there is no one to count. Pull down to refresh the trip pack once Operations adds travellers.';

/** Nobody to count: "Everyone is marked" would be true of no one. Same words as the Headcount screen. */
function NobodyToCount({ pack }: { pack: TripPack }) {
  return (
    <Surface style={{ gap: space.lg }} variant="hero">
      <CountLabel text="Headcount" />
      <QuietState text={NOBODY_TRAVELLING} />
      {pack.complete ? null : (
        <Text tone="warning" variant="secondary">
          {PARTIAL_ROSTER_NOTICE}
        </Text>
      )}
    </Surface>
  );
}

/** What the card holds once nothing is loading: the count, why there is none, or nothing at all. */
function answer(packStatus: PackStatus, pack: TripPack | null, count: ReturnType<typeof useTodayCount>) {
  if (packStatus.kind === 'none' || packStatus.kind === 'failed' || packStatus.kind === 'off') return <PackMissing kind={packStatus.kind} />;
  if (!pack) return null;
  if (nobodyTravelling(pack.roster)) return <NobodyToCount pack={pack} />;
  return count ? <TickBarCard complete={pack.complete} count={count} /> : null;
}

/**
 * The screen's answer: "Is everyone here, and who isn't?" While the trip, its pack or today's
 * record is still coming, a card of the same size holds its place (until today's record is read, a
 * fresh start would show a false "0 / 41"), and the count crossfades in over it; without a pack, it
 * says why and offers to save one.
 */
export function HeadcountCard() {
  const { packStatus, selected, tripsStatus } = useTrips('packStatus', 'selected', 'tripsStatus');
  const pack = selected ? packOf(packStatus) : null;
  const count = useTodayCount(pack, selected?.id ?? null);
  const loading = selected
    ? packPending(packStatus) || (pack !== null && !nobodyTravelling(pack.roster) && !count)
    : tripsPending(tripsStatus);
  return (
    <SkeletonReveal loading={loading} skeleton={<HeadcountSkeleton />}>
      {selected && !loading ? answer(packStatus, pack, count) : null}
    </SkeletonReveal>
  );
}
