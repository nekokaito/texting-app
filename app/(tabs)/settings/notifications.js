import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Linking, Platform } from "react-native";
import { Button, List, Text } from "react-native-paper";
import {
  SettingsFeedback,
  SettingsToggle,
  useSettingsAction,
} from "../../../components/AppSettingsControls";
import { ProfileSettingsLayout } from "../../../components/ProfileSettingsLayout";
import { API_URL } from "../../../constants/API";
import { getItem } from "../../../utils/storage";

const durations = [
  [15, "15 minutes"],
  [16, "16 minutes"],
  [1440, "24 hours"],
];

// sends a notification mute change for the account
async function requestMute(minutes) {
  const raw = await getItem("user_session");
  const token = raw ? JSON.parse(raw)?.token : null;
  if (!token) throw new Error("Sign in to change notification settings.");
  const changing = minutes !== undefined;
  const response = await fetch(`${API_URL}/api/notifications/mute-all`, {
    method: changing ? "PUT" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(changing ? { "Content-Type": "application/json" } : {}),
    },
    body: changing ? JSON.stringify({ minutes }) : undefined,
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "Unable to update notifications.");
  return data.mutedUntil;
}

// notification settings screen
export default function NotificationSettings() {
  const { busy, error, run } = useSettingsAction();
  const [mutedUntil, setMutedUntil] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const changeVersion = useRef(0);
  const refresh = useCallback(async () => {
    const version = changeVersion.current;
    setLoading(true);
    setLoadError("");
    try {
      const until = await requestMute();
      if (version === changeVersion.current) setMutedUntil(until);
    } catch (error) {
      if (version === changeVersion.current) setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  useEffect(() => {
    if (!mutedUntil) return;
    const timer = setTimeout(
      () => setMutedUntil(null),
      Math.max(0, new Date(mutedUntil).getTime() - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [mutedUntil]);

  // updates how long account notifications are muted
  function changeMute(minutes) {
    changeVersion.current++;
    setLoadError("");
    return run(async () => setMutedUntil(await requestMute(minutes)));
  }

  return (
    <ProfileSettingsLayout>
      <List.Accordion
        title="Mute all the notifications"
        left={(props) => (
          <List.Icon {...props} icon="notifications-off-outline" />
        )}
      >
        {durations.map(([minutes, label]) => (
          <List.Item
            key={minutes}
            title={label}
            disabled={busy || loading}
            onPress={() => changeMute(minutes)}
          />
        ))}
        {mutedUntil && (
          <List.Item
            title="Unmute now"
            disabled={busy || loading}
            onPress={() => changeMute(0)}
          />
        )}
      </List.Accordion>
      {mutedUntil && (
        <Text accessibilityLiveRegion="polite">
          Muted until {new Date(mutedUntil).toLocaleString()}
        </Text>
      )}
      {loadError ? (
        <Button onPress={refresh}>Retry loading mute status</Button>
      ) : null}
      <SettingsToggle
        name="inAppNotifications"
        title="In-app banners"
        description="Show message and activity previews while Texting is open."
      />
      {Platform.OS !== "web" && (
        <Button
          disabled={busy}
          onPress={() => run(() => Linking.openSettings())}
        >
          Open device notification settings
        </Button>
      )}
      <SettingsFeedback error={error || loadError} />
    </ProfileSettingsLayout>
  );
}
