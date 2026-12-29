import { useToday } from '@citius/core/clock';
import { QuietState, SkeletonReveal, space, Surface, Text } from '@citius/ui';

import { CountLabel } from '@/features/headcount/count-block';
import { nobodyTravelling, PARTIAL_ROSTER_NOTICE } from '@/features/headcount/headcount';
import { PackMissing } from '@/features/trip-pack/pack-missing';
import { packOf, packPending, type PackStatus } from '@/features/trip-pack/pack-status';
import type { TripPack } from '@/features/trip-pack/trip-pack';

import { HeadcountSkeleton } from './skeletons';
import { CountCard, TravellersCard } from './today-count-card';
import { type TripStage, tripStage } from './today-plan';
import { tripsPending } from './trips-list';
import { useTrips } from './trips-context';
import { panelGroups, useTodayCount } from './use-today-count';

const NOBODY_TRAVELLING = 'Nobody on this trip is travelling, so there is no one to count. Pull down to refresh the trip pack once Operations adds travellers.';

/** Nobody to count: "Everyone is marked" would be true of no one. Same words as the Headcount screen. */
function NobodyToCount({ pack }: { pack: TripPack }) {
  return (
    <Surface style={{ gap: space.lg }} variant="hero">
      <CountLabel text="Headcount" />
      <QuietState text={NOBODY_TRAVELLING} />
      {pack.complete ? null : (
        <Text tone="now" variant="secondary">
          {PARTIAL_ROSTER_NOTICE}
        </Text>
      )}
    </Surface>
  );
}

/**
 * The screen's answer: "Is everyone here, and who isn't?" While the trip, its pack or today's
 * record is still coming, a panel of the same shape holds its place (until today's record is read, a
 * fresh start would show a false "41 still to mark"), and the count crossfades in over it; without a
 * pack, it says why and offers to save one. Before and after the trip it says who travels.
 */
export function HeadcountCard() {
  const { packStatus, selected, tripsStatus } = useTrips('packStatus', 'selected', 'tripsStatus');
  const pack = selected ? packOf(packStatus) : null;
  const count = useTodayCount(pack, selected?.id ?? null);
  const today = useToday();
  const stage = pack ? tripStage(pack, today) : null;
  const counting = pack !== null && stage === 'underway' && !nobodyTravelling(pack.roster);
  const loading = selected ? packPending(packStatus) || (counting && !count) : tripsPending(tripsStatus);
  return (
    <SkeletonReveal loading={loading} skeleton={<HeadcountSkeleton />}>
      {selected && !loading ? answer({ count, pack, packStatus, stage }) : null}
    </SkeletonReveal>
  );
}

/** What the panel holds once nothing is loading: the count, why there is none, or nothing at all. */
function answer({ count, pack, packStatus, stage }: { count: ReturnType<typeof useTodayCount>; pack: TripPack | null; packStatus: PackStatus; stage: TripStage | null }) {
  if (packStatus.kind === 'none' || packStatus.kind === 'failed' || packStatus.kind === 'off') return <PackMissing kind={packStatus.kind} />;
  if (!pack || !stage) return null;
  if (nobodyTravelling(pack.roster)) return <NobodyToCount pack={pack} />;
  if (stage !== 'underway') return <TravellersCard complete={pack.complete} groups={panelGroups(pack)} stage={stage} />;
  return count ? <CountCard complete={pack.complete} count={count} /> : null;
}
