import { useToday } from '@citius/core/clock';
import { CSS_EASE_OUT, Icon, motion, PressableScale, SkeletonReveal, space, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { DestinationCover } from '@/components/destination-cover';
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
 * A fact on the photo: white on a dark glass pill, so it reads on any picture. At large text a fact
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
        backgroundColor: theme.color.glass,
        borderColor: theme.color.glassEdge,
        borderRadius: large ? theme.radius.inset : 999,
        borderStyle: tone === 'waiting' ? 'dashed' : 'solid',
        borderWidth: 1,
        flexDirection: 'row',
        gap: 6,
        minHeight: 30,
        paddingHorizontal: 12,
      }}
    >
      {tone === 'live' ? <View style={{ backgroundColor: theme.color.onDarkSuccess, borderRadius: 4, height: 7, width: 7 }} /> : icon}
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

/** The trip's facts as pills on the photo: code, batches, work waiting to send, and freshness. */
function HeroFacts({ jobCardId, jobCode }: { jobCardId: string; jobCode: string }) {
  const theme = useAppTheme();
  const canReachServer = useCanReachServer();
  // The label only names the day when the save was on an earlier one, so it changes at midnight.
  const today = useToday();
  const { pack, packProblem, tripsProblem, tripsSavedAt } = useTrips('pack', 'packProblem', 'tripsProblem', 'tripsSavedAt');
  const savedAt = pack?.savedAt ?? tripsSavedAt;
  const fresh = Boolean(canReachServer && !(packProblem ?? tripsProblem) && savedAt);
  const batches = pack?.batches.length ?? 0;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
      <HeroTag label={jobCode} />
      {batches > 0 ? (
        <HeroTag icon={<Icon color={theme.color.onGlass} ios="bus" md="directions_bus" size={13} />} label={`${batches} ${batches === 1 ? 'batch' : 'batches'}`} />
      ) : null}
      <WaitingTag jobCardId={jobCardId} />
      {/* The freshness pill keeps its place from the first frame and only fades, so the office
          being reached a moment after launch does not add a row of pills and jump the title. */}
      {savedAt ? (
        <Animated.View
          accessibilityElementsHidden={!fresh}
          importantForAccessibility={fresh ? 'auto' : 'no-hide-descendants'}
          style={{ opacity: fresh ? 1 : 0, transitionDuration: motion.contentInsert, transitionProperty: 'opacity', transitionTimingFunction: CSS_EASE_OUT }}
          testID="hero-fresh"
        >
          <HeroTag label={freshnessLabel(savedAt, today).replace('Saved, updated', 'Updated')} tone="live" />
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * The opening: the trip on a photo of its destination (cached, so it opens offline), with the date
 * and trip day, the client, the place and dates, and its facts as pills. Offline or failing, the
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
  if (!selected) {
    return (
      <View accessible accessibilityRole="header" style={{ gap: space.xs + 2 }}>
        <Text tone="muted" variant="mono">
          {dateKicker(today)}
        </Text>
        <Text variant="display">Today</Text>
      </View>
    );
  }
  const kicker = [dateKicker(today), phaseLabel(selected, today)].join(' · ');
  const title = selected.clientName || selected.jobCode;
  const where = `${selected.destination || 'Destination not set'} · ${formatDateRange(selected.travelStartDate, selected.travelEndDate)}`;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ borderRadius: theme.radius.hero, minHeight: 300, overflow: 'hidden' }}>
        <DestinationCover photo={pack?.cover ?? null} />
        <View style={{ flex: 1, justifyContent: 'space-between', padding: space.lg + 2 }}>
          {/* The words are one heading; the pills under them stay separate, so the waiting one can be tapped. */}
          <View accessibilityLabel={[title, kicker, where].join('. ')} accessibilityRole="header" accessible style={{ flex: 1, justifyContent: 'space-between' }}>
            <Text style={{ color: theme.color.onGlassMuted }} variant="mono">
              {kicker}
            </Text>
            <View style={{ gap: space.xs, paddingBottom: space.sm + 2 }}>
              <Text numberOfLines={large ? undefined : 3} style={{ color: theme.color.onGlass }} variant="display">
                {title}
              </Text>
              <Text numberOfLines={large ? undefined : 1} style={{ color: theme.color.onGlassMuted }} variant="secondary">
                {where}
              </Text>
            </View>
          </View>
          <HeroFacts jobCardId={selected.id} jobCode={selected.jobCode} />
        </View>
      </View>
      <FreshnessStamp gap={space.md} part="notice" problem={packProblem ?? tripsProblem} savedAt={pack?.savedAt ?? tripsSavedAt} />
    </View>
  );
}
