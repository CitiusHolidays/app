import { Icon, space, Text, useAppTheme } from '@citius/ui';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * What is wrong with one field, under it: a danger mark and the sentence, read as one element so a
 * screen reader can be moved straight to it. `ref` reaches that element, for the focus move.
 */
export function FieldError({ ref, text }: { ref?: Ref<ComponentRef<typeof View>>; text: string }) {
  const theme = useAppTheme();
  return (
    <View ref={ref} accessible accessibilityLabel={text} style={styles.row}>
      <View style={styles.mark}>
        <Icon color={theme.color.danger} ios="exclamationmark.circle.fill" md="error" size={16} />
      </View>
      <Text style={styles.text} tone="danger" variant="secondary">
        {text}
      </Text>
    </View>
  );
}

/**
 * A form field with room for what is wrong with it: `children` (the field), then its `error`
 * sentence under it when there is one. `ref` reaches the whole block, to bring it into view.
 */
export function MarkedField({
  children,
  error,
  errorRef,
  ref,
}: {
  children: ReactNode;
  error: string | null;
  errorRef?: Ref<ComponentRef<typeof View>>;
  ref?: Ref<ComponentRef<typeof View>>;
}) {
  return (
    <View ref={ref} style={styles.field}>
      {children}
      {error ? <FieldError ref={errorRef} text={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs + 2 },
  // The mark sits on the first line of the sentence, however many lines it wraps to.
  mark: { paddingTop: 2 },
  row: { alignItems: 'flex-start', flexDirection: 'row', gap: space.xs + 2 },
  text: { flexShrink: 1 },
});
