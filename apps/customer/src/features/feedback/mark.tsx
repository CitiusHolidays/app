import { Icon, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

/** The round mark before a line about the feedback: it arrived, or something of it has not. The words beside it say the same. */
export function Mark({ kind, size = 24 }: { kind: 'done' | 'waiting'; size?: number }) {
  const theme = useAppTheme();
  const done = kind === 'done';
  return (
    <View style={[styles.mark, { backgroundColor: done ? theme.color.success : theme.color.nowMark, borderRadius: size / 2, height: size, width: size }]}>
      <Icon color={done ? theme.color.raised : theme.color.onNowMark} ios={done ? 'checkmark' : 'exclamationmark'} md={done ? 'check' : 'priority_high'} size={Math.round(size * 0.62)} weight="bold" />
    </View>
  );
}

const styles = StyleSheet.create({ mark: { alignItems: 'center', justifyContent: 'center' } });
