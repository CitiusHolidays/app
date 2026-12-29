import { Text, useAppTheme, useLargeText } from '@citius/ui';
import { Platform, StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

import { FocusRing } from './focus-ring';
import { CROSS_OUT } from './photo-strip';

/** Past the crosses, by a little. */
const OUT = CROSS_OUT + 1;

/**
 * What to leave out of the feedback, under all there is to fill in.
 *
 * On Android it is also a stop for a hardware keyboard, between the photos and Send. A scroll view there
 * gives Tab a way out only from something nothing on its page reaches further down or right than
 * (`ReactScrollView.focusSearch` asks `FocusOrderingHelper` first), and Send stands outside it: without this
 * stop Tab went round the fields and photos for ever. So it is the last on the page, and as wide as the
 * crosses that stick out of the photos. At a large text size Send is on the page itself.
 * `accessible` alone makes it a stop there; `focusable` would also make it clickable, and TalkBack offer a double tap.
 */
export function PrivacyNote() {
  const theme = useAppTheme();
  const { t } = useI18n();
  const large = useLargeText();
  const stop = Platform.OS === 'android' && !large;
  return (
    <FocusRing gap={4} radius={theme.radius.inner} style={styles.place}>
      {(focus) => (
        <View {...focus} accessible={stop || undefined} style={styles.note} testID="feedback-privacy">
          <Text tone="quiet" variant="secondary">
            {t('feedback.privacy')}
          </Text>
        </View>
      )}
    </FocusRing>
  );
}

const styles = StyleSheet.create({
  note: { marginHorizontal: -OUT, paddingHorizontal: OUT },
  place: { marginTop: -14 },
});
