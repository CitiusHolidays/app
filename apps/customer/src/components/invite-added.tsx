import { Button, haptic, Icon, Pop, Rise, space, Spacer, Surface, Text, useAppTheme, wholeWordScale } from '@citius/ui';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '@/i18n/i18n';
import type { MessageKey } from '@/i18n/locales/en';
import { backToJourneys } from '@/lib/navigation';

/** How long "You're all set" stays before the trip opens by itself. */
const ADDED_HOLD_MS = 1800;

/** The mark beside each thing the traveller now has. */
const MARK = 18;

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
  const open = () => (tripId ? router.replace({ params: { id: tripId }, pathname: '/trip/[id]' }) : backToJourneys());
  useEffect(() => {
    haptic('success');
    const timer = setTimeout(() => {
      if (tripId) router.replace({ params: { id: tripId }, pathname: '/trip/[id]' });
      else backToJourneys();
    }, ADDED_HOLD_MS);
    return () => clearTimeout(timer);
  }, [tripId]);
  // What the card leaves for a line beside its mark: no word grows past it, or it would run off the card.
  const lineRoom = useWindowDimensions().width - 2 * (theme.frame + space.lg) - MARK - space.md;
  const items = (['trip.plan', 'trip.documents', 'trip.contacts', 'trip.updates'] satisfies MessageKey[]).map((key) => t(key));
  // One size for all four, the smallest any of them needs.
  const lineScale = Math.min(...items.map((item) => wholeWordScale(item, lineRoom, theme.type.body.fontSize)));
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
            narrower than it draws and cut "You're all set" to "You're all". */}
        <View style={{ alignSelf: 'stretch', gap: space.xs }}>
          <Rise delay={LINES_AFTER_BADGE} index={0} style={{ alignSelf: 'stretch' }}>
            <Text accessibilityRole="header" style={{ textAlign: 'center' }} variant="display">
              {t('invite.addedTitle')}
            </Text>
          </Rise>
          <Rise delay={LINES_AFTER_BADGE} index={1} style={{ alignSelf: 'stretch' }}>
            <Text style={{ textAlign: 'center' }} tone="quiet">
              {tripId ? (destination ? t('invite.addedBody', { destination }) : '') : t('invite.addedHidden')}
            </Text>
          </Rise>
        </View>
        {/* What the traveller now has, only when the trip is open to them in the app yet. */}
        {tripId ? (
          <Surface style={{ alignSelf: 'stretch', gap: space.sm }}>
            {items.map((item) => (
              <View key={item} style={{ alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 32 }}>
                <Icon color={theme.color.success} ios="checkmark.circle.fill" md="check_circle" size={MARK} />
                <Text maxFontSizeMultiplier={lineScale} style={{ flexShrink: 1 }}>
                  {item}
                </Text>
              </View>
            ))}
          </Surface>
        ) : null}
        <View style={{ alignSelf: 'stretch' }}>
          <Button label={t(tripId ? 'invite.addedOpen' : 'common.close')} onPress={open} />
        </View>
      </View>
      <Spacer height={insets.bottom + space.md} />
    </ScrollView>
  );
}
