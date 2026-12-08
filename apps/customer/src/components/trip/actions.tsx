import type { TripDetail } from '@citius/backend/customer';
import { Button, Icon, type IconNames, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, interpolate, type SharedValue, useAnimatedStyle, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CITIUS_EMAIL } from '@/features/support/contacts';
import { firstCaller } from '@/features/trips/first-caller';
import { useI18n } from '@/i18n/i18n';
import { openUrl } from '@/lib/open-url';

const call = (phone: string) => openUrl(`tel:${phone.replace(/[^\d+]/g, '')}`);

function TrayButton({ icon, label, onPress }: { icon: IconNames; label: string; onPress: () => void }) {
  const theme = useAppTheme();
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      outerStyle={styles.trayCell}
      style={[styles.trayButton, { backgroundColor: theme.color.darkRaised, borderRadius: 16, minHeight: 64 }]}
    >
      <Icon color={theme.color.onDark} ios={icon.ios} md={icon.md} size={20} />
      <Text numberOfLines={1} tone="onDark" variant="label">
        {label}
      </Text>
    </PressableScale>
  );
}

/**
 * Trip actions A, the floating tray (board pick 11): a dark rounded bar over the page with Call,
 * Plan, Updates and Email as raised tiles. It rises in once the hero has scrolled half away, and
 * leaves as the hero comes back, so the poster stays clean (scroll-linked on the UI thread;
 * reduced motion keeps the fade). Call is there only when someone has a phone number.
 */
export function ActionTray({ detail, revealAt, scrollY, tripId }: { detail: TripDetail | undefined; revealAt: number; scrollY: SharedValue<number>; tripId: string }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { t } = useI18n();
  const caller = firstCaller(detail);
  const shown = useAnimatedStyle(() => {
    const p = interpolate(scrollY.get(), [revealAt - 80, revealAt], [0, 1], Extrapolation.CLAMP);
    return { opacity: p, transform: [{ translateY: reduced ? 0 : (1 - p) * 24 }] };
  });
  return (
    <Animated.View pointerEvents="box-none" style={[styles.trayWrap, { bottom: insets.bottom + space.md, paddingHorizontal: theme.frame }, shown]}>
      <View style={[styles.tray, { backgroundColor: theme.color.dark, borderColor: theme.color.darkEdge, borderRadius: 26, boxShadow: `0 8px 24px ${theme.color.lift}` }]}>
        {caller?.phone ? <TrayButton icon={{ ios: 'phone.fill', md: 'call' }} label={t('trip.actionCall')} onPress={() => call(caller.phone!)} /> : null}
        <TrayButton icon={{ ios: 'calendar', md: 'calendar_month' }} label={t('trip.actionPlan')} onPress={() => router.push({ params: { id: tripId }, pathname: '/trip/[id]/plan' })} />
        <TrayButton icon={{ ios: 'megaphone', md: 'campaign' }} label={t('trip.actionUpdates')} onPress={() => router.push({ params: { id: tripId }, pathname: '/trip/[id]/updates' })} />
        <TrayButton icon={{ ios: 'envelope', md: 'mail' }} label={t('trip.actionEmail')} onPress={() => openUrl(`mailto:${CITIUS_EMAIL}`)} />
      </View>
    </Animated.View>
  );
}

/**
 * Trip actions B, the sticky bar (board pick 12): a paper bar along the bottom with the tour
 * manager on the left and Call as the primary pill on the right (Email when there is no phone).
 */
export function StickyBar({ detail }: { detail: TripDetail | undefined }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const caller = firstCaller(detail);
  return (
    <View style={[styles.bar, { backgroundColor: theme.color.card, borderTopColor: theme.color.border, paddingBottom: insets.bottom + space.sm, paddingHorizontal: theme.frame }]}>
      <View accessible style={styles.barText}>
        <Text numberOfLines={1} tone="muted" variant="label">
          {caller ? t('trip.host') : t('trip.officeEmail')}
        </Text>
        <Text numberOfLines={1} variant="rowTitle">
          {caller ? caller.name : CITIUS_EMAIL}
        </Text>
      </View>
      {caller?.phone ? (
        <Button
          accessibilityLabel={t('trip.callHost', { name: caller.name })}
          icon={<Icon color={theme.color.onPrimary} ios="phone.fill" md="call" size={16} />}
          label={t('trip.actionCall')}
          onPress={() => call(caller.phone!)}
        />
      ) : (
        <Button icon={<Icon color={theme.color.onPrimary} ios="envelope" md="mail" size={16} />} label={t('trip.actionEmail')} onPress={() => openUrl(`mailto:${CITIUS_EMAIL}`)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, bottom: 0, flexDirection: 'row', gap: space.md, left: 0, paddingTop: space.md, position: 'absolute', right: 0 },
  barText: { flex: 1, gap: 2 },
  tray: { borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm, padding: space.sm },
  trayButton: { alignItems: 'center', gap: 4, justifyContent: 'center', paddingHorizontal: space.xs },
  trayCell: { flex: 1 },
  trayWrap: { left: 0, position: 'absolute', right: 0 },
});
