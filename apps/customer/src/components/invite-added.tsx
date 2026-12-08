import { Button, haptic, Icon, Pop, Rise, space, Surface, Text, TopTint, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '@/i18n/i18n';
import type { MessageKey } from '@/i18n/locales/en';

/** How long "You're all set" stays before the trip opens by itself. */
const ADDED_HOLD_MS = 1800;

/** The title's and the line's rise start as the badge is well under way (CH5: 60 and 100 ms). */
const LINES_AFTER_BADGE = 60;

/**
 * The invite's rare, earned moment, after the owner's "You're all set" reference: a success badge
 * pops (the lead) and the title and its line rise just behind it, then the trip opens on its own,
 * or at once from the button. What the traveller now has and the button are there from the first
 * frame, so the button can be tapped at once (R5, CH5). The haptic lands with the badge.
 */
export function AddedMoment({ destination, tripId }: { destination: string | null; tripId: string | null }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const open = () => (tripId ? router.replace({ params: { id: tripId }, pathname: '/trip/[id]' }) : router.replace('/'));
  useEffect(() => {
    haptic('success');
    const timer = setTimeout(() => {
      if (tripId) router.replace({ params: { id: tripId }, pathname: '/trip/[id]' });
      else router.replace('/');
    }, ADDED_HOLD_MS);
    return () => clearTimeout(timer);
  }, [tripId]);
  const items: MessageKey[] = ['trip.plan', 'trip.documents', 'trip.contacts', 'trip.updates'];
  return (
    <View style={{ backgroundColor: theme.color.ground, flex: 1, justifyContent: 'center', padding: theme.frame, paddingBottom: insets.bottom + space.xxl, paddingTop: insets.top + space.xxl }}>
      <TopTint />
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: space.lg }}>
        <Pop
          style={{
            alignItems: 'center',
            backgroundColor: theme.color.successSoft,
            borderRadius: 36,
            height: 72,
            justifyContent: 'center',
            width: 72,
          }}
        >
          <Icon color={theme.color.success} ios="checkmark" md="check" size={34} />
        </Pop>
        {/* Full-width lines centred by textAlign: shrink-wrapped, Android measured the serif title
            narrower than it draws and cut "You're all set" to "You're all". */}
        <View style={{ alignSelf: 'stretch', gap: space.xs }}>
          <Rise delay={LINES_AFTER_BADGE} index={0} style={{ alignSelf: 'stretch' }}>
            <Text accessibilityRole="header" style={{ textAlign: 'center' }} variant="display">
              {t('invite.addedTitle')}
            </Text>
          </Rise>
          <Rise delay={LINES_AFTER_BADGE} index={1} style={{ alignSelf: 'stretch' }}>
            <Text style={{ textAlign: 'center' }} tone="muted">
              {tripId ? (destination ? t('invite.addedBody', { destination }) : '') : t('invite.addedHidden')}
            </Text>
          </Rise>
        </View>
        {/* What the traveller now has, only when the trip is open to them in the app yet. */}
        {tripId ? (
          <Surface style={{ alignSelf: 'stretch', gap: space.sm }}>
            {items.map((item) => (
              <View key={item} style={{ alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 32 }}>
                <Icon color={theme.color.success} ios="checkmark.circle.fill" md="check_circle" size={18} />
                <Text>{t(item)}</Text>
              </View>
            ))}
          </Surface>
        ) : null}
        <View style={{ alignSelf: 'stretch' }}>
          <Button label={t(tripId ? 'invite.addedOpen' : 'common.close')} onPress={open} />
        </View>
      </View>
    </View>
  );
}
