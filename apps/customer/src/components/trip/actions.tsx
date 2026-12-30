import type { TripDetail } from '@citius/backend/customer';
import { Icon, type IconNames, PressableScale, space, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Extrapolation, interpolate, type SharedValue, useAnimatedReaction, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { dialled } from '@/features/travel/phone-number';
import { CITIUS_EMAIL } from '@/features/support/contacts';
import { firstCaller } from '@/features/trips/first-caller';
import { useI18n } from '@/i18n/i18n';
import { openUrl } from '@/lib/open-url';

import { CELL_PAD, cellWidth, compactTrayWidth, TRAY_BORDER, TRAY_GAP, TRAY_PAD, trayColumns } from './tray-columns';

function TrayButton({ icon, label, onPress, spoken = label, width }: { icon: IconNames; label: string; /** What a screen reader says, when it is more than the label. */ spoken?: string; onPress: () => void; width: number | null }) {
  const theme = useAppTheme();
  return (
    <PressableScale
      accessibilityLabel={spoken}
      accessibilityRole="button"
      onPress={onPress}
      outerStyle={width === null ? styles.trayCell : [styles.trayCellSized, { width }]}
      style={[styles.trayButton, { backgroundColor: theme.color.panelRaised, borderRadius: theme.radius.inner, minHeight: 60 }]}
    >
      <Icon color={theme.color.onNavy} ios={icon.ios} md={icon.md} scaleWithText size={20} />
      <Text maxFontSizeMultiplier={TRAY_LABEL_MAX_SCALE} style={styles.trayLabel} tone="onNavy" variant="label">
        {label}
      </Text>
    </PressableScale>
  );
}

/**
 * The tray's labels are a toolbar's: they grow with the phone's text to twice their size and stop
 * there, as the platform's own bars do, so four buttons still fit in two rows over the page.
 */
const TRAY_LABEL_MAX_SCALE = 2;

/**
 * The labels' own widths, measured unseen in the tray's type and size (any language, any text
 * size), so the tray knows whether they fit side by side before it lays its buttons out.
 */
function LabelMeasure({ labels, onWidth }: { labels: string[]; onWidth: (width: number) => void }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => onWidth(Math.ceil(event.nativeEvent.layout.width))}
      pointerEvents="none"
      style={styles.measure}
    >
      {labels.map((label) => (
        <Text key={label} maxFontSizeMultiplier={TRAY_LABEL_MAX_SCALE} numberOfLines={1} variant="label">
          {label}
        </Text>
      ))}
    </View>
  );
}

/**
 * The trip's actions, the floating tray (board pick 11, compact as Direction A draws it): a navy
 * bar centred over the page, just wide enough for Call, Plan, Updates and Email as tiles. It rises in once the hero has scrolled half away, and
 * leaves as the hero comes back, so the poster stays clean (scroll-linked on the UI thread;
 * reduced motion keeps the fade). It takes touches only from halfway in: Android gives them to a
 * view at no opacity, so the unseen tray would open the plan or start a call over the poster, and
 * stop a scroll begun there. Call is there only when someone has a number that can be dialled.
 */
export function ActionTray({
  detail,
  onHeight,
  revealAt,
  scrollY,
  tripId,
}: {
  detail: TripDetail | undefined;
  /** The tray's height, so the page leaves room for it under its last block. */
  onHeight?: (height: number) => void;
  revealAt: number;
  scrollY: SharedValue<number>;
  tripId: string;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { t } = useI18n();
  const caller = firstCaller(detail);
  const phone = dialled(caller?.phone ?? '');
  const [trayWidth, setTrayWidth] = useState<number | null>(null);
  const [labelWidth, setLabelWidth] = useState<number | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  // Navy on paper; at night the floating bars' own lifted navy, so it stands off the page.
  const ground = theme.scheme === 'dark' ? theme.color.bar : theme.color.navy;
  const actions = [
    caller && phone ? { icon: { ios: 'phone', md: 'call' } as const, label: t('trip.actionCall'), onPress: () => openUrl(`tel:${phone}`), spoken: t('common.call', { name: caller.name }) } : null,
    { icon: { ios: 'calendar', md: 'calendar_month' } as const, label: t('trip.actionPlan'), onPress: () => router.push({ params: { id: tripId }, pathname: '/trip/[id]/plan' }) },
    { icon: { ios: 'megaphone', md: 'campaign' } as const, label: t('trip.actionUpdates'), onPress: () => router.push({ params: { id: tripId }, pathname: '/trip/[id]/updates' }) },
    { icon: { ios: 'envelope', md: 'mail' } as const, label: t('trip.actionEmail'), onPress: () => openUrl(`mailto:${CITIUS_EMAIL}`) },
  ].filter((action) => action !== null);
  // Compact and centred once the labels are measured; the full width until then, unseen.
  const full = screenWidth - theme.frame * 2;
  const compact = labelWidth !== null ? compactTrayWidth(actions.length, labelWidth, full) : full;
  // Until both are measured (the tray's first frame, unseen) the buttons share the row equally.
  const columns = trayWidth !== null && labelWidth !== null ? trayColumns(actions.length, trayWidth, labelWidth) : null;
  const width = columns !== null && trayWidth !== null ? cellWidth(trayWidth, columns) : null;
  const shown = useAnimatedStyle(() => {
    const p = interpolate(scrollY.get(), [revealAt - 80, revealAt], [0, 1], Extrapolation.CLAMP);
    return { opacity: p, transform: [{ translateY: reduced ? 0 : (1 - p) * 24 }] };
  });
  const [risen, setRisen] = useState(false);
  useAnimatedReaction(
    () => scrollY.get() > revealAt - 40,
    (now, before) => {
      if (now !== (before ?? false)) scheduleOnRN(setRisen, now);
    }
  );
  return (
    <Animated.View pointerEvents={risen ? 'box-none' : 'none'} style={[styles.trayWrap, { bottom: insets.bottom + space.md, paddingHorizontal: theme.frame }, shown]}>
      <View
        onLayout={(event) => {
          setTrayWidth(event.nativeEvent.layout.width);
          onHeight?.(event.nativeEvent.layout.height);
        }}
        style={[styles.tray, { backgroundColor: ground, borderColor: ground, borderRadius: theme.radius.card, boxShadow: theme.elevation.float, width: compact }]}
      >
        <LabelMeasure labels={actions.map((action) => action.label)} onWidth={setLabelWidth} />
        {actions.map((action) => (
          <TrayButton icon={action.icon} key={action.label} label={action.label} onPress={action.onPress} spoken={'spoken' in action ? action.spoken : undefined} width={width} />
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  measure: { alignItems: 'flex-start', left: 0, opacity: 0, position: 'absolute', top: 0 },
  tray: { borderWidth: TRAY_BORDER, flexDirection: 'row', flexWrap: 'wrap', gap: TRAY_GAP, padding: TRAY_PAD },
  trayButton: { alignItems: 'center', gap: 4, justifyContent: 'center', paddingHorizontal: CELL_PAD, paddingVertical: space.sm },
  trayCell: { flex: 1 },
  trayCellSized: { flexGrow: 1 },
  trayLabel: { textAlign: 'center' },
  trayWrap: { alignItems: 'center', left: 0, position: 'absolute', right: 0 },
});
