import type { NotificationRow, OfficeAnnouncement } from '@citius/backend';
import { useNow, useToday } from '@citius/core/clock';
import { ListCardCell, PageTitle, PlaceholderBar, PlaceholderRows, QuietState, SectionTitle, SkeletonReveal, space, Surface, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { memo } from 'react';
import { View } from 'react-native';

import { FieldRow } from '@/components/field-row';
import { FreshnessStamp } from '@/components/freshness';
import { SCREEN_GAP, ScreenList } from '@/components/kit';
import { useFieldStatus } from '@/features/field-sync/status-layer';
import { notificationHref } from '@/features/inbox/notification-href';
import { OFFICE_SHOWN, OfficeHeading, OfficeMessageCell } from '@/features/inbox/office-messages';
import { fullTime, relativeTime } from '@/features/inbox/relative-time';
import { type TopRow, underTop } from '@/features/inbox/top-row';
import { useInbox } from '@/features/inbox/use-inbox';
import { useOfficeMessages } from '@/features/inbox/use-office-messages';
import { useRefreshSavedTrip } from '@/features/inbox/use-refresh-saved-trip';
import { SyncPill } from '@/features/trips/today-hero';
import { useTrips } from '@/features/trips/trips-context';
import { round } from '@/lib/round';
import { sentences } from '@/lib/spoken';

/** Space between the inbox's sections (From the office, New, Earlier, the footer). */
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

/** What the inbox list draws: its top edge, "all caught up", a section's title, a message from the office, or a notification. */
type InboxItem =
  | TopRow
  | { first: boolean; kind: 'caughtUp' }
  | { count: number; kind: 'officeTitle' }
  | { first: boolean; kind: 'office'; last: boolean; message: OfficeAnnouncement }
  | { first: boolean; kind: 'title'; section: 'new' | 'earlier'; title: string }
  | { first: boolean; kind: 'notification'; last: boolean; row: NotificationRow };

/** The newest messages from the office under their title; nothing at all when there are none. */
function officeItems(messages: readonly OfficeAnnouncement[]): InboxItem[] {
  if (messages.length === 0) return [];
  const shown = messages.slice(0, OFFICE_SHOWN);
  return [
    { count: messages.length, kind: 'officeTitle' },
    ...shown.map((message, index): InboxItem => ({ first: index === 0, kind: 'office', last: index === shown.length - 1, message })),
  ];
}

/** New notifications first (or "all caught up"), then the read ones, as one flat list. `first`: nothing is above them. */
function notificationItems(rows: readonly NotificationRow[], first: boolean): InboxItem[] {
  const unread = rows.filter((row) => !row.readAt);
  const read = rows.filter((row) => row.readAt);
  const section = (list: NotificationRow[]) =>
    list.map((row, index): InboxItem => ({ first: index === 0, kind: 'notification', last: index === list.length - 1, row }));
  return [
    ...(unread.length === 0
      ? [{ first, kind: 'caughtUp' } as const]
      : [{ first, kind: 'title', section: 'new', title: `New · ${unread.length}` } as const, ...section(unread)]),
    ...(read.length > 0 ? [{ first: false, kind: 'title', section: 'earlier', title: 'Earlier' } as const, ...section(read)] : []),
  ];
}

function inboxKey(item: InboxItem) {
  if (item.kind === 'notification') return item.row.id;
  if (item.kind === 'office') return `office:${item.message.id}`;
  return item.kind === 'title' ? `title:${item.section}` : item.kind;
}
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

/** "What needs me?" What the office told the travellers, then new notifications, then the rest. */
export default function Inbox() {
  const { savedAt, state } = useInbox();
  const office = useOfficeMessages();
  const { onRefresh, refreshing } = useRefreshSavedTrip();
  const { packProblem } = useTrips('packProblem');
  const { orb } = useFieldStatus();
  const now = useNow();
  const today = useToday();
  const rows = state.kind === 'cached' || state.kind === 'live' ? state.rows : null;
  // Notifications are drawn only near the screen (a virtualized list), however many there are.
  // The office's messages wait for the notifications, so they never sit under a placeholder.
  const messages = rows || state.kind === 'unreachable' ? officeItems(office.messages) : [];
  const items: InboxItem[] = underTop(rows ? [...messages, ...notificationItems(rows, messages.length === 0)] : messages);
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
      header={<PageTitle title="Inbox" trailing={<SyncPill />} />}
      keyExtractor={inboxKey}
      onRefresh={onRefresh}
      refreshing={refreshing}
      renderItem={({ item }) => {
        switch (item.kind) {
          case 'top':
            return null;
          case 'caughtUp':
            return (
              <View style={{ paddingTop: item.first ? 0 : SECTION_GAP }}>
                <Surface>
                  <QuietState good text="You’re all caught up." />
                </Surface>
              </View>
            );
          case 'officeTitle':
            return (
              <View style={{ paddingBottom: space.md }}>
                <OfficeHeading count={item.count} tripName={office.tripName} />
              </View>
            );
          case 'office':
            return <OfficeMessageCell first={item.first} last={item.last} message={item.message} today={today} />;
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
    >
      {/* The pill by the title says synced or offline, but nothing while the office has yet to answer: only then
          does this say "Offline" too. It says what is on show, how old it is, and what failed. */}
      <FreshnessStamp gap={SCREEN_GAP} offlineSaid={orb?.kind === 'offline'} part="notice" problem={packProblem} savedAt={savedAt} />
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
