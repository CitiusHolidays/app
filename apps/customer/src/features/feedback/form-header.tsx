import type { DestinationPhoto } from '@citius/backend/customer';
import { Text, useAppTheme, useLargeText } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

import { PlaceWindow } from './place-window';

/** How far under the clock the back button stands. */
export const HEADER_GAP = 8;

/** The top of the form: room for the page's Back (`PinnedBack`) or, while there is none, a `back` in it; what is asked about which trip; and that trip's window with its shade half down. */
export function FormHeader({ back, destination, photo }: { back?: ReactNode; destination: string; photo: DestinationPhoto | null }) {
  const { minTarget } = useAppTheme();
  const { t } = useI18n();
  const large = useLargeText();
  return (
    <View style={styles.header}>
      <View style={styles.words}>
        <View style={[styles.back, { height: minTarget }]}>{back}</View>
        <Text accessibilityLabel={t('feedback.title', { destination })} accessibilityRole="header" style={styles.title} variant="display">
          {t('feedback.heading', { destination })}
        </Text>
        <Text style={styles.intro} tone="quiet">
          {t('feedback.intro')}
        </Text>
      </View>
      {large ? null : <PlaceWindow photo={photo} style={styles.window} unit={3} />}
    </View>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start' },
  header: { flexDirection: 'row', gap: 4 },
  intro: { marginTop: 10 },
  title: { marginTop: 18 },
  window: { marginBottom: -10, marginLeft: -18, marginRight: -22, marginTop: -4 },
  words: { flex: 1 },
});
