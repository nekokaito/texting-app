import * as Clipboard from "expo-clipboard";
import { Platform, Share } from "react-native";
import { Button, Text } from "react-native-paper";
import {
  SettingsFeedback,
  useSettingsAction,
} from "../../../components/AppSettingsControls";
import { ProfileSettingsLayout } from "../../../components/ProfileSettingsLayout";
import { inviteUrl } from "../../../constants/ProjectLinks";

const invite = `Try Texting: ${inviteUrl}`;

// tell a friend screen
export default function TellAFriend() {
  const { busy, error, message, run } = useSettingsAction();
  const canShare = Platform.OS !== "web" || !!globalThis.navigator?.share;

  // opens the device share sheet with the invite link
  async function share() {
    if (Platform.OS !== "web") {
      await Share.share({ message: invite });
      return;
    }
    try {
      await navigator.share({ title: "Texting", url: inviteUrl });
    } catch (error) {
      if (error.name !== "AbortError") throw error;
    }
  }

  async function copy() {
    if (!(await Clipboard.setStringAsync(inviteUrl)))
      throw new Error("Could not copy the invite link.");
  }

  return (
    <ProfileSettingsLayout>
      <Text selectable>{inviteUrl}</Text>
      {canShare && (
        <Button mode="contained" disabled={busy} onPress={() => run(share)}>
          Share invite
        </Button>
      )}
      <Button
        mode="outlined"
        disabled={busy}
        onPress={() => run(copy, "Invite link copied")}
      >
        Copy invite link
      </Button>
      <SettingsFeedback error={error} message={message} />
    </ProfileSettingsLayout>
  );
}
