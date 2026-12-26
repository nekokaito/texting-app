import { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import {
  GestureHandlerRootView,
  ScrollView,
} from "react-native-gesture-handler";
import ColorPicker, { HueSlider, Panel1 } from "reanimated-color-picker";
import {
  ActivityIndicator,
  Button,
  Dialog,
  List,
  Portal,
  Text,
  TextInput,
} from "react-native-paper";
import { requestGroupRoles } from "../../services/chatService";
import { RoleDot } from "./GroupRolePicker";

const defaultRoleColor = "#6750A4";

// group role settings component
export default function GroupRoleSettings({ chatId, token, onRolesChanged }) {
  const { height } = useWindowDimensions();
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // refresh role definitions after each edit and when settings reopen
  const run = async (change) => {
    setBusy(true);
    setError("");
    try {
      if (change) {
        await change();
        onRolesChanged();
      }
      setData(await requestGroupRoles(chatId, token));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // closes the role settings dialog
  const close = () => {
    setOpen(false);
    setEditing(null);
  };

  return (
    <View style={{ padding: 12, gap: 8 }}>
      <Button
        mode="outlined"
        onPress={() => {
          setOpen(true);
          void run();
        }}
      >
        Manage group roles
      </Button>
      {open && (
        <Portal>
          <Dialog
            visible
            dismissable={!busy}
            onDismiss={close}
            style={{ width: "90%", maxWidth: 520, alignSelf: "center" }}
          >
            <Dialog.Title>Manage group roles</Dialog.Title>
            <Dialog.ScrollArea>
              <GestureHandlerRootView style={{ flexShrink: 1 }}>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  style={{ maxHeight: height * 0.55 }}
                  contentContainerStyle={{ paddingVertical: 12, gap: 8 }}
                >
                  {busy && !data && <ActivityIndicator />}
                  {error ? (
                    <Text accessibilityRole="alert">{error}</Text>
                  ) : null}
                  {!data && error ? (
                    <Button onPress={() => run()}>Retry</Button>
                  ) : null}
                  {data && (
                    <>
                      {data.roles.map((role) => (
                        <List.Item
                          key={role.id}
                          title={role.name}
                          left={() => (
                            <View
                              style={{
                                justifyContent: "center",
                                marginLeft: 16,
                              }}
                            >
                              <RoleDot color={role.color} />
                            </View>
                          )}
                          onPress={() => setEditing(role)}
                        />
                      ))}
                      <Button
                        onPress={() =>
                          setEditing({ name: "", color: defaultRoleColor })
                        }
                      >
                        New role
                      </Button>
                      {editing && (
                        <>
                          <TextInput
                            label="Role name"
                            value={editing.name}
                            maxLength={40}
                            onChangeText={(name) =>
                              setEditing({ ...editing, name })
                            }
                          />
                          <View style={{ gap: 8 }}>
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 8,
                              }}
                            >
                              <View
                                style={{
                                  width: 24,
                                  height: 24,
                                  borderRadius: 12,
                                  backgroundColor: editing.color,
                                }}
                              />
                              <Text variant="labelLarge">Role color</Text>
                            </View>
                            {/* the picker returns an opaque hex value for the role API */}
                            <ColorPicker
                              key={editing.id ?? "new-role"}
                              value={editing.color}
                              onCompleteJS={({ hex }) =>
                                setEditing(
                                  (draft) =>
                                    draft && {
                                      ...draft,
                                      color: hex.toUpperCase(),
                                    },
                                )
                              }
                              style={{ gap: 12 }}
                            >
                              <Panel1 style={{ height: 150 }} />
                              <HueSlider />
                            </ColorPicker>
                          </View>
                          <Button
                            mode="contained"
                            disabled={busy}
                            onPress={() =>
                              run(async () => {
                                await requestGroupRoles(
                                  chatId,
                                  token,
                                  editing.id ? `/${editing.id}` : "",
                                  editing.id ? "PATCH" : "POST",
                                  { name: editing.name, color: editing.color },
                                );
                                setEditing(null);
                              })
                            }
                          >
                            Save role
                          </Button>
                          <Button
                            disabled={busy}
                            onPress={() => setEditing(null)}
                          >
                            Cancel
                          </Button>
                        </>
                      )}
                    </>
                  )}
                </ScrollView>
              </GestureHandlerRootView>
            </Dialog.ScrollArea>
            <Dialog.Actions>
              <Button disabled={busy} onPress={close}>
                Close
              </Button>
            </Dialog.Actions>
          </Dialog>
        </Portal>
      )}
    </View>
  );
}
