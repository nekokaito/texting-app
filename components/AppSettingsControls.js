import { useState } from "react";
import { List, RadioButton, Switch, Text, useTheme } from "react-native-paper";
import { ProfileSettingsLayout } from "./ProfileSettingsLayout";
import { useAppSettings } from "../utils/appSettingsContext";

export function SettingsFeedback({ error, message }) {
  const { colors } = useTheme();
  if (error)
    return (
      <Text accessibilityRole="alert" style={{ color: colors.error }}>
        {error}
      </Text>
    );
  return message ? (
    <Text accessibilityLiveRegion="polite">{message}</Text>
  ) : null;
}

export function useSettingsAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function run(action, success = "") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(success);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, message, run };
}

export function SettingsToggle({ name, title, description }) {
  const { settings, update } = useAppSettings();
  const { busy, error, run } = useSettingsAction();
  return (
    <>
      <List.Item
        title={title}
        description={description}
        descriptionNumberOfLines={3}
        right={() => (
          <Switch
            accessibilityLabel={title}
            value={settings[name]}
            disabled={busy}
            onValueChange={(value) => run(() => update(name, value))}
          />
        )}
      />
      <SettingsFeedback error={error} />
    </>
  );
}

export function ThemeSettings() {
  const { settings, update } = useAppSettings();
  const { busy, error, run } = useSettingsAction();

  return (
    <ProfileSettingsLayout>
      <RadioButton.Group
        value={settings.theme}
        onValueChange={(value) => run(() => update("theme", value))}
      >
        <RadioButton.Item
          label="System default"
          value="system"
          disabled={busy}
        />
        <RadioButton.Item label="Light mode" value="light" disabled={busy} />
        <RadioButton.Item label="Dark mode" value="dark" disabled={busy} />
      </RadioButton.Group>
      <SettingsFeedback error={error} />
    </ProfileSettingsLayout>
  );
}

export function SettingsLink({ title, description, onPress }) {
  return (
    <List.Item
      title={title}
      description={description}
      onPress={onPress}
      right={(props) => <List.Icon {...props} icon="chevron-right" />}
    />
  );
}
