import type { TripSummary } from '@citius/backend/customer';
import { SectionTitle, space, Spacer, TAB_BAR_CLEARANCE, Text, useAppTheme, useLargeText, Wordmark } from '@citius/ui';
import { type ReactNode, useMemo, useState } from 'react';
import { Platform, RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TitleFreshness } from '@/components/freshness';
import { useRefreshColours } from '@/components/refresh-colours';
import { statusVeilRange, veilIn } from '@/components/status-veil';
import { titleTop } from '@/components/title-top';
import type { JourneyRow } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';

import { AnimatedFlashList } from './animated-list';
import { type CardOpen, tapWaits } from './card-open';
import { FirstViewportRise } from './first-viewport';
import { InvitePass } from './invite-pass';
import { InviteWindow, NoTrips, TripsNotSaved } from './lone-window';
import { PastRow } from './past-row';
import { JourneyRail } from './rail';
import { journeyWall } from './rails';
import { type RowFoot, sameHeights } from './row-foot';
import { windowSizes } from './sizes';
import { RailSkeleton } from './skeletons';
import { StatusBarBackdrop, useJourneysScroll } from './top-backdrop';
import { UnderRow } from './under-row';

/** What Journeys draws from; `app/(tabs)/index.tsx` builds it. */
export interface JourneysCoverProps {
  /** An invite link waits to be opened. */
  invited: boolean;
  kicker: string;
  onInvite: () => void;
  onOpen: (open: CardOpen) => void;
  onPressIn: (trip: TripSummary) => void;
  refresh: { onRefresh: () => void; refreshing: boolean };
  rows: JourneyRow[];
  offline: boolean;
  savedAt: number | null;
  /** loading: asking for the first answer. unavailable: nothing saved to show. shown: the trips, or none. */
  state: 'loading' | 'shown' | 'unavailable';
  today: number;
}

/** The screen's title on the wall, the date (or how fresh the trips are) under it, and Citius's wordmark. */
function Title({ kicker, offline, savedAt }: { kicker: string; offline: boolean; savedAt: number | null }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const { t } = useI18n();
  return (
    <View style={[styles.title, { paddingHorizontal: theme.frame }]}>
      <Text accessibilityRole="header" variant="display">
        {t('journeys.title')}
      </Text>
      <TitleFreshness offline={offline} savedAt={savedAt}>
        {/* At the largest text the date gives its room to the trips. */}
        {large ? null : (
          <Text tone="quiet" variant="secondary">
            {kicker}
          </Text>
        )}
      </TitleFreshness>
      {large ? null : (
        <View style={[styles.logo, { right: theme.frame }]}>
          <Wordmark height={26} />
        </View>
      )}
    </View>
  );
}

/** What stands on the wall: the trips' windows, or one window that says why there are none. */
function Wall({ foot, front, invited, onInvite, onOpen, onPressIn, state, today }: Pick<JourneysCoverProps, 'invited' | 'onInvite' | 'onOpen' | 'onPressIn' | 'state' | 'today'> & { foot: RowFoot; front: readonly TripSummary[] }) {
  const { t } = useI18n();
  if (state === 'loading') return <RailSkeleton label={t('common.loading')} />;
  if (state === 'unavailable') return <TripsNotSaved />;
  if (front.length > 0) return <JourneyRail foot={foot} now={today} onOpen={onOpen} onPressIn={onPressIn} trips={front} />;
  return invited ? <InviteWindow onPress={onInvite} /> : <NoTrips />;
}

/**
 * Journeys as one lit wall: the trip happening now or next is the window at the front, the trips
 * after it are a pull to the left away, and the ones that are over are rows underneath, each with a
 * small window shut. With nothing to come, the latest trip that is over takes the front. No trips,
 * still loading and nothing saved are a window with its shade down, in the same place.
 * Virtualised, so only the past trips near the screen are drawn.
 */
export function JourneysCover({ invited, kicker, offline, onInvite, onOpen, onPressIn, refresh, rows, savedAt, state, today }: JourneysCoverProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { height, width } = useWindowDimensions();
  const sizes = windowSizes({ height, large: useLargeText(), width });
  const { earlier, front, past } = useMemo(() => journeyWall(rows), [rows]);
  const { onScroll, scrollY } = useJourneysScroll(null);
  const refreshColours = useRefreshColours(false);
  // With no trips the invite is the window itself; beside trips, or while they are on their way, it is a card.
  const card = invited && !(state === 'shown' && front.length === 0);
  const at = useSharedValue(0);
  const [heights, setHeights] = useState<readonly number[]>([]);
  const foot = useMemo((): RowFoot => ({ at, onHeights: (next) => setHeights((now) => (sameHeights(now, next) ? now : next)) }), [at]);
  const inFrame = (node: ReactNode, paddingTop: number) => <View style={{ paddingHorizontal: theme.frame, paddingTop }}>{node}</View>;
  const invite = inFrame(<InvitePass kind="waiting" onPress={onInvite} />, space.md + 2);
  // Only an iPhone has the "today" bar over its tabs.
  const besideBar = Platform.OS === 'ios' && front.length > 0;
  return (
    <View style={styles.fill}>
      <AnimatedFlashList
        ListFooterComponent={
          <>
            {invited || state === 'loading' ? null : inFrame(<InvitePass kind="entry" onPress={onInvite} />, space.lg + 4)}
            <Spacer height={insets.bottom + TAB_BAR_CLEARANCE} />
          </>
        }
        ListHeaderComponent={
          <>
            <Spacer height={titleTop(insets.top)} />
            <Title kicker={kicker} offline={offline} savedAt={savedAt} />
            {/* The top of a window's picture is clear, so it starts behind the title. */}
            <View style={{ marginTop: -sizes.lift }}>
              <Wall foot={foot} front={front} invited={invited} onInvite={onInvite} onOpen={onOpen} onPressIn={onPressIn} state={state} today={today} />
            </View>
            {card && besideBar ? <UnderRow at={at} heights={heights}>{invite}</UnderRow> : card ? invite : null}
            {past.length ? inFrame(<SectionTitle>{t(earlier ? 'journeys.earlier' : 'journeys.past')}</SectionTitle>, card ? space.lg + 4 : 0) : null}
          </>
        }
        contentInsetAdjustmentBehavior="never"
        data={past}
        keyExtractor={(trip) => trip.tripId}
        onScroll={onScroll}
        refreshControl={
          <RefreshControl
            {...refreshColours}
            onRefresh={refresh.onRefresh}
            progressViewOffset={Platform.OS === 'android' ? insets.top : undefined}
            refreshing={refresh.refreshing}
          />
        }
        renderItem={({ index, item }) => (
          <FirstViewportRise ordinal={front.length + index}>
            <PastRow now={today} onOpen={(trip) => (tapWaits() ? undefined : onOpen({ pixelWidth: 0, rect: null, trip }))} onPressIn={onPressIn} trip={item} />
          </FirstViewportRise>
        )}
        scrollEventThrottle={16}
        style={{ backgroundColor: theme.color.paper }}
      />
      <StatusBarBackdrop scrollY={scrollY} stops={veilIn(statusVeilRange(space.md))} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  logo: { position: 'absolute', top: 11 },
  // Over the windows, whose clear edge reaches behind it.
  title: { pointerEvents: 'box-none', zIndex: 1 },
});
