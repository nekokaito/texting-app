import { useState } from "react";
import { Button, RadioButton, Text, useTheme } from "react-native-paper";
import {
  ProfileLoadStatus,
  ProfileSettingsLayout,
} from "../../../components/ProfileSettingsLayout";
import {
  requestProfile,
  useEditableProfile,
} from "../../../utils/profileSettings";

// privacy settings screen
export default function PrivacySettings() {
  const { colors } = useTheme();
  const { profile, error: loadError, retry } = useEditableProfile();
  const [selection, setSelection] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!profile) {
    return (
      <ProfileSettingsLayout centered>
        <ProfileLoadStatus error={loadError} retry={retry} />
      </ProfileSettingsLayout>
    );
  }

  const current = saved ?? profile.phoneVisibility;
  const visibility = selection ?? current;

  // saves the selected privacy options
  async function save() {
    setBusy(true);
    setError("");
    try {
      await requestProfile("", "PUT", { phoneVisibility: visibility });
      setSaved(visibility);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProfileSettingsLayout>
      <Text variant="titleLarge">Who can see my phone number?</Text>
      <RadioButton.Group value={visibility} onValueChange={setSelection}>
        <RadioButton.Item
          label="People who have my number"
          value="PRIVATE"
          disabled={busy}
        />
        <RadioButton.Item label="Everyone" value="EVERYONE" disabled={busy} />
      </RadioButton.Group>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>
        People who have your current number can see it after syncing their
        address book.
      </Text>
      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.error }}>
          {error}
        </Text>
      ) : null}
      <Button
        mode="contained"
        disabled={busy || visibility === current}
        loading={busy}
        onPress={save}
      >
        Save visibility
      </Button>
      {saved && visibility === saved && !error ? (
        <Text accessibilityLiveRegion="polite">Visibility saved</Text>
      ) : null}
    </ProfileSettingsLayout>
  );
}
