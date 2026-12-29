import { useToday } from '@citius/core/clock';
import { Banner, BUTTON_MAX_RADIUS, CSS_EASE_OUT, Icon, motion, NightPoster, NOTICE_IN, NOTICE_OUT, NoticeRoom, PageTitle, PressableScale, SkeletonReveal, space, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { PosterEdge, useCoverInset } from '@/components/destination-cover';
import { CodeTitle, PlaceLine } from '@/components/place-line';
import { useOutbox } from '@/features/expenses/outbox-context';
import { useFieldSync } from '@/features/field-sync/field-sync-context';
import { useFieldStatus } from '@/features/field-sync/status-layer';
import { type WaitingPlace, waitingLabel, waitingWork } from '@/features/field-sync/waiting';
import { useCanReachServer } from '@/features/gate/reach';
import { freshnessLabel } from '@/features/trip-pack/trip-pack';
import { dateKicker, formatDateRange, midnightOf } from '@/lib/dates';
import { useLargeText } from '@/lib/large-text';
import { round } from '@/lib/round';

import { TRIP_CARD_HEIGHT } from './accessory-metrics';
import { namedGroups } from './plan-groups';
import { TripHeroSkeleton } from './skeletons';
import { phaseLabel } from './trips';
import { NO_TRIPS, tripsPending } from './trips-list';
import { type TripSummary, useTrips } from './trips-context';

/**
 * A fact on the poster: white in an outline (Direction A's chip). At large text a fact
 * wider than the card wraps between words ("9 Dec –" / "16 Dec") instead of
 * being cut, and the pill's corners come in so the curve never cuts a letter of its second line.
 */
function HeroTag({ icon, label, tone = 'plain', trailing }: { icon?: ReactNode; label: string; tone?: 'plain' | 'live' | 'waiting'; trailing?: ReactNode }) {
  const theme = useAppTheme();
  const large = useLargeText();
  return (
    <View
      style={{
        alignItems: 'center',
        borderColor: theme.color.onNavyLine,
        borderRadius: large ? theme.radius.inner : theme.radius.pill,
        borderStyle: tone === 'waiting' ? 'dashed' : 'solid',
        borderWidth: 1,
        flexDirection: 'row',
        flexShrink: 1,
        gap: 6,
        // Never wider than the card's own words: a longer fact wraps inside its outline.
        maxWidth: '100%',
        minHeight: 28,
        paddingHorizontal: 12,
      }}
      testID="hero-tag"
    >
      {tone === 'live' ? (
        <View
          style={{
            ...round(7),
            backgroundColor: theme.color.onNavySuccess,
            flexShrink: 0,
          }}
        />
      ) : (
        icon
      )}
      <Text numberOfLines={large ? undefined : 1} style={{ color: theme.color.onNavy, flexShrink: 1 }} tabular variant="label">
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
  const { orb } = useFieldStatus();
  if (!label || !waiting.place) return null;
  // Offline, the pill beside the title already counts what waits; a refusal is still said here.
  if (waiting.stuck === 0 && orb?.kind === 'offline') return null;
  const place = PLACES[waiting.place];
  return (
    <PressableScale
      accessibilityHint={`Opens ${place.name}`}
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={{ bottom: 8, top: 8 }}
      onPress={() => router.navigate(place.href)}
      outerStyle={styles.tagLink}
    >
      <HeroTag label={label} tone="waiting" trailing={<Icon color={theme.color.onNavy} ios="chevron.right" md="chevron_right" size={11} />} />
    </PressableScale>
  );
}

/** The trip's facts as outlined chips on the poster: its dates, its coaches, and work waiting to send. */
function HeroFacts({ dates, jobCardId }: { dates: string; jobCardId: string }) {
  const theme = useAppTheme();
  const { pack } = useTrips('pack');
  const coaches = pack ? namedGroups(pack) : [];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
      <HeroTag label={dates} />
      {coaches.length > 0 ? (
        <HeroTag
          icon={<Icon color={theme.color.onNavy} ios="bus" md="directions_bus" size={13} />}
          label={coaches.length <= 3 ? coaches.map((coach) => coach.name).join(' · ') : `${coaches.length} coaches`}
        />
      ) : null}
      <WaitingTag jobCardId={jobCardId} />
    </View>
  );
}

/**
 * How fresh the trip on this phone is, as a small raised pill beside the screen's title: a green
 * dot and the time it was last updated, or that the phone is offline and how much waits to be sent.
 * It keeps its place from the first frame and only fades in, so the office being reached a moment
 * after launch does not move the title. Its words wrap inside it before it is wider than the page.
 * Every page that has one gives the same words, from the phone's own status.
 */
export function SyncPill() {
  const theme = useAppTheme();
  const { orb } = useFieldStatus();
  const offline = orb?.kind === 'offline' ? orb.label : null;
  const canReachServer = useCanReachServer();
  // The label only names the day when the save was on an earlier one, so it changes at midnight.
  const today = useToday();
  const { pack, packProblem, tripsProblem, tripsSavedAt } = useTrips('pack', 'packProblem', 'tripsProblem', 'tripsSavedAt');
  const savedAt = pack?.savedAt ?? tripsSavedAt;
  const shown = offline !== null || Boolean(canReachServer && !(packProblem ?? tripsProblem) && savedAt);
  if (!savedAt && !offline) return null;
  return (
    <Animated.View
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.sync,
        {
          backgroundColor: theme.color.raised,
          // Half its one-line height at normal text; on two lines its curve never cuts a letter.
          borderRadius: BUTTON_MAX_RADIUS,
          boxShadow: theme.elevation.touch,
        },
        {
          opacity: shown ? 1 : 0,
          transitionDuration: motion.contentInsert,
          transitionProperty: 'opacity',
          transitionTimingFunction: CSS_EASE_OUT,
        },
      ]}
      testID="hero-fresh"
    >
      {offline ? <Icon color={theme.color.now} ios="wifi.slash" md="wifi_off" size={15} /> : <View style={[styles.syncDot, { backgroundColor: theme.color.success }]} />}
      <Text style={styles.syncWords} tabular variant="label">
        {offline ?? freshnessLabel(savedAt!, today).replace('Saved, updated', 'Synced')}
      </Text>
    </Animated.View>
  );
}

/**
 * The opening: the screen's title with the date, the trip day and how fresh it is, then the trip as
 * a navy card with the logo's planes: the client's name, the place and job code, and its dates,
 * coaches and waiting work as outlined chips. The card is the same with or without a destination
 * photo; the photo is on the Trip tab. While the trip list is still coming, a card of the same size
 * holds its place.
 */
export function TripHero() {
  const { selected, tripsStatus } = useTrips('selected', 'tripsStatus');
  // The card crossfades in over its placeholder when the trip list lands after the screen opened.
  return (
    <SkeletonReveal loading={!selected && tripsPending(tripsStatus)} skeleton={<TripHeroSkeleton />}>
      <Opening />
    </SkeletonReveal>
  );
}

/** The title, whether this is only what the phone saved, and the trip or that there is none. */
function Opening() {
  // The date and the trip day change at midnight, and only then does the clock re-render this.
  const today = useToday();
  const { selected, tripsStatus } = useTrips('selected', 'tripsStatus');
  const kicker = selected ? [dateKicker(today), phaseLabel(selected, today)].join(' · ') : dateKicker(today);
  return (
    <View>
      <PageTitle kicker={kicker} title="Today" trailing={<SyncPill />} />
      {selected ? <SavedNote today={today} /> : null}
      {selected ? <TripCard trip={selected} /> : tripsStatus.kind === 'empty' ? <NoTrips /> : null}
      {selected ? <ProblemNote /> : null}
    </View>
  );
}

/** Without the office, the page is a saved copy and says so; one saved on an earlier day says when. */
function SavedNote({ today }: { today: number }) {
  const { orb } = useFieldStatus();
  const { pack, tripsSavedAt } = useTrips('pack', 'tripsSavedAt');
  const savedAt = pack?.savedAt ?? tripsSavedAt;
  if (!orb) return null;
  const when = savedAt && midnightOf(savedAt) !== midnightOf(today) ? freshnessLabel(savedAt, today).replace('Saved', '') : '';
  return (
    <Text tone="quiet" variant="secondary">
      {`Showing what is saved on this phone${when}`}
    </Text>
  );
}

/** Why the last refresh failed, under the card, and how old the copy on show is. */
function ProblemNote() {
  const today = useToday();
  const { pack, packProblem, tripsProblem, tripsSavedAt } = useTrips('pack', 'packProblem', 'tripsProblem', 'tripsSavedAt');
  const problem = packProblem ?? tripsProblem;
  const savedAt = pack?.savedAt ?? tripsSavedAt;
  return (
    <NoticeRoom gap={0} shown={Boolean(problem)}>
      <LayoutAnimationConfig skipEntering>
        {problem ? (
          <Animated.View entering={NOTICE_IN} exiting={NOTICE_OUT} style={styles.problem}>
            <Banner tone="attention">
              <Text variant="secondary">{problem}</Text>
              {savedAt ? (
                <Text tabular tone="now" variant="meta">
                  {freshnessLabel(savedAt, today)}
                </Text>
              ) : null}
            </Banner>
          </Animated.View>
        ) : null}
      </LayoutAnimationConfig>
    </NoticeRoom>
  );
}

/** Citius night with the two planes, always: words stop short of the planes, which large text drops. */
function NavyCard({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  const large = useLargeText();
  return (
    <View style={{ backgroundColor: theme.color.navy, borderRadius: theme.radius.card, marginTop: space.lg + 2, minHeight: TRIP_CARD_HEIGHT, overflow: 'hidden' }} testID="trip-card">
      <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.navy }]}>
        <NightPoster planes={large ? 0 : PLANES} />
        <PosterEdge />
      </View>
      <View style={styles.cardBody}>{children}</View>
    </View>
  );
}

function TripCard({ trip }: { trip: TripSummary }) {
  // At large text the words wrap in full instead of being cut; the card grows.
  const large = useLargeText();
  const inset = useCoverInset(null, CARD_PAD, PLANES);
  const title = trip.clientName || trip.jobCode;
  const place = trip.destination || 'Destination not set';
  const dates = formatDateRange(trip.travelStartDate, trip.travelEndDate);
  return (
    <NavyCard>
      {/* The words are one heading; the chips under them stay separate, so the waiting one can be tapped. */}
      <View accessibilityLabel={[title, `${place} · ${trip.jobCode}`, dates].join('. ')} accessibilityRole="header" accessible style={styles.cardWords}>
        {/* The name in full, clear of the planes, on as many lines as it needs. */}
        {large && title === trip.jobCode ? (
          <CodeTitle code={title} inset={CARD_PAD} testID="hero-title" tone="onNavy" variant="title" />
        ) : (
          <Text style={{ paddingRight: inset }} testID="hero-title" tone="onNavy" variant="title">
            {title}
          </Text>
        )}
        <PlaceLine code={trip.jobCode} inset={CARD_PAD} place={place} tone="onNavyQuiet" />
      </View>
      <HeroFacts dates={dates} jobCardId={trip.id} />
    </NavyCard>
  );
}

/** Nobody has assigned this tour manager a trip yet. */
function NoTrips() {
  const inset = useCoverInset(null, CARD_PAD, PLANES);
  const [title, ...rest] = NO_TRIPS.split('. ');
  return (
    <NavyCard>
      <View accessible style={styles.noTrips}>
        <Text style={{ paddingRight: inset }} tone="onNavy" variant="title">
          {title}
        </Text>
        <Text tone="onNavyQuiet" variant="secondary">
          {rest.join('. ')}
        </Text>
      </View>
    </NavyCard>
  );
}

/** The planes' size on the card, and the card's inner margin. */
const PLANES = 0.5;
const CARD_PAD = space.lg + 2;

const styles = StyleSheet.create({
  cardBody: { flexGrow: 1, gap: space.xs + 2, padding: CARD_PAD },
  cardWords: { flexGrow: 1, gap: space.md, justifyContent: 'space-between', marginTop: -space.xs },
  noTrips: { gap: 10, marginTop: -space.xs },
  problem: { paddingTop: space.md },
  sync: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    maxWidth: '100%',
    minHeight: 30,
    paddingHorizontal: 12,
    paddingVertical: space.xs,
  },
  tagLink: { maxWidth: '100%' },
  syncDot: { ...round(7), flexShrink: 0 },
  syncWords: { flexShrink: 1 },
});
