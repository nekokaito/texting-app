import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import {
  ActivityIndicator,
  Button,
  Divider,
  RadioButton,
  Text,
  useTheme,
} from "react-native-paper";
import {
  ProfileLoadStatus,
  ProfileSettingsLayout,
} from "../../../components/ProfileSettingsLayout";
import { fetchBlockedUsers, unblockUser } from "../../../services/userService";
import { getItem } from "../../../utils/storage";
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
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [loadingBlocked, setLoadingBlocked] = useState(true);
  const [blockedError, setBlockedError] = useState("");
  const [unblockingId, setUnblockingId] = useState(null);

  const loadBlocked = useCallback(async () => {
    setLoadingBlocked(true);
    setBlockedError("");
    try {
      const storedSession = await getItem("user_session");
      const token = storedSession ? JSON.parse(storedSession)?.token : null;
      if (!token) return;
      setBlockedUsers(await fetchBlockedUsers(token));
    } catch (err) {
      setBlockedError(err.message || "Unable to load blocked contacts.");
    } finally {
      setLoadingBlocked(false);
    }
  }, []);

  useEffect(() => {
    loadBlocked();
  }, [loadBlocked]);

  async function handleUnblock(userId) {
    setUnblockingId(userId);
    setBlockedError("");
    try {
      const storedSession = await getItem("user_session");
      const token = storedSession ? JSON.parse(storedSession)?.token : null;
      if (!token) throw new Error("Please sign in again.");
      await unblockUser(userId, token);
      setBlockedUsers((current) =>
        current.filter((item) => String(item.userId) !== String(userId)),
      );
    } catch (err) {
      setBlockedError(err.message || "Unable to unblock this contact.");
    } finally {
      setUnblockingId(null);
    }
  }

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

      <Divider style={{ marginVertical: 16 }} />
      <Text variant="titleLarge">Blocked contacts</Text>
      {loadingBlocked ? (
        <ActivityIndicator style={{ marginVertical: 12 }} />
      ) : blockedUsers.length === 0 && !blockedError ? (
        <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>
          No blocked contacts.
        </Text>
      ) : (
        blockedUsers.map((blocked) => (
          <View
            key={blocked.userId}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingVertical: 8,
            }}
          >
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text variant="bodyLarge">
                {blocked.fullName || blocked.username || "User"}
              </Text>
              {blocked.username ? (
                <Text
                  variant="bodySmall"
                  style={{ color: colors.onSurfaceVariant }}
                >
                  @{blocked.username}
                </Text>
              ) : null}
            </View>
            <Button
              mode="outlined"
              compact
              loading={unblockingId === blocked.userId}
              disabled={unblockingId !== null}
              onPress={() => handleUnblock(blocked.userId)}
            >
              Unblock
            </Button>
          </View>
        ))
      )}
      {blockedError ? (
        <Text accessibilityRole="alert" style={{ color: colors.error }}>
          {blockedError}
        </Text>
      ) : null}
    </ProfileSettingsLayout>
  );
}
