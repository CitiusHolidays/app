import type { TripDetail, TripSummary } from '@citius/backend/customer';
import { Icon, PlaneGlyph, space, Text, useAppTheme, useLargeText } from '@citius/ui';
import type { ReactNode } from 'react';
import { PixelRatio, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DestinationCover } from '@/components/destination-cover';
import { viewHeight } from '@/components/journeys/shade';
import { TripWindow } from '@/components/journeys/trip-window';
import { GLASS } from '@/components/journeys/window-art';
import { windowDates } from '@/features/trips/labels';
import type { TripStage } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';

import type { Checklist } from './model';
import { leavingOnText, leavingText, readyNames } from './words';

/** The header's window: 156 by 210 points, drawn from the small pictures; smaller on a narrow phone, where the title keeps its one line. */
const UNIT = { narrow: 2.2, usual: 3 } as const;
const NARROW = 390;
const BACK_ROOM = 66;
/** A line of light even when nothing is ready, and never quite up: its lip stays in sight. */
const SHADE = { least: 0.06, most: 0.95 } as const;

/** The trip's own window. Its shade goes up as things get ready. */
function ReadyWindow({ share, trip }: { share: number; trip: TripSummary }) {
  const unit = useWindowDimensions().width < NARROW ? UNIT.narrow : UNIT.usual;
  const up = Math.max(SHADE.least, share * SHADE.most);
  return (
    <TripWindow size="small" style={{ marginBottom: -3 * unit, marginLeft: -6 * unit, marginRight: -7 * unit, marginTop: -unit }} unit={unit} up={up}>
      {trip.cover ? (
        <DestinationCover photo={trip.cover} pixelWidth={Math.round(GLASS.width * unit * 2 * PixelRatio.get())} scrim="none" style={{ bottom: undefined, height: viewHeight(trip.cover, up) * unit }} />
      ) : null}
    </TripWindow>
  );
}

/** The screen's first piece, loading or not: room for the page's Back (`PinnedBack`), the title, and beside it the window. */
export function ChecklistHead({ children, onTitle, window }: { children?: ReactNode; onTitle?: (bottom: number) => void; window?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const large = useLargeText();
  return (
    <View style={[styles.head, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.words}>
        <View onLayout={({ nativeEvent: { layout } }) => onTitle?.(layout.y + layout.height)}>
          <Text accessibilityRole="header" variant="display">
            {t('checklist.title')}
          </Text>
        </View>
        {children}
      </View>
      {large ? null : window}
    </View>
  );
}

/** How ready everyone is: the count, where and when the trip is, and the window opening with it. */
export function ChecklistHeader({ checklist, detail, offline, onTitle, stage }: { checklist: Checklist; detail: TripDetail; offline: boolean; onTitle: (bottom: number) => void; stage: TripStage }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const { ready, total } = checklist;
  const { trip } = detail;
  const all = ready === total;
  const names = all ? readyNames(i18n, checklist) : null;
  const facts = names
    ? [i18n.tn('checklist.readyFor', checklist.people.length, { names, place: trip.destination }), leavingOnText(i18n, stage, trip.travelStartDate)]
    : [i18n.t('checklist.tripLine', { dates: windowDates(i18n, trip, stage), place: trip.destination }), leavingText(i18n, stage)];
  return (
    <ChecklistHead onTitle={onTitle} window={<ReadyWindow share={ready / total} trip={trip} />}>
      <View accessibilityLabel={i18n.t('checklist.count', { ready, total })} accessible style={styles.count}>
        <Text tabular variant="figure">
          {ready}
        </Text>
        <Text variant="body">{i18n.t('checklist.ofReady', { total })}</Text>
        {all ? <PlaneGlyph height={20} style={styles.plane} /> : null}
      </View>
      <Text tone="quiet" variant="secondary">
        {facts.filter(Boolean).join(' ')}
      </Text>
      {offline ? (
        <View accessible style={styles.offline}>
          <Icon color={theme.color.now} ios="wifi.slash" md="wifi_off" scaleWithText size={18} />
          <Text style={styles.shrink} tone="now" variant="secondary">
            {i18n.t(stage.phase === 'past' ? 'journeys.offline' : 'checklist.offline')}
          </Text>
        </View>
      ) : null}
    </ChecklistHead>
  );
}

const styles = StyleSheet.create({
  count: { alignItems: 'baseline', columnGap: 9, flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 },
  head: { columnGap: space.xs, flexDirection: 'row', justifyContent: 'space-between' },
  offline: { alignItems: 'center', columnGap: space.sm, flexDirection: 'row', marginTop: space.md },
  plane: { alignSelf: 'center' },
  shrink: { flexShrink: 1 },
  words: { flex: 1, paddingTop: BACK_ROOM },
});
