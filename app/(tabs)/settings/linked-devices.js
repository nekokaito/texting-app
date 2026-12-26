import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  Button,
  Dialog,
  List,
  Portal,
  Text,
  useTheme,
} from "react-native-paper";
import {
  ProfileLoadStatus,
  ProfileSettingsLayout,
} from "../../../components/ProfileSettingsLayout";
import { requestLinkedDevices } from "../../../services/linkedDevices";
import { handleSessionExpired, signOut } from "../../../utils/authSession";

// linked devices screen
export default function LinkedDevices() {
  const { colors } = useTheme();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(null);
  const inFlight = useRef(false);

  const run = useCallback(async (task) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (error) {
      if (error.status === 401) await handleSessionExpired();
      else setError(error.message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, []);

  const refresh = useCallback(
    () =>
      run(async () => {
        setData(await requestLinkedDevices());
      }),
    [run],
  );
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  if (!data)
    return (
      <ProfileSettingsLayout centered>
        <ProfileLoadStatus error={error} retry={refresh} />
      </ProfileSettingsLayout>
    );

  // revokes the selected device session
  async function remove() {
    const id = selected.id;
    setSelected(null);
    await run(async () => {
      await requestLinkedDevices(`/${encodeURIComponent(id)}`, "DELETE");
      if (id === data.currentId) await signOut({ revoke: false });
      else setData(await requestLinkedDevices());
    });
  }

  return (
    <ProfileSettingsLayout>
      <Text>
        Devices appear here automatically when you sign in to Texting.
      </Text>
      {data.devices.map((device) => {
        const current = device.id === data.currentId;
        const description = [
          current ? "This device" : null,
          `Signed in ${new Date(device.linkedAt).toLocaleString()}`,
          device.details,
        ]
          .filter(Boolean)
          .join("\n");
        return (
          <List.Item
            key={device.id}
            title={device.name}
            description={description}
            descriptionNumberOfLines={5}
            left={(props) => <List.Icon {...props} icon="devices" />}
            right={(props) => <List.Icon {...props} icon="chevron-right" />}
            onPress={busy ? undefined : () => setSelected(device)}
          />
        );
      })}
      {data.devices.length === 0 && <Text>No signed-in devices.</Text>}
      <Button disabled={busy} onPress={refresh}>
        Refresh devices
      </Button>
      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.error }}>
          {error}
        </Text>
      ) : null}
      <Portal>
        <Dialog visible={Boolean(selected)} onDismiss={() => setSelected(null)}>
          <Dialog.Title>Sign out this device?</Dialog.Title>
          <Dialog.Content>
            <Text>{selected?.name}</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setSelected(null)}>Cancel</Button>
            <Button disabled={busy} onPress={remove}>
              Sign out
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </ProfileSettingsLayout>
  );
}
