import type { TripDetail } from '@citius/backend/customer';
import { face, Icon, PressableScale, space, Surface, Text, useAppTheme, useLargeText } from '@citius/ui';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

import { Mark } from './mark';
import { PlaceWindow } from './place-window';
import { useFeedbackCard } from './use-feedback';

const open = (tripId: string) => router.push({ params: { id: tripId }, pathname: '/trip/[id]/feedback' });

/** The way into the feedback form: the trip's window, half shut, and what is asked. The whole card opens it. */
function AskCard({ detail }: { detail: TripDetail }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const large = useLargeText();
  const { cover, destination, tripId } = detail.trip;
  const title = t('feedback.title', { destination });
  return (
    <PressableScale accessibilityHint={t('feedback.cardBody')} accessibilityLabel={`${title} ${t('feedback.give')}`} accessibilityRole="button" onPress={() => open(tripId)}>
      <View style={[styles.ask, { backgroundColor: theme.color.raised, borderRadius: theme.radius.card, boxShadow: theme.elevation.rest }]}>
        <View style={styles.words}>
          <Text variant="section">{title}</Text>
          <Text tone="quiet" variant="secondary">
            {t('feedback.cardBody')}
          </Text>
          <View style={[styles.action, { backgroundColor: theme.color.action, borderRadius: theme.minTarget / 2, minHeight: theme.minTarget }]}>
            <Text style={face(theme, 'semibold')} tone="onAction" variant="secondary">
              {t('feedback.give')}
            </Text>
          </View>
        </View>
        {large ? null : <PlaceWindow photo={cover} style={styles.window} unit={2.5} />}
      </View>
    </PressableScale>
  );
}

/**
 * This trip's feedback on its page, in the place of Up next once the trip is over: the way to give
 * it, that it has arrived, or what of it is still only on this phone. Nothing when Citius asks for none.
 */
export function FeedbackCard({ detail }: { detail: TripDetail }) {
  const { t, tn } = useI18n();
  const theme = useAppTheme();
  const { tripId } = detail.trip;
  const { card, elsewhere, left } = useFeedbackCard(tripId, detail.feedback);
  if (!card) return null;
  if (card === 'ask') return <AskCard detail={detail} />;
  if (card === 'sent') {
    return (
      <Surface accessible style={styles.row}>
        <Mark kind="done" />
        <View style={styles.rowWords}>
          <Text variant="bodyStrong">{t('feedback.sentTitle')}</Text>
          <Text tone="quiet" variant="secondary">
            {t('feedback.sentBody')}
          </Text>
        </View>
      </Surface>
    );
  }
  const [title, body] = {
    photosLeft: [tn('feedback.photosNotSent', left), t('feedback.photosLeftCard')],
    unsure: [t('feedback.unsureTitle'), t('feedback.unsureCard')],
    words: [t(elsewhere ? 'feedback.noneSent' : 'feedback.newerTitle'), t('feedback.newerCard')],
  }[card];
  return (
    <PressableScale accessibilityRole="button" onPress={() => open(tripId)}>
      <Surface style={styles.row}>
        <Mark kind="waiting" />
        <View style={styles.rowWords}>
          <Text variant="bodyStrong">{title}</Text>
          <Text tone="quiet" variant="secondary">
            {body}
          </Text>
        </View>
        <Icon color={theme.color.quiet} ios="chevron.right" md="chevron_right" size={24} />
      </Surface>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  action: { alignSelf: 'flex-start', justifyContent: 'center', marginTop: space.sm, paddingHorizontal: space.lg + 4, paddingVertical: space.sm },
  ask: { alignItems: 'center', flexDirection: 'row', gap: 2, padding: space.lg + 4, paddingLeft: space.xl },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.md + 2 },
  rowWords: { flex: 1 },
  window: { marginBottom: -10, marginLeft: -6, marginRight: -14, marginTop: -10 },
  words: { flex: 1, gap: 6 },
});
