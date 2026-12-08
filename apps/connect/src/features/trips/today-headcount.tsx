import { Arrive, QuietState, space, Surface, Text } from '@citius/ui';

import { CountLabel } from '@/features/headcount/count-block';
import { nobodyTravelling, PARTIAL_ROSTER_NOTICE } from '@/features/headcount/headcount';
import { useVariant } from '@/features/specimens/variants';
import { PackMissing } from '@/features/trip-pack/pack-missing';
import type { TripPack } from '@/features/trip-pack/trip-pack';

import { HeadcountSkeleton } from './skeletons';
import { BusChecklistCard, TickBarCard } from './today-count-variants';
import { tripsPending } from './trips-list';
import { useTrips } from './trips-context';
import { useTodayCount } from './use-today-count';

const NOBODY_TRAVELLING = 'Nobody on this trip is travelling, so there is no one to count. Pull down to refresh the trip pack once Operations adds travellers.';

/** The count over the saved roster, in the take this build shows. */
function Count({ jobCardId, pack }: { jobCardId: string; pack: TripPack }) {
  const variant = useVariant('todayCount');
  const count = useTodayCount(pack, jobCardId);
  // Nobody to count: "Everyone is marked" would be true of no one. Same words as the Headcount screen.
  if (nobodyTravelling(pack.roster)) {
    return (
      <Arrive>
      <Surface style={{ gap: space.lg }} variant="hero">
        <CountLabel text="Headcount" />
        <QuietState text={NOBODY_TRAVELLING} />
        {pack.complete ? null : (
          <Text tone="warning" variant="secondary">
            {PARTIAL_ROSTER_NOTICE}
          </Text>
        )}
      </Surface>
      </Arrive>
    );
  }
  // Until today's record is read, a fresh start would show a false "0 / 41".
  if (!count) return <HeadcountSkeleton />;
  return <Arrive>{variant === 'B' ? <BusChecklistCard complete={pack.complete} count={count} /> : <TickBarCard complete={pack.complete} count={count} />}</Arrive>;
}

/**
 * The screen's answer: "Is everyone here, and who isn't?" While the trip or its pack is still
 * coming, a card of the same size holds its place; without a pack, it says why and offers to save
 * one.
 */
export function HeadcountCard() {
  const { packStatus, selected, tripsStatus } = useTrips('packStatus', 'selected', 'tripsStatus');
  if (!selected) {
    return tripsPending(tripsStatus) ? <HeadcountSkeleton /> : null;
  }
  switch (packStatus.kind) {
    case 'loading':
    case 'fetching':
      return <HeadcountSkeleton />;
    case 'none':
    case 'failed':
    case 'off':
      return <PackMissing kind={packStatus.kind} />;
    case 'ready':
    case 'stale':
      return <Count jobCardId={selected.id} pack={packStatus.pack} />;
  }
}
