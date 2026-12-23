import { space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

/**
 * An announcement as it went out, as a message thread draws it (board pick 28): the tour
 * manager's own message, so a bubble on the right, in the main action's colour by day and the quieter
 * fill at night (the main action is white there), the sender's name above it and when it was shared below. One figure to screen readers; the words stay selectable.
 */
export function SentMessage({ body, sender, sentAt }: { body: string; sender: string; sentAt: string }) {
  const theme = useAppTheme();
  const look = theme.scheme === 'dark' ? { ground: theme.color.fill, words: theme.color.ink } : { ground: theme.color.action, words: theme.color.onAction };
  return (
    <View accessibilityLabel={`${body}. From ${sender} · ${sentAt}`} accessible style={styles.run}>
      <Text numberOfLines={1} style={styles.aside} tone="quiet" variant="label">
        {sender}
      </Text>
      {/* The corner by the thread's edge is tucked, where a sent message's tail would be. */}
      <View style={[styles.bubble, { backgroundColor: look.ground, borderBottomRightRadius: theme.radius.small, borderRadius: theme.radius.card }]}>
        <Text selectable style={{ color: look.words }}>
          {body}
        </Text>
      </View>
      <Text style={styles.aside} tabular tone="quiet" variant="label">
        {sentAt}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  aside: { paddingHorizontal: space.xs },
  bubble: {
    maxWidth: '86%',
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
  },
  run: { alignItems: 'flex-end', gap: space.xs },
});
