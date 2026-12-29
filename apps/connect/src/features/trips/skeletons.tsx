import { BUTTON_MAX_RADIUS, PageTitle, PlaceholderBar, SkeletonBlock, SkeletonCircle, SkeletonLine, space, Surface, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { TRIP_CARD_HEIGHT } from './accessory-metrics';
import type { TripView } from './trip-view';

/**
 * Static stand-ins sized to the blocks they hold the place of: the kit's own loading bars, one text
 * line tall at the phone's text size, in the same padding and row heights, so nothing moves when
 * the real content arrives. No shimmer.
 */

function Loading({ children, gap }: { children: ReactNode; gap?: number }) {
  return (
    <View accessibilityLabel="Loading" accessible style={{ gap }}>
      {children}
    </View>
  );
}

/**
 * Today's opening while the trip list loads: the screen's own "Today" title (it is there either
 * way, so it never moves), then a band of the real card's least height, its name at the top, its
 * place and chips at the foot.
 */
export function TripHeroSkeleton() {
  const theme = useAppTheme();
  return (
    <View style={{ gap: space.lg }}>
      <PageTitle title="Today" />
      <Loading>
        <View
          style={{ backgroundColor: theme.color.fill, borderRadius: theme.radius.card, justifyContent: 'space-between', minHeight: TRIP_CARD_HEIGHT, padding: space.lg + 2 }}
          testID="hero-skeleton-band"
        >
          <PlaceholderBar role="title" width="60%" />
          <View style={{ gap: space.xs + 2 }}>
            <PlaceholderBar role="secondary" width="45%" />
            <View style={{ flexDirection: 'row', gap: space.xs + 2 }}>
              <SkeletonBlock style={{ borderRadius: theme.radius.pill, height: 28, width: 104 }} />
              <SkeletonBlock style={{ borderRadius: theme.radius.pill, height: 28, width: 128 }} />
            </View>
          </View>
        </View>
      </Loading>
    </View>
  );
}

/** What is next: the large time, what happens then, and a few lines of the day. */
export function NextSkeleton() {
  return (
    <Loading>
      <View style={styles.next}>
        <PlaceholderBar role="display" width="55%" />
        <PlaceholderBar role="body" width="70%" />
        {[0, 1, 2].map((row) => (
          <View key={row} style={styles.nextRow}>
            <View style={{ width: 48 }}>
              <PlaceholderBar role="secondary" />
            </View>
            <PlaceholderBar role="secondary" width="50%" />
          </View>
        ))}
      </View>
    </Loading>
  );
}

const COACHES = [0, 1, 2] as const;

/** Today's coach panel: who is still to mark, three coaches with their names, and the two buttons. */
export function HeadcountSkeleton() {
  const theme = useAppTheme();
  const button = { borderRadius: BUTTON_MAX_RADIUS, height: Math.max(48, theme.minTarget) };
  return (
    <Loading>
      <View style={[styles.panel, { backgroundColor: theme.color.panel, borderRadius: theme.radius.card }]}>
        <View style={styles.between}>
          <SkeletonLine dark variant="title" width="45%" />
          <SkeletonLine dark variant="secondary" width="28%" />
        </View>
        <View style={[styles.between, styles.coaches]}>
          {COACHES.map((coach) => (
            <View key={coach} style={styles.coach}>
              <SkeletonLine dark variant="secondary" width={84} />
              <SkeletonBlock dark style={{ borderRadius: theme.radius.inner, height: 226, width: 72 }} />
            </View>
          ))}
        </View>
        <View style={styles.buttons}>
          <View style={{ flex: 1.3 }}>
            <SkeletonBlock dark style={button} />
          </View>
          <View style={{ flex: 1 }}>
            <SkeletonBlock dark style={button} />
          </View>
        </View>
      </View>
    </Loading>
  );
}

/** A list row as `Row` draws it: 40pt avatar, a title line and a subtitle line, 12pt above and below. */
function RowSkeleton({ last }: { last: boolean }) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: theme.color.line,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: space.md,
        minHeight: 60,
        paddingVertical: space.md,
      }}
    >
      <SkeletonCircle size={40} />
      <View style={{ flex: 1, gap: 2 }}>
        <PlaceholderBar role="body" width="60%" />
        <PlaceholderBar role="secondary" width="40%" />
      </View>
    </View>
  );
}

function ListSkeleton({ rows }: { rows: number }) {
  return (
    <Surface style={{ paddingHorizontal: space.lg, paddingVertical: 2 }}>
      {Array.from({ length: rows }, (_, index) => (
        <RowSkeleton key={index} last={index === rows - 1} />
      ))}
    </Surface>
  );
}

/** A traveller's row on the roster: a seat, a name and a line under it, on the page's paper. */
function SeatRowSkeleton({ last }: { last: boolean }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.seatRow, { borderBottomColor: theme.color.line, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      <SkeletonBlock style={{ borderRadius: theme.radius.small, height: 40, width: 29 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <PlaceholderBar role="rowTitle" width="55%" />
        <PlaceholderBar role="secondary" width="40%" />
      </View>
    </View>
  );
}

const SEAT_ROWS = 6;

/** The roster: a coach's caption over its travellers. */
function RosterSkeleton() {
  return (
    <Loading gap={space.sm}>
      <PlaceholderBar role="label" width="45%" />
      <View>
        {Array.from({ length: SEAT_ROWS }, (_, index) => (
          <SeatRowSkeleton key={index} last={index === SEAT_ROWS - 1} />
        ))}
      </View>
    </Loading>
  );
}

/** The day-by-day plan: its title and note, today's card with a few stops, then the days to come. */
function ScheduleSkeleton() {
  const theme = useAppTheme();
  const rule = { borderTopColor: theme.color.line, borderTopWidth: StyleSheet.hairlineWidth };
  return (
    <Loading>
      <View style={{ gap: 2, paddingBottom: space.md }}>
        <PlaceholderBar role="section" width="55%" />
        <PlaceholderBar role="secondary" width="75%" />
      </View>
      <Surface style={{ marginBottom: space.md, paddingBottom: space.sm, paddingTop: 14 }}>
        <View style={{ gap: 2, paddingBottom: space.sm }}>
          <PlaceholderBar role="secondary" width="50%" />
          <PlaceholderBar role="section" width="35%" />
        </View>
        {Array.from({ length: 3 }, (_, index) => (
          <View key={index} style={[styles.stop, rule]}>
            <View style={{ width: 62 }}>
              <PlaceholderBar role="bodyStrong" width={42} />
            </View>
            <View style={{ flex: 1 }}>
              <PlaceholderBar role="secondary" width="80%" />
            </View>
          </View>
        ))}
      </Surface>
      {Array.from({ length: 2 }, (_, index) => (
        <View key={index} style={[styles.dayRow, rule]}>
          <PlaceholderBar role="secondary" width="45%" />
          <PlaceholderBar role="bodyStrong" width="65%" />
        </View>
      ))}
    </Loading>
  );
}

/** Holds the place of the Trip tab's chosen section while its pack is read or downloaded. */
export function TripSectionSkeleton({ section }: { section: TripView }) {
  if (section === 'roster') return <RosterSkeleton />;
  if (section === 'schedule') return <ScheduleSkeleton />;
  return (
    <Loading>
      <ListSkeleton rows={3} />
    </Loading>
  );
}

const styles = StyleSheet.create({
  between: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  buttons: { flexDirection: 'row', gap: space.sm, marginTop: space.xl },
  coach: { alignItems: 'center', gap: space.md },
  coaches: { marginTop: space.sm, paddingHorizontal: space.sm },
  next: { gap: space.xs },
  nextRow: { flexDirection: 'row', gap: 14, paddingVertical: 6 },
  panel: { padding: space.lg + 2 },
  dayRow: { justifyContent: 'center', minHeight: 62, paddingVertical: 9 },
  seatRow: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 60, paddingVertical: space.sm },
  stop: { flexDirection: 'row', paddingVertical: 9 },
});
