import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/**
 * A tap where the phone has a haptic engine; never throws, nothing on the web preview. One per
 * user action, in the same frame as its visual, and never the only feedback:
 * - `selection`: a choice ticks over (a chip, a segment);
 * - `light`: something commits under the finger (a pull to refresh lets go);
 * - `success` / `error`: the outcome of something sent or confirmed.
 */
export function haptic(kind: "success" | "error" | "selection" | "light") {
  if (Platform.OS === "web") return;
  let tap: Promise<void>;
  if (kind === "selection") tap = Haptics.selectionAsync();
  else if (kind === "light") tap = Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  else tap = Haptics.notificationAsync(kind === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
  // A build without the native module rejects; the visual change still happens.
  void tap.catch(() => undefined);
}
