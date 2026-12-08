import { space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

const BUBBLE_RADIUS = 20;
/** The corner by the thread's edge, tucked where a sent message's tail would be. */
const TAIL_RADIUS = 6;

/**
 * An announcement as it went out, as a message thread draws it (board pick 28): the tour
 * manager's own message, so a bubble on the right in the primary colour, the sender's name above
 * it and when it was shared below. One figure to screen readers; the words stay selectable.
 */
export function SentMessage({ body, sender, sentAt }: { body: string; sender: string; sentAt: string }) {
  const theme = useAppTheme();
  return (
    <View accessibilityLabel={`${body}. From ${sender} · ${sentAt}`} accessible style={styles.run}>
      <Text numberOfLines={1} style={styles.aside} tone="muted" variant="label">
        {sender}
      </Text>
      <View style={[styles.bubble, { backgroundColor: theme.color.primary }]}>
        <Text selectable style={{ color: theme.color.onPrimary }}>
          {body}
        </Text>
      </View>
      <Text style={styles.aside} tabular tone="muted" variant="label">
        {sentAt}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  aside: { paddingHorizontal: space.xs },
  bubble: {
    borderBottomLeftRadius: BUBBLE_RADIUS,
    borderBottomRightRadius: TAIL_RADIUS,
    borderTopLeftRadius: BUBBLE_RADIUS,
    borderTopRightRadius: BUBBLE_RADIUS,
    maxWidth: '86%',
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
  },
  run: { alignItems: 'flex-end', gap: space.xs },
});
