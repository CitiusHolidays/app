import type { OfficeAnnouncement } from '@citius/backend';
import { useToday } from '@citius/core/clock';
import { PlaceholderRows, QuietState, SkeletonReveal, Surface, Text } from '@citius/ui';

import { FreshnessStamp } from '@/components/freshness';
import { SCREEN_GAP, ScreenList } from '@/components/kit';
import { OfficeMessageCell } from '@/features/inbox/office-messages';
import { officeHint } from '@/features/inbox/office-words';
import { type TopRow, underTop } from '@/features/inbox/top-row';
import { useOfficeMessages } from '@/features/inbox/use-office-messages';
import { useRefreshSavedTrip } from '@/features/inbox/use-refresh-saved-trip';
import { useTrips } from '@/features/trips/trips-context';

type Row = OfficeAnnouncement | TopRow;
const rowKey = (row: Row) => ('id' in row ? row.id : row.kind);
const rowType = (row: Row) => ('id' in row ? 'message' : row.kind);

/** Inbox → See all: every message the office sent to this trip's travellers, newest first. Read-only. */
export default function OfficeMessages() {
  const { loaded, messages, tripName } = useOfficeMessages();
  const { onRefresh, refreshing } = useRefreshSavedTrip();
  // The messages are as old as the saved trip they are in.
  const { pack, packProblem } = useTrips('pack', 'packProblem');
  const today = useToday();
  return (
    <ScreenList
      data={underTop(messages)}
      getItemType={rowType}
      keyExtractor={rowKey}
      onRefresh={onRefresh}
      refreshing={refreshing}
      renderItem={({ item }) => ('id' in item ? <OfficeMessageCell first={item === messages[0]} last={item === messages.at(-1)} message={item} today={today} /> : null)}
      tabBar={false}
    >
      <Text tone="quiet" variant="secondary">
        {officeHint(tripName)}
      </Text>
      <FreshnessStamp gap={SCREEN_GAP} problem={packProblem} savedAt={pack?.savedAt ?? null} />
      <SkeletonReveal loading={!loaded} skeleton={<PlaceholderRows rows={4} />}>
        {messages.length === 0 ? (
          <Surface>
            <QuietState text="No messages from the office on this phone." />
          </Surface>
        ) : null}
      </SkeletonReveal>
    </ScreenList>
  );
}
