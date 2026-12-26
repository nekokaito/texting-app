import { Linking } from "react-native";
import { Button, List, Text } from "react-native-paper";
import {
  SettingsFeedback,
  useSettingsAction,
} from "../../../components/AppSettingsControls";
import { ProfileSettingsLayout } from "../../../components/ProfileSettingsLayout";
import { projectUrl } from "../../../constants/ProjectLinks";

// help settings screen
export default function HelpSettings() {
  const { busy, error, run } = useSettingsAction();
  return (
    <ProfileSettingsLayout>
      <List.Accordion title="Where can I see my signed-in devices?">
        <Text>
          Open Linked Devices in Settings to see where you are signed in or sign
          out a device.
        </Text>
      </List.Accordion>
      <List.Accordion title="Where are my starred messages?">
        <Text>
          Open the menu on a message and choose Star. You can find your saved
          messages under Starred Messages in Settings or in the chat information
          screen.
        </Text>
      </List.Accordion>
      <List.Accordion title="How can I mute a chat?">
        <Text>
          Open the chat information screen and use the mute option to pause
          notifications for that conversation.
        </Text>
      </List.Accordion>
      <Button
        disabled={busy}
        onPress={() => run(() => Linking.openURL(`${projectUrl}/issues`))}
      >
        Report an issue
      </Button>
      <SettingsFeedback error={error} />
    </ProfileSettingsLayout>
  );
}
