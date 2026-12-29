import { face, PressableScale, Icon, useAppTheme } from '@citius/ui';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

const FIELD = 58;
const MOST_GROWTH = 2;

/**
 * The name to look for, in the picker's place. It is laid out under the stop's name and time, never
 * over them, so it cannot cover the time at any width or text size.
 */
export function NameSearch({ onChange, onClose, value }: { onChange: (value: string) => void; onClose: () => void; value: string }) {
  const theme = useAppTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[styles.field, { backgroundColor: theme.color.segmentTrack, borderColor: focused ? theme.color.link : theme.color.segmentTrack, borderRadius: FIELD / 2 }]}
      testID="name-search"
    >
      <TextInput
        accessibilityLabel="Find a name"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        autoFocus
        keyboardAppearance={theme.scheme}
        maxFontSizeMultiplier={MOST_GROWTH}
        onBlur={() => setFocused(false)}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        placeholder="Find a name"
        placeholderTextColor={theme.color.quiet}
        returnKeyType="search"
        spellCheck={false}
        style={[styles.input, face(theme, 'regular'), { color: theme.color.ink, fontSize: theme.type.body.fontSize }]}
        value={value}
      />
      <PressableScale accessibilityLabel="Close search" accessibilityRole="button" onPress={onClose} style={styles.close}>
        <Icon ios="xmark" md="close" size={20} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  close: { alignItems: 'center', height: 50, justifyContent: 'center', width: 50 },
  field: { alignItems: 'center', borderWidth: 2, flexDirection: 'row', minHeight: FIELD, paddingLeft: 18, paddingRight: 2 },
  input: { flex: 1, minHeight: 50, minWidth: 0 },
});
