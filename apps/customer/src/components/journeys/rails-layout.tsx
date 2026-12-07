import { PageTitle, space, Spacer, TAB_BAR_CLEARANCE, useAppTheme } from '@citius/ui';
import { FlashList } from '@shopify/flash-list';
import { useMemo } from 'react';
import { Platform, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '@/i18n/i18n';

import type { JourneysLayoutProps } from './layout-props';
import { JourneyRail } from './rail';
import { journeyRails } from './rails';
import { RailsSkeleton } from './skeletons';

/**
 * Journeys B, the rails (board pick 10 as drawn): the title on paper, then each section as a
 * rail of peek cards, the trip under way or next on the first, taller rail.
 */
export function JourneysRails({ footer, kicker, loading, onOpen, onPressIn, refresh, rows, status, title, today }: JourneysLayoutProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const rails = useMemo(() => journeyRails(rows), [rows]);
  return (
    <FlashList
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
      refreshControl={<RefreshControl onRefresh={refresh.onRefresh} refreshing={refresh.refreshing} tintColor={theme.color.muted} />}
      renderItem={({ item }) => <JourneyRail now={today} onOpen={onOpen} onPressIn={onPressIn} rail={item} />}
      style={{ backgroundColor: theme.color.ground }}
    />
  );
}
