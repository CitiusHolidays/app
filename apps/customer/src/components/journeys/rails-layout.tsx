import { PageTitle, space, Spacer, TAB_BAR_CLEARANCE, useAppTheme } from '@citius/ui';
import { useMemo } from 'react';
import { Platform, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '@/i18n/i18n';

import { AnimatedFlashList } from './animated-list';
import type { JourneysLayoutProps } from './layout-props';
import { JourneyRail } from './rail';
import { journeyRails } from './rails';
import { RailsSkeleton } from './skeletons';
import { StatusBarBackdrop, useJourneysScroll } from './top-backdrop';

/**
 * Journeys B, the rails (board pick 10 as drawn): the title on paper, then each section as a
 * rail of peek cards, the trip under way or next on the first, taller rail.
 */
export function JourneysRails({ footer, kicker, loading, onOpen, onPressIn, refresh, rows, status, title, today }: JourneysLayoutProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { onScroll, scrollY } = useJourneysScroll(null);
  // Where the list rests: under the status bar's inset on iOS (automatic insets), at 0 on Android.
  const rest = Platform.OS === 'ios' ? -insets.top : 0;
  const rails = useMemo(() => journeyRails(rows), [rows]);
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
            <Spacer height={Platform.OS === 'ios' ? space.sm : insets.top + space.md} />
            <View style={{ gap: space.lg + 4, paddingBottom: space.lg, paddingHorizontal: theme.frame }}>
              <PageTitle kicker={kicker} title={title} />
              {status}
              {loading ? <RailsSkeleton label={t('common.loading')} /> : null}
            </View>
          </>
        }
        contentInsetAdjustmentBehavior="automatic"
        data={rails}
        keyExtractor={(rail) => rail.key}
        onScroll={onScroll}
        refreshControl={<RefreshControl onRefresh={refresh.onRefresh} refreshing={refresh.refreshing} tintColor={theme.color.muted} />}
        renderItem={({ item }) => <JourneyRail now={today} onOpen={onOpen} onPressIn={onPressIn} rail={item} />}
        scrollEventThrottle={16}
        style={{ backgroundColor: theme.color.ground }}
      />
      <StatusBarBackdrop from={rest} scrollY={scrollY} to={rest + space.md} />
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
