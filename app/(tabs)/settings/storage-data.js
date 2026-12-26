import { Image } from "expo-image";
import { Platform } from "react-native";
import { Button, Text } from "react-native-paper";
import {
  SettingsFeedback,
  SettingsToggle,
  useSettingsAction,
} from "../../../components/AppSettingsControls";
import { ProfileSettingsLayout } from "../../../components/ProfileSettingsLayout";
import { clearChatCache } from "../../../services/chatCacheService";

// clears cache
async function clearCache() {
  clearChatCache();
  if (Platform.OS !== "web") {
    const results = await Promise.all([
      Image.clearMemoryCache(),
      Image.clearDiskCache(),
    ]);
    if (results.includes(false))
      throw new Error("Could not clear the image cache.");
  }
}

// storage settings screen
export default function StorageSettings() {
  const { busy, error, message, run } = useSettingsAction();
  return (
    <ProfileSettingsLayout>
      <SettingsToggle
        name="preloadChats"
        title="Preload recent chats"
        description="Fetch recent messages in advance to open chats faster. Turn off to reduce background data use."
      />
      <Text>
        Clear temporary chat {Platform.OS === "web" ? "data" : "and image data"}{" "}
        from this device. Messages remain in your chats.
      </Text>
      <Button
        mode="outlined"
        loading={busy}
        disabled={busy}
        onPress={() => run(clearCache, "Cache cleared")}
      >
        Clear cache
      </Button>
      <SettingsFeedback error={error} message={message} />
    </ProfileSettingsLayout>
  );
}
