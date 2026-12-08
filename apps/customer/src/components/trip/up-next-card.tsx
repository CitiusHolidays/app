import { ActionPill, Icon, space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { upNextText } from '@/features/trips/card-text';
import type { UpNext } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';

/**
 * The trip screen's lead moment (board pick 23, "Up next"): a 24pt-inset card with the label and
 * a clock at the top, the day as the hero figure with its weekday set on the baseline the way the
 * reference sets "PM", the day's first line as the title, when it is, the rest of the day, and a
 * pill to the whole day. Today's card says so with a live dot and names the day after.
 */
export function UpNextCard({ choice, onSeeDay }: { choice: UpNext; onSeeDay: () => void }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const words = upNextText(i18n, choice);
  const today = words.today;
  return (
    <View style={[styles.card, { backgroundColor: theme.color.card, borderColor: today ? theme.color.primary : theme.color.border, borderRadius: 24 }]}>
      <View style={styles.head}>
        <View style={styles.label}>
          {today ? <View style={[styles.dot, { backgroundColor: theme.color.warning }]} /> : null}
          <Text accessibilityRole="header" tone={today ? 'warning' : 'muted'} variant="bodyStrong">
            {words.label}
          </Text>
        </View>
        <Icon color={theme.color.muted} ios="clock" md="schedule" size={20} />
      </View>
      <View accessible style={{ gap: space.xs }}>
        <View style={styles.figure}>
          <Text tabular variant="answer">
            {words.figure}
          </Text>
          <Line text={words.weekday} tone="muted" variant="mono" />
        </View>
        <Line text={words.title} variant="rowTitle" />
        <Line text={words.when} tone="muted" variant="secondary" />
        <Line lines={2} text={words.rest} variant="secondary" />
        <Line lines={1} text={words.after} tone="muted" variant="secondary" />
      </View>
      <View style={styles.foot}>
        <ActionPill icon={{ ios: 'calendar', md: 'calendar_month' }} label={i18n.t('trip.seeDay')} onPress={onSeeDay} />
      </View>
    </View>
  );
}

/** One line of the card, left out when it has no words. */
function Line({ lines, text, tone, variant }: { lines?: number; text: string | null; tone?: 'muted'; variant: 'mono' | 'rowTitle' | 'secondary' }) {
  if (!text) return null;
  return (
    <Text numberOfLines={lines} tone={tone} variant={variant}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, gap: space.md, padding: space.xl },
  dot: { borderRadius: 5, height: 9, width: 9 },
  figure: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  foot: { alignItems: 'flex-start', paddingTop: space.xs },
  head: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  label: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
});
