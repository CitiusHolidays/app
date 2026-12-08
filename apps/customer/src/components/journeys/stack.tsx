import { PageTitle, SectionTitle, space, Spacer, TAB_BAR_CLEARANCE, useAppTheme } from '@citius/ui';
import { Platform, RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { JourneyRow } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';

import { AnimatedFlashList } from './animated-list';
import type { JourneysLayoutProps } from './layout-props';
import { PhotoCard } from './photo-card';
import { SECTION_TITLE } from './section-titles';
import { cardSizes } from './sizes';
import { StackSkeleton } from './skeletons';
import { StatusBarBackdrop, useJourneysScroll } from './top-backdrop';

/**
 * Journeys A, the stack: the screen's title on paper, then every trip as a full-width photo card,
 * the lead one taller, under its section's heading. Virtualised (FlashList), so only the cards
 * near the screen are mounted and load their photos.
 */
export function JourneysStack({ footer, kicker, loading, onOpen, onPressIn, refresh, rows, status, title, today }: JourneysLayoutProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { onScroll, scrollY } = useJourneysScroll(null);
  // Where the list rests: under the status bar's inset on iOS (automatic insets), at 0 on Android.
  const rest = Platform.OS === 'ios' ? -insets.top : 0;
  const { height, width } = useWindowDimensions();
  const column = width - theme.frame * 2;
  const sizes = cardSizes(column, height);
  const renderItem = ({ item }: { item: JourneyRow }) => {
    if (item.kind === 'section') {
      return (
        <View style={{ paddingBottom: space.md, paddingHorizontal: theme.frame, paddingTop: space.lg }}>
          <SectionTitle>{t(SECTION_TITLE[item.section])}</SectionTitle>
        </View>
      );
    }
    return (
      <View style={{ paddingBottom: space.md, paddingHorizontal: theme.frame }}>
        <PhotoCard
          height={item.kind === 'lead' ? sizes.lead : sizes.card}
          lead={item.kind === 'lead'}
          now={today}
          onOpen={onOpen}
          onPressIn={onPressIn}
          trip={item.trip}
          width={column}
        />
      </View>
    );
  };
  return (
    <View style={styles.fill}>
      <AnimatedFlashList
        ListFooterComponent={
          <>
            {footer ? <View style={{ paddingHorizontal: theme.frame, paddingTop: space.lg }}>{footer}</View> : null}
            <Spacer height={insets.bottom + TAB_BAR_CLEARANCE} />
          </>
        }
        ListHeaderComponent={
          <>
            <Spacer height={Platform.OS === 'ios' ? space.sm : insets.top + space.md} />
            <View style={{ gap: space.lg + 4, paddingBottom: space.sm, paddingHorizontal: theme.frame }}>
              <PageTitle kicker={kicker} title={title} />
              {status}
              {loading ? <StackSkeleton label={t('common.loading')} /> : null}
            </View>
          </>
        }
        contentInsetAdjustmentBehavior="automatic"
        data={rows}
        getItemType={(row) => row.kind}
        keyExtractor={(row) => row.key}
        onScroll={onScroll}
        refreshControl={<RefreshControl onRefresh={refresh.onRefresh} refreshing={refresh.refreshing} tintColor={theme.color.muted} />}
        renderItem={renderItem}
        scrollEventThrottle={16}
        style={{ backgroundColor: theme.color.ground }}
      />
      <StatusBarBackdrop from={rest} scrollY={scrollY} to={rest + space.md} />
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
