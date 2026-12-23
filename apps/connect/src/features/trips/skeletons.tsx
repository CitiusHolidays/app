import { BUTTON_MAX_RADIUS, PageTitle, PlaceholderBar, SkeletonBlock, SkeletonCircle, space, Surface, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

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
 * way, so it never moves), then a band of the real card's least height with its title, place and
 * chips at the foot.
 */
export function TripHeroSkeleton() {
  const theme = useAppTheme();
  return (
    <View style={{ gap: space.lg }}>
      <PageTitle title="Today" />
      <Loading>
        <View
          style={{
            backgroundColor: theme.color.fill,
            borderRadius: theme.radius.card,
            gap: space.md - 2,
            justifyContent: 'flex-end',
            minHeight: 150,
            padding: space.lg + 2,
          }}
          testID="hero-skeleton-band"
        >
          <View style={{ gap: space.xs + 2 }}>
            <PlaceholderBar role="display" width="60%" />
            <PlaceholderBar role="secondary" width="45%" />
          </View>
          <View style={{ flexDirection: 'row', gap: space.xs + 2 }}>
            <SkeletonBlock style={{ borderRadius: theme.radius.pill, height: 28, width: 88 }} />
            <SkeletonBlock style={{ borderRadius: theme.radius.pill, height: 28, width: 72 }} />
          </View>
        </View>
      </Loading>
    </View>
  );
}

/** Today's headcount card: label, count, tick strip, the five "still to mark" faces and two buttons. */
export function HeadcountSkeleton() {
  const theme = useAppTheme();
  const button = Math.max(48, theme.minTarget);
  return (
    <Loading>
      <Surface style={{ gap: space.lg }} variant="hero">
        <View style={{ justifyContent: 'center', minHeight: 18 }}>
          <PlaceholderBar role="label" width="45%" />
        </View>
        <View style={{ gap: space.md }}>
          <PlaceholderBar role="figure" width="40%" />
          <SkeletonBlock style={{ height: 24 }} />
        </View>
        <Surface style={[styles.faces, { backgroundColor: theme.color.raised, borderColor: theme.color.line }]} variant="inset">
          <PlaceholderBar role="label" width="35%" />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {Array.from({ length: 5 }, (_, index) => (
              <View key={index} style={{ alignItems: 'center', gap: 6, width: 46 }}>
                <SkeletonCircle size={40} />
                <PlaceholderBar role="label" width={36} />
              </View>
            ))}
          </View>
        </Surface>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={{ flex: 1.3 }}>
            <SkeletonBlock style={{ borderRadius: BUTTON_MAX_RADIUS, height: button }} />
          </View>
          <View style={{ flex: 1 }}>
            <SkeletonBlock style={{ borderRadius: BUTTON_MAX_RADIUS, height: button }} />
          </View>
        </View>
      </Surface>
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

const ROSTER_GROUPS = [
  { id: 'first', rows: 3 },
  { id: 'second', rows: 2 },
] as const;

/** The roster: its count line, then batches of a header over a card of rows. */
function RosterSkeleton() {
  return (
    <Loading gap={space.lg}>
      <PlaceholderBar role="secondary" width="65%" />
      {ROSTER_GROUPS.map(({ id, rows }) => (
        <View key={id} style={{ gap: space.sm }}>
          <View style={{ paddingHorizontal: space.xs }}>
            <PlaceholderBar role="label" width="30%" />
          </View>
          <ListSkeleton rows={rows} />
        </View>
      ))}
    </Loading>
  );
}

/** The schedule card: a summary, then a few days on the timeline. */
function ScheduleSkeleton() {
  return (
    <Loading>
      <Surface style={{ gap: space.lg }}>
        <PlaceholderBar role="section" width="50%" />
        {Array.from({ length: 4 }, (_, index) => (
          <View key={index} style={{ flexDirection: 'row', gap: space.md }}>
            <SkeletonCircle size={22} />
            <View style={{ flex: 1, gap: 2, paddingTop: 2 }}>
              <PlaceholderBar role="label" width="35%" />
              <PlaceholderBar role="secondary" width="80%" />
            </View>
          </View>
        ))}
      </Surface>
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
  // The outlined panel of `StillToMark`.
  faces: { borderWidth: 1, gap: space.md },
});
