import type { TripDetail } from '@citius/backend/customer';
import { Icon, type IconNames, PressableScale, space, Text, useAppTheme, useReducedMotion, useReducedTransparency } from '@citius/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Extrapolation, interpolate, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CITIUS_EMAIL } from '@/features/support/contacts';
import { firstCaller } from '@/features/trips/first-caller';
import { useI18n } from '@/i18n/i18n';
import { openUrl } from '@/lib/open-url';

import { CELL_PAD, cellWidth, compactTrayWidth, TRAY_BORDER, TRAY_GAP, TRAY_PAD, trayColumns } from './tray-columns';

const call = (phone: string) => openUrl(`tel:${phone.replace(/[^\d+]/g, '')}`);

function TrayButton({ icon, label, onPress, width }: { icon: IconNames; label: string; onPress: () => void; width: number | null }) {
  const theme = useAppTheme();
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      outerStyle={width === null ? styles.trayCell : [styles.trayCellSized, { width }]}
      style={[styles.trayButton, { backgroundColor: theme.color.darkRaised, borderRadius: 17, minHeight: 60 }]}
    >
      <Icon color={theme.color.onDark} ios={icon.ios} md={icon.md} scaleWithText size={20} />
      <Text maxFontSizeMultiplier={TRAY_LABEL_MAX_SCALE} style={styles.trayLabel} tone="onDark" variant="label">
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
 * The trip's actions, the floating tray (board pick 11, compact as Direction A draws it): a dark
 * glass bar centred over the page, just wide enough for Call, Plan, Updates and Email as tiles. It rises in once the hero has scrolled half away, and
 * leaves as the hero comes back, so the poster stays clean (scroll-linked on the UI thread;
 * reduced motion keeps the fade). Call is there only when someone has a phone number.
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
  const [trayWidth, setTrayWidth] = useState<number | null>(null);
  const [labelWidth, setLabelWidth] = useState<number | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  // Under Reduce Transparency the tray is solid night, as the kit's dark glass is.
  const solid = useReducedTransparency();
  const actions = [
    caller?.phone ? { icon: { ios: 'phone.fill', md: 'call' } as const, label: t('trip.actionCall'), onPress: () => call(caller.phone!) } : null,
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
  return (
    <Animated.View pointerEvents="box-none" style={[styles.trayWrap, { bottom: insets.bottom + space.md, paddingHorizontal: theme.frame }, shown]}>
      <View
        onLayout={(event) => {
          setTrayWidth(event.nativeEvent.layout.width);
          onHeight?.(event.nativeEvent.layout.height);
        }}
        style={[styles.tray, { backgroundColor: solid ? theme.color.dark : theme.color.darkGlass, borderColor: theme.color.darkEdge, borderRadius: 24, boxShadow: theme.elevation.float, width: compact }]}
      >
        <LabelMeasure labels={actions.map((action) => action.label)} onWidth={setLabelWidth} />
        {actions.map((action) => (
          <TrayButton icon={action.icon} key={action.label} label={action.label} onPress={action.onPress} width={width} />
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
