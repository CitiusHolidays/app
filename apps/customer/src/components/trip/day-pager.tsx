import type { ScheduleStep } from '@citius/core/src/schedule';
import { space, Text, useAppTheme } from '@citius/ui';
import { FlashList } from '@shopify/flash-list';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { dayNumber } from '@/features/trips/model';
import { stepTitle } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';

/**
 * The day plan as a card pager on the map palette (board picks 16 and 17). The plan carries no
 * places or coordinates and the app ships no map, so the panel is the palette, not a map: cyan
 * water, mint parks and cream roads drawn as a quiet backdrop, with the trip's days as stops on a
 * route along the top (today's in Citius orange). Over it, one dark card per day, the next one
 * peeking: the day in mono capitals, its first line in the serif, a Today pill, and the rest of
 * the day. It opens on today, or the next day to come, and snaps card by card.
 */
export function DayPager({ initialIndex, steps }: { initialIndex: number; steps: ScheduleStep[] }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const { width } = useWindowDimensions();
  const column = width - theme.frame * 2;
  const cardWidth = Math.round(column * 0.84);
  const dated = steps.filter((step) => step.dayLabel);
  const current = dated.findIndex((step) => step.state === 'current');
  // A long trip's stops shrink to fit the route, down to a 6pt dot.
  const stop = Math.max(6, Math.min(14, Math.floor((column - space.lg) / Math.max(1, dated.length) / 1.6)));
  return (
    <View style={[styles.panel, { backgroundColor: theme.color.mapGround, borderRadius: theme.radius.hero, marginHorizontal: -space.xs }]}>
      <MapBackdrop />
      <View
        accessible
        accessibilityLabel={current >= 0 ? i18n.t('trip.dayCard', { day: current + 1, total: dated.length }) : undefined}
        style={[styles.route, { paddingHorizontal: theme.frame }]}
      >
        <View style={[styles.road, { backgroundColor: theme.color.mapRoad }]} />
        {dated.map((step) => (
          <View
            key={step.key}
            style={[
              styles.stop,
              {
                borderRadius: stop / 2,
                height: stop,
                width: stop,
                backgroundColor: step.state === 'current' ? theme.color.live : step.state === 'done' ? theme.color.mapBlock : theme.color.card,
                borderColor: step.state === 'current' ? theme.color.live : theme.color.mapBlock,
              },
            ]}
          />
        ))}
      </View>
      <FlashList
        ItemSeparatorComponent={Gap}
        contentContainerStyle={{ paddingHorizontal: theme.frame }}
        data={steps}
        decelerationRate="fast"
        disableIntervalMomentum
        horizontal
        initialScrollIndex={initialIndex}
        keyExtractor={(step) => step.key}
        renderItem={({ item }) => <DayCard step={item} width={cardWidth} />}
        showsHorizontalScrollIndicator={false}
        snapToAlignment="start"
        snapToInterval={cardWidth + space.md}
      />
    </View>
  );
}

function Gap() {
  return <View style={{ width: space.md }} />;
}

function DayCard({ step, width }: { step: ScheduleStep; width: number }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const day = dayNumber(step.dayLabel);
  const [, ...rest] = step.text.split('\n');
  const title = stepTitle(step) || (step.date ? i18n.weekday(step.date) : '');
  const kicker = [day ? i18n.t('plan.day', { day }) : null, step.date ? `${i18n.weekday(step.date)} ${i18n.date(step.date)}` : null].filter(Boolean).join(' · ');
  return (
    <View accessible style={[styles.card, { backgroundColor: theme.color.dark, borderRadius: 22, width }]}>
      <Text numberOfLines={1} tone="onDarkMuted" variant="mono">
        {kicker}
      </Text>
      <Text numberOfLines={2} tone="onDark" variant="title">
        {title}
      </Text>
      {step.state === 'current' ? (
        <View style={[styles.today, { backgroundColor: theme.color.darkRaised, borderRadius: theme.radius.chip }]}>
          <View style={[styles.dot, { backgroundColor: theme.color.live }]} />
          <Text tone="onDark" variant="label">
            {i18n.t('trip.today')}
          </Text>
        </View>
      ) : null}
      {rest.length ? (
        <Text numberOfLines={3} tone="onDarkMuted" variant="secondary">
          {rest.join(' ')}
        </Text>
      ) : null}
    </View>
  );
}

/** The palette as shapes: a river across the panel, two parks and a cream road grid. Decoration only. */
function MapBackdrop() {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={StyleSheet.absoluteFill}>
      {[0.18, 0.46, 0.74].map((left) => (
        <View key={left} style={[styles.street, { backgroundColor: theme.color.mapRoad, left: `${left * 100}%` }]} />
      ))}
      <View style={[styles.avenue, { backgroundColor: theme.color.mapRoad }]} />
      <View style={[styles.block, { backgroundColor: theme.color.mapBlock, left: '22%', top: '12%' }]} />
      <View style={[styles.block, { backgroundColor: theme.color.mapBlock, left: '50%', top: '64%' }]} />
      <View style={[styles.park, { backgroundColor: theme.color.mapPark, left: '58%', top: '8%' }]} />
      <View style={[styles.park, { backgroundColor: theme.color.mapPark, height: 70, left: '4%', top: '70%', width: 90 }]} />
      <View style={[styles.river, { backgroundColor: theme.color.mapWater }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  avenue: { height: 10, left: -20, position: 'absolute', right: -20, top: '58%', transform: [{ rotate: '-6deg' }] },
  block: { borderRadius: 4, height: 46, opacity: 0.7, position: 'absolute', width: 64 },
  card: { gap: space.sm, minHeight: 196, padding: space.lg + 4 },
  dot: { borderRadius: 4, height: 8, width: 8 },
  panel: { gap: space.md, overflow: 'hidden', paddingBottom: space.lg + 4, paddingTop: space.lg },
  park: { borderRadius: 18, height: 84, opacity: 0.85, position: 'absolute', width: 120 },
  river: { borderRadius: 30, height: 34, left: -40, opacity: 0.9, position: 'absolute', right: -40, top: '30%', transform: [{ rotate: '8deg' }] },
  road: { height: 4, left: 0, position: 'absolute', right: 0, top: 9 },
  route: { alignItems: 'center', flexDirection: 'row', height: 22, justifyContent: 'space-between' },
  stop: { borderWidth: 2 },
  street: { bottom: -20, position: 'absolute', top: -20, transform: [{ rotate: '12deg' }], width: 8 },
  today: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 4 },
});
