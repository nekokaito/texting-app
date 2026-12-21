import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

function playHaptic(trigger) {
  if (Platform.OS === "web") return;

  // native feedback should never delay the UI
  trigger().catch((error) => {
    console.warn("Haptic feedback failed:", error.message);
  });
}

export function playNavigationHaptic(kind) {
  playHaptic(
    kind === "menu"
      ? () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      : () => Haptics.selectionAsync(),
  );
}

export function playIncomingMessageHaptic() {
  playHaptic(() =>
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  );
}
