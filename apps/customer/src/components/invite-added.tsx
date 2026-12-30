import { Button, haptic, Icon, Pop, Rise, space, Spacer, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '@/i18n/i18n';
import { backToJourneys } from '@/lib/navigation';

/** How long "Trip added" stays before the trip opens by itself. */
const ADDED_HOLD_MS = 1800;

/** The title's and the line's rise start as the badge is well under way (CH5: 60 and 100 ms). */
const LINES_AFTER_BADGE = 60;

/**
 * The invite's rare, earned moment, a success badge
 * pops (the lead) and the title and its line rise just behind it, then the trip opens on its own,
 * or at once from the button. The button is there from the first frame, so it can be tapped at once (R5, CH5). The haptic lands with the badge.
 */
export function AddedMoment({ destination, tripId }: { destination: string | null; tripId: string | null }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const open = () => (tripId ? router.replace({ params: { id: tripId }, pathname: '/trip/[id]' }) : backToJourneys());
  useEffect(() => {
    haptic('success');
    const timer = setTimeout(() => {
      if (tripId) router.replace({ params: { id: tripId }, pathname: '/trip/[id]' });
      else backToJourneys();
    }, ADDED_HOLD_MS);
    return () => clearTimeout(timer);
  }, [tripId]);
  return (
    // Centred when it fits; at a large text size it starts under the clock and scrolls to the button.
    <ScrollView
      contentContainerStyle={{ flexGrow: 1, padding: theme.frame }}
      contentInsetAdjustmentBehavior="never"
      style={{ backgroundColor: theme.color.paper, flex: 1 }}
      testID="added"
    >
      <Spacer height={insets.top + space.md} />
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', flexGrow: 1, gap: space.lg, justifyContent: 'center' }}>
        <Pop
          style={{
            alignItems: 'center',
            backgroundColor: theme.color.successSoft,
            borderRadius: theme.radius.pill,
            height: 72,
            justifyContent: 'center',
            width: 72,
          }}
        >
          <Icon color={theme.color.success} ios="checkmark" md="check" size={34} />
        </Pop>
        {/* Full-width lines centred by textAlign: shrink-wrapped, Android measured the serif title
            narrower than it draws and cut its last word. */}
        <View style={{ alignSelf: 'stretch', gap: space.xs }}>
          <Rise delay={LINES_AFTER_BADGE} index={0} style={{ alignSelf: 'stretch' }}>
            <Text accessibilityRole="header" style={{ textAlign: 'center' }} variant="display">
              {t('invite.addedTitle')}
            </Text>
          </Rise>
          <Rise delay={LINES_AFTER_BADGE} index={1} style={{ alignSelf: 'stretch' }}>
            <Text style={{ textAlign: 'center' }} tone="quiet">
              {tripId ? (destination ?? '') : t('invite.addedHidden')}
            </Text>
          </Rise>
        </View>
        <View style={{ alignSelf: 'stretch' }}>
          <Button label={t(tripId ? 'invite.addedOpen' : 'common.close')} onPress={open} />
        </View>
      </View>
      <Spacer height={insets.bottom + space.md} />
    </ScrollView>
  );
}
