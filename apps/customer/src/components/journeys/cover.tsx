import type { TripSummary } from '@citius/backend/customer';
import { PageTitle, space, Spacer, TAB_BAR_CLEARANCE, useAppTheme, Wordmark } from '@citius/ui';
import { type ReactNode, useMemo } from 'react';
import { Platform, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRefreshColours } from '@/components/refresh-colours';
import { statusVeilRange, veilIn } from '@/components/status-veil';
import type { JourneyRow } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';

import { AnimatedFlashList } from './animated-list';
import type { CardOpen } from './photo-card';
import { JourneyRail } from './rail';
import { journeyRails, railOrdinals } from './rails';
import { RailSkeleton } from './skeletons';
import { StatusBarBackdrop, useJourneysScroll } from './top-backdrop';

/** What Journeys draws from; `app/(tabs)/index.tsx` builds it. */
interface JourneysCoverProps {
  /** The invite pass under the trips (or alone, under the empty state). */
  footer: ReactNode;
  kicker: string;
  /** Asking for the first answer: draw the rail's placeholder. */
  loading: boolean;
  onOpen: (open: CardOpen) => void;
  onPressIn: (trip: TripSummary) => void;
  refresh: { onRefresh: () => void; refreshing: boolean };
  rows: JourneyRow[];
  /** Freshness, "not saved", the empty state and the interactive marker: what sits above the trips. */
  status: ReactNode;
  title: string;
  today: number;
}

/** The space between the blocks above the trips (freshness, the invite pass, the empty state). */
export const COVER_GAP = space.lg + 4;

/**
 * Journeys after Direction A: the title on the stone ground with the Citius wordmark beside it
 * and the date under it, then the trip happening now or next as the first card of a rail, the
 * trips coming up peeking at its edge, past trips on their own rail, and the pass. The paper
 * veil comes in under the status bar as the title scrolls up to it.
 */
export function JourneysCover({ footer, kicker, loading, onOpen, onPressIn, refresh, rows, status, title, today }: JourneysCoverProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const rails = useMemo(() => journeyRails(rows), [rows]);
  // Each rail's first card's place among Journeys' cards (CH7).
  const firstOrdinals = useMemo(() => railOrdinals(rails), [rails]);
  const { onScroll, scrollY } = useJourneysScroll(null);
  const refreshColours = useRefreshColours(false);
  return (
    <View style={styles.fill}>
      <AnimatedFlashList
        ListFooterComponent={
          <>
            {footer ? <View style={{ paddingHorizontal: theme.frame, paddingTop: space.sm }}>{footer}</View> : null}
            <Spacer height={insets.bottom + TAB_BAR_CLEARANCE} />
          </>
        }
        ListHeaderComponent={
          <>
            <View style={{ paddingHorizontal: theme.frame }}>
              <Spacer height={insets.top + space.md} />
              <PageTitle kicker={kicker} title={title} trailing={<Wordmark />} />
            </View>
            <View style={{ gap: COVER_GAP, paddingBottom: space.lg, paddingHorizontal: theme.frame, paddingTop: space.lg }}>{status}</View>
            {loading ? <RailSkeleton label={t('common.loading')} /> : null}
          </>
        }
        contentInsetAdjustmentBehavior="never"
        data={rails}
        keyExtractor={(rail) => rail.key}
        onScroll={onScroll}
        refreshControl={
          <RefreshControl
            {...refreshColours}
            onRefresh={refresh.onRefresh}
            progressViewOffset={Platform.OS === 'android' ? insets.top : undefined}
            refreshing={refresh.refreshing}
          />
        }
        renderItem={({ item }) => <JourneyRail firstOrdinal={firstOrdinals.get(item.key) ?? 0} now={today} onOpen={onOpen} onPressIn={onPressIn} rail={item} />}
        scrollEventThrottle={16}
        style={{ backgroundColor: theme.color.ground }}
      />
      <StatusBarBackdrop scrollY={scrollY} stops={veilIn(statusVeilRange(space.md))} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
