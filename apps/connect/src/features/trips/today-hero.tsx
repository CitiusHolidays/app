import { useToday } from '@citius/core/clock';
import { CSS_EASE_OUT, Icon, motion, PageTitle, PressableScale, SkeletonReveal, space, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { DestinationCover, useCoverInset } from '@/components/destination-cover';
import { FreshnessStamp } from '@/components/freshness';
import { useOutbox } from '@/features/expenses/outbox-context';
import { useFieldSync } from '@/features/field-sync/field-sync-context';
import { type WaitingPlace, waitingLabel, waitingWork } from '@/features/field-sync/waiting';
import { useCanReachServer } from '@/features/gate/reach';
import { freshnessLabel } from '@/features/trip-pack/trip-pack';
import { dateKicker, formatDateRange } from '@/lib/dates';
import { useLargeText } from '@/lib/large-text';

import { TripHeroSkeleton } from './skeletons';
import { phaseLabel } from './trips';
import { tripsPending } from './trips-list';
import { useTrips } from './trips-context';

/**
 * A fact on the poster: white in an outline (Direction A's chip). At large text a fact
 * wider than the card wraps between words ("JC-DEVAPP-" / "002", "Updated" / "03:07") instead of
 * being cut, and the pill's corners come in so the curve never cuts a letter of its second line.
 */
function HeroTag({ icon, label, tone = 'plain', trailing }: { icon?: ReactNode; label: string; tone?: 'plain' | 'live' | 'waiting'; trailing?: ReactNode }) {
  const theme = useAppTheme();
  const large = useLargeText();
  return (
    <View
      style={{
        alignItems: 'center',
        borderColor: theme.color.photoOutline,
        borderRadius: large ? theme.radius.inset : 999,
        borderStyle: tone === 'waiting' ? 'dashed' : 'solid',
        borderWidth: 1,
        flexDirection: 'row',
        gap: 6,
        minHeight: 28,
        paddingHorizontal: 12,
      }}
    >
      {tone === 'live' ? (
        <View
          style={{
            backgroundColor: theme.color.onDarkSuccess,
            borderRadius: 4,
            flexShrink: 0,
            height: 7,
            width: 7,
          }}
        />
      ) : (
        icon
      )}
      <Text numberOfLines={large ? undefined : 1} style={{ color: theme.color.onGlass, flexShrink: 1 }} tabular variant="label">
        {label}
      </Text>
      {trailing}
    </View>
  );
}

/** Where each kind of waiting work is looked at. */
const PLACES: Record<WaitingPlace, { href: '/headcount' | '/announce' | '/expenses'; name: string }> = {
  announcements: { href: '/announce', name: 'Announcements' },
  expenses: { href: '/expenses', name: 'Expenses' },
  headcount: { href: '/headcount', name: 'Headcount' },
};

/**
 * This trip's work saved on the phone that the office does not have yet, so offline work is never
 * invisible. Tapping it opens the screen where that work is.
 */
function WaitingTag({ jobCardId }: { jobCardId: string }) {
  const theme = useAppTheme();
  const sync = useFieldSync();
  const outbox = useOutbox();
  const waiting = waitingWork(sync.items, outbox.items, jobCardId);
  const label = waitingLabel(waiting);
  if (!label || !waiting.place) return null;
  const place = PLACES[waiting.place];
  return (
    <PressableScale
      accessibilityHint={`Opens ${place.name}`}
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={{ bottom: 7, top: 7 }}
      onPress={() => router.navigate(place.href)}
    >
      <HeroTag label={label} tone="waiting" trailing={<Icon color={theme.color.onGlass} ios="chevron.right" md="chevron_right" size={11} />} />
    </PressableScale>
  );
}

/** The trip's facts as outlined chips on the poster: its dates, its batches, and work waiting to send. */
function HeroFacts({ dates, jobCardId }: { dates: string; jobCardId: string }) {
  const theme = useAppTheme();
  const { pack } = useTrips('pack');
  const batches = pack?.batches ?? [];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
      <HeroTag label={dates} />
      {batches.length > 0 ? (
        <HeroTag
          icon={<Icon color={theme.color.onGlass} ios="bus" md="directions_bus" size={13} />}
          label={batches.length <= 3 ? batches.map((batch) => batch.label).join(' · ') : `${batches.length} batches`}
        />
      ) : null}
      <WaitingTag jobCardId={jobCardId} />
    </View>
  );
}

/**
 * How fresh the trip on this phone is, as a small raised pill beside the screen's title: a green
 * dot and the time it was last updated. It keeps its place from the first frame and only fades
 * in, so the office being reached a moment after launch does not move the title.
 */
export function SyncPill() {
  const theme = useAppTheme();
  const canReachServer = useCanReachServer();
  // The label only names the day when the save was on an earlier one, so it changes at midnight.
  const today = useToday();
  const { pack, packProblem, tripsProblem, tripsSavedAt } = useTrips('pack', 'packProblem', 'tripsProblem', 'tripsSavedAt');
  const savedAt = pack?.savedAt ?? tripsSavedAt;
  const fresh = Boolean(canReachServer && !(packProblem ?? tripsProblem) && savedAt);
  if (!savedAt) return null;
  return (
    <Animated.View
      accessibilityElementsHidden={!fresh}
      importantForAccessibility={fresh ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.sync,
        {
          backgroundColor: theme.color.card,
          borderRadius: theme.radius.chip,
          boxShadow: `0px 0px 0px 1px ${theme.color.rule}`,
        },
        {
          opacity: fresh ? 1 : 0,
          transitionDuration: motion.contentInsert,
          transitionProperty: 'opacity',
          transitionTimingFunction: CSS_EASE_OUT,
        },
      ]}
      testID="hero-fresh"
    >
      <View style={[styles.syncDot, { backgroundColor: theme.color.success }]} />
      <Text tabular variant="label">
        {freshnessLabel(savedAt, today).replace('Saved, updated', 'Synced')}
      </Text>
    </Animated.View>
  );
}

/**
 * The opening, after Direction A: the screen's title with the date, the trip day and a synced
 * pill, then the trip as a band on the photo of its destination (cached, so it opens offline) or
 * the Citius night poster: the client in the display serif (clear of the poster's planes), the place and job code in mono, and its dates,
 * batches and waiting work as outlined chips. Offline or failing, the
 * notice under the card says so in words. While the trip list is still coming, a card of the same
 * size holds its place.
 */
export function TripHero() {
  const { selected, tripsStatus } = useTrips('selected', 'tripsStatus');
  // The card crossfades in over its placeholder when the trip list lands after the screen opened.
  return (
    <SkeletonReveal loading={!selected && tripsPending(tripsStatus)} skeleton={<TripHeroSkeleton />}>
      <HeroCard />
    </SkeletonReveal>
  );
}

/** The card itself, or the plain "Today" heading when there is no trip to show. */
function HeroCard() {
  const theme = useAppTheme();
  // The date and the trip day change at midnight, and only then does the clock re-render this.
  const today = useToday();
  const { pack, packProblem, selected, tripsProblem, tripsSavedAt } = useTrips('pack', 'packProblem', 'selected', 'tripsProblem', 'tripsSavedAt');
  // At large text the trip's name and place wrap in full instead of being cut; the card grows.
  const large = useLargeText();
  const cover = pack?.cover ?? null;
  // On the night poster the name stops short of the planes in its top right, as in Direction A.
  const inset = useCoverInset(cover, BAND_PAD);
  if (!selected) {
    return <PageTitle kicker={dateKicker(today)} title="Today" />;
  }
  const kicker = [dateKicker(today), phaseLabel(selected, today)].join(' · ');
  const title = selected.clientName || selected.jobCode;
  const place = [selected.destination || 'Destination not set', selected.jobCode].join(' · ');
  const dates = formatDateRange(selected.travelStartDate, selected.travelEndDate);
  return (
    <View style={{ gap: space.lg }}>
      <PageTitle kicker={kicker} title="Today" trailing={<SyncPill />} />
      <View
        style={{
          borderRadius: theme.radius.hero,
          minHeight: 150,
          overflow: 'hidden',
        }}
      >
        <DestinationCover photo={cover} />
        <View
          style={{
            flex: 1,
            gap: space.md - 2,
            justifyContent: 'flex-end',
            padding: BAND_PAD,
          }}
        >
          {/* The words are one heading; the chips under them stay separate, so the waiting one can be tapped. */}
          <View accessibilityLabel={[title, place, dates].join('. ')} accessibilityRole="header" accessible style={{ gap: space.xs + 2 }}>
            <Text numberOfLines={large ? undefined : 2} style={{ color: theme.color.onGlass, paddingRight: inset }} testID="hero-title" variant="display">
              {title}
            </Text>
            <Text numberOfLines={large ? undefined : 1} style={{ color: theme.color.onGlassMuted }} variant="mono">
              {place}
            </Text>
          </View>
          <HeroFacts dates={dates} jobCardId={selected.id} />
        </View>
      </View>
      <FreshnessStamp gap={space.md} part="notice" problem={packProblem ?? tripsProblem} savedAt={pack?.savedAt ?? tripsSavedAt} />
    </View>
  );
}

/** The band's inner margin. */
const BAND_PAD = space.lg + 2;

const styles = StyleSheet.create({
  sync: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    minHeight: 30,
    paddingHorizontal: 12,
  },
  syncDot: { borderRadius: 4, flexShrink: 0, height: 7, width: 7 },
});
