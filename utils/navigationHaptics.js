import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export function playNavigationHaptic(kind) {
  if (Platform.OS === "web") return;

  // keep navigation and menu opening independent of native feedback
  const feedback =
    kind === "menu"
      ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      : Haptics.selectionAsync();
  feedback.catch((error) => {
    console.warn("Haptic feedback failed:", error.message);
  });
}
