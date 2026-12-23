import type { NotificationRow } from '@citius/backend';
import { useNow } from '@citius/core/clock';
import { ListCardCell, PlaceholderBar, PlaceholderRows, QuietState, SectionTitle, SkeletonReveal, space, Surface, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { memo } from 'react';
import { View } from 'react-native';

import { FieldRow } from '@/components/field-row';
import { FreshnessStamp } from '@/components/freshness';
import { SCREEN_GAP, ScreenList } from '@/components/kit';
import { notificationHref } from '@/features/inbox/notification-href';
import { fullTime, relativeTime } from '@/features/inbox/relative-time';
import { useInbox } from '@/features/inbox/use-inbox';
import { round } from '@/lib/round';
import { sentences } from '@/lib/spoken';

/** Space between the inbox's sections (New, Earlier, the footer). */
const SECTION_GAP = space.lg + 4;

/**
 * An 8pt Citius-blue dot for unread; read rows keep the space so titles line up. Static: a read
 * notification moves from New to Earlier, so a dot never changes in place.
 */
function UnreadDot({ unread }: { unread: boolean }) {
  const theme = useAppTheme();
  return (
    <View style={{ alignSelf: 'flex-start', height: theme.type.body.lineHeight, justifyContent: 'center', width: 8 }}>
      {unread ? <View style={{ ...round(8), backgroundColor: theme.color.link }} /> : null}
    </View>
  );
}

/** One notification, in its slice of its section's card. Memoized: a re-render of the list skips it. */
const NotificationCell = memo(function NotificationCell({
  first,
  last,
  now,
  row,
}: {
  first: boolean;
  last: boolean;
  now: number;
  row: NotificationRow;
}) {
  const unread = !row.readAt;
  return (
    <ListCardCell first={first} last={last}>
      <FieldRow
        accessibilityLabel={sentences(unread ? 'Unread' : null, row.title, row.body, fullTime(row.createdAt))}
        last={last}
        leading={<UnreadDot unread={unread} />}
        onPress={() => router.push(notificationHref(row.id))}
        subtitle={row.body}
        title={row.title}
        trailing={
          <Text style={{ alignSelf: 'flex-start', paddingTop: 3 }} tabular tone="quiet" variant="label">
            {relativeTime(row.createdAt, now)}
          </Text>
        }
      />
    </ListCardCell>
  );
});

/** What the inbox list draws: "all caught up", a section's title, or a notification. */
type InboxItem =
  | { kind: 'caughtUp' }
  | { first: boolean; kind: 'title'; title: string }
  | { first: boolean; kind: 'notification'; last: boolean; row: NotificationRow };

/** New notifications first (or "all caught up"), then the read ones, as one flat list. */
function inboxItems(rows: readonly NotificationRow[]): InboxItem[] {
  const unread = rows.filter((row) => !row.readAt);
  const read = rows.filter((row) => row.readAt);
  const section = (list: NotificationRow[]) =>
    list.map((row, index): InboxItem => ({ first: index === 0, kind: 'notification', last: index === list.length - 1, row }));
  return [
    ...(unread.length === 0 ? [{ kind: 'caughtUp' } as const] : [{ first: true, kind: 'title', title: `New · ${unread.length}` } as const, ...section(unread)]),
    ...(read.length > 0 ? [{ first: false, kind: 'title', title: 'Earlier' } as const, ...section(read)] : []),
  ];
}

const inboxKey = (item: InboxItem) =>
  item.kind === 'notification' ? item.row.id : item.kind === 'title' ? `title:${item.first ? 'new' : 'earlier'}` : 'caughtUp';
const inboxItemType = (item: InboxItem) => item.kind;

/** Stands in for the first section while the list loads: a section title over a card of rows. */
function InboxSkeleton() {
  return (
    <View style={{ gap: space.md }}>
      <PlaceholderBar role="section" width="35%" />
      <PlaceholderRows rows={4} />
    </View>
  );
}

/** "What needs me?" New notifications first, then the rest. */
export default function Inbox() {
  const { savedAt, state } = useInbox();
  const now = useNow();
  const rows = state.kind === 'cached' || state.kind === 'live' ? state.rows : null;
  // Notifications are drawn only near the screen (a virtualized list), however many there are.
  const items = rows ? inboxItems(rows) : [];
  return (
    <ScreenList
      data={items}
      footer={
        rows ? (
          <Text tone="quiet" variant="secondary">
            Push alerts are not switched on yet. New notifications appear here when the app is open.
          </Text>
        ) : null
      }
      getItemType={inboxItemType}
      keyExtractor={inboxKey}
      renderItem={({ item }) => {
        switch (item.kind) {
          case 'caughtUp':
            return (
              <Surface>
                <QuietState good text="You're all caught up." />
              </Surface>
            );
          case 'title':
            // Sections sit a screen gap apart; a title sits closer to its own card.
            return (
              <View style={{ paddingBottom: space.md, paddingTop: item.first ? 0 : SECTION_GAP }}>
                <SectionTitle>{item.title}</SectionTitle>
              </View>
            );
          case 'notification':
            return <NotificationCell first={item.first} last={item.last} now={now} row={item.row} />;
        }
      }}
      title="Inbox"
    >
      <FreshnessStamp gap={SCREEN_GAP} savedAt={savedAt} />
      {/* The rows are a virtualized list and never animate (they are recycled): the placeholder
          fades out from over them, and a note that it cannot load fades in. */}
      <SkeletonReveal loading={state.kind === 'reading' || state.kind === 'fetching'} skeleton={<InboxSkeleton />}>
        {state.kind === 'unreachable' ? (
          <Surface>
            <QuietState text="Connect to load your inbox. It stays on this phone once it has loaded." />
          </Surface>
        ) : null}
      </SkeletonReveal>
    </ScreenList>
  );
}
