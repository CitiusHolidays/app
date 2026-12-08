import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/**
 * Every haptic both apps play. One per user action or semantic event, in the same frame as its
 * visual, and never the only feedback (haptics are off for many people and silent on most Android
 * phones):
 * - `selection`: a choice ticks over (a chip, a segment, a sign-in method);
 * - `tick`: one traveller marked, one per tap (the lightest there is);
 * - `light`: something commits under the finger (a drag lets go, a detent catches);
 * - `pull`: a pull to refresh lets go, on the frame its spinner starts;
 * - `medium`: something heavy lands, or a destructive action fires;
 * - `success` / `warning` / `error`: the outcome of something sent or confirmed.
 */
export type HapticKind = "success" | "error" | "warning" | "selection" | "tick" | "light" | "medium" | "pull";

const NOTIFICATION = {
  error: Haptics.NotificationFeedbackType.Error,
  success: Haptics.NotificationFeedbackType.Success,
  warning: Haptics.NotificationFeedbackType.Warning,
} as const;

function play(kind: HapticKind): Promise<void> {
  switch (kind) {
    case "selection":
    case "tick":
      return Haptics.selectionAsync();
    case "light":
    case "pull":
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case "medium":
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    default:
      return Haptics.notificationAsync(NOTIFICATION[kind]);
  }
}

/** Plays `kind` where the phone has a haptic engine; never throws, nothing on the web preview. */
export function haptic(kind: HapticKind) {
  if (Platform.OS === "web") return;
  // A build without the native module rejects; the visual change still happens.
  void play(kind).catch((error: unknown) => {
    if (__DEV__) console.warn(`[haptics] unavailable (${error instanceof Error ? error.name : "unknown"})`);
  });
}
