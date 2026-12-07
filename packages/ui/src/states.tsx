import { StyleSheet, View } from "react-native";

import { Icon } from "./icon";
import { Banner, Text, useAppTheme } from "./primitives";
import { space } from "./tokens";

/** What went wrong with a form, read out as it appears. */
export function ProblemBanner({ text }: { text: string }) {
  return (
    <Banner tone="danger">
      <Text accessibilityLiveRegion="polite" variant="secondary">
        {text}
      </Text>
    </Banner>
  );
}

/** One quiet sentence with one mark: an empty state, or an all-clear (`good`), inside its block. */
export function QuietState({ good, text }: { good?: boolean; text: string }) {
  const theme = useAppTheme();
  return (
    <View accessible accessibilityLabel={text} style={styles.quiet}>
      <View style={[styles.mark, { backgroundColor: good ? theme.color.successSoft : theme.color.inset }]}>
        <Icon color={good ? theme.color.success : theme.color.muted} ios={good ? "checkmark" : "minus"} md={good ? "check" : "remove"} size={15} />
      </View>
      <Text style={styles.sentence} tone="muted" variant="secondary">
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: "center", borderRadius: 18, height: 36, justifyContent: "center", width: 36 },
  quiet: { alignItems: "center", gap: space.md, paddingVertical: space.xl },
  sentence: { maxWidth: 280, textAlign: "center" },
});
