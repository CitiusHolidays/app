import type { TripDetail } from '@citius/backend/customer';
import { Icon, PressableScale, space, Surface, Text, useAppTheme, useLargeText } from '@citius/ui';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { DestinationCover } from '@/components/destination-cover';
import { type I18n, useI18n } from '@/i18n/i18n';

import { cardTopics, infoToShow } from './info';

/** "Getting around, money, food and useful words." */
function topicLine({ t }: I18n, topics: string[]) {
  const last = topics.at(-1);
  if (!last) return null;
  const [first = '', second = ''] = topics;
  const line = topics.length > 2 ? t('trip.partyMany', { last, names: topics.slice(0, -1).join(', ') }) : topics.length === 2 ? t('trip.partyTwo', { first, second }) : last;
  return line.charAt(0).toLocaleUpperCase() + line.slice(1);
}

/** The way from the trip page to what Citius says about the place. Nothing when the trip has none. */
export function AboutPlaceCard({ detail }: { detail: TripDetail }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const large = useLargeText();
  const info = infoToShow(detail.destinationInfo);
  if (!info) return null;
  const title = i18n.t('about.title', { place: info.title.trim() || detail.trip.destination });
  const line = topicLine(i18n, cardTopics(info).map((word) => i18n.t(word)));
  return (
    <PressableScale
      accessibilityLabel={[title, line].filter(Boolean).join('. ')}
      accessibilityRole="button"
      onPress={() => router.push({ params: { id: detail.trip.tripId }, pathname: '/trip/[id]/about' })}
      testID="about-place"
    >
      <Surface style={styles.card}>
        <View style={[styles.photo, { borderTopLeftRadius: theme.radius.card, borderTopRightRadius: theme.radius.card }]}>
          <DestinationCover photo={detail.trip.cover} scrim="none" />
        </View>
        <View style={styles.words}>
          <View style={styles.text}>
            <Text variant="section">{title}</Text>
            {line ? (
              <Text tone="quiet" variant="secondary">
                {line}
              </Text>
            ) : null}
          </View>
          {large ? null : <Icon color={theme.color.quiet} ios="chevron.right" md="chevron_right" size={18} />}
        </View>
      </Surface>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0 },
  photo: { height: 168, overflow: 'hidden' },
  text: { flex: 1, gap: 2 },
  words: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingBottom: space.lg, paddingHorizontal: space.lg, paddingTop: space.md + 2 },
});
