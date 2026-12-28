import { useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import {
  GestureHandlerRootView,
  ScrollView,
} from "react-native-gesture-handler";
import ColorPicker, { HueSlider, Panel1 } from "reanimated-color-picker";
import {
  ActivityIndicator,
  Button,
  Checkbox,
  Dialog,
  Divider,
  List,
  Portal,
  Switch,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import {
  deleteGroupRole,
  requestGroupRoles,
  updateGroupProfile,
} from "../../services/chatService";
import { RoleDot } from "./GroupRolePicker";

const defaultRoleColor = "#6750A4";

const PERMISSION_FIELDS = [
  { key: "canSendMessages", label: "Send messages", defaultValue: true },
  {
    key: "canViewSubmissions",
    label: "View submissions",
    defaultValue: false,
  },
  {
    key: "canManageTasks",
    label: "Manage tasks & assignments",
    defaultValue: false,
  },
  { key: "canManageRoles", label: "Manage roles", defaultValue: false },
  { key: "canManageMembers", label: "Manage members", defaultValue: false },
];

const DEFAULT_PERMISSIONS = Object.fromEntries(
  PERMISSION_FIELDS.map(({ key, defaultValue }) => [key, defaultValue]),
);

function summarizePermissions(role = {}) {
  const permissions = role.permissions || {};
  const enabled = PERMISSION_FIELDS.filter(({ key }) =>
    Boolean(permissions[key]),
  ).map(({ label }) => label);
  if (role.allowRestrictedSend) {
    enabled.push("Send when restricted");
  }
  return enabled.length ? enabled.join(" · ") : "No permissions enabled";
}

// group role settings component
export default function GroupRoleSettings({
  chatId,
  token,
  restrictMessaging: initialRestrictMessaging = false,
  onRolesChanged,
  onMessagingRestrictionChanged,
}) {
  const { height } = useWindowDimensions();
  const { colors } = useTheme();
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [silentDelete, setSilentDelete] = useState(false);
  const [confirmRestrict, setConfirmRestrict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isRestricted =
    data?.restrictMessaging ?? Boolean(initialRestrictMessaging);
  const allowedRoleCount = (data?.roles || []).filter(
    (role) => role.allowRestrictedSend && role.permissions?.canSendMessages,
  ).length;

  // refresh role definitions after each edit and when settings reopen
  const run = async (change) => {
    setBusy(true);
    setError("");
    try {
      if (change) {
        await change();
        onRolesChanged?.();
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
    setConfirmDelete(null);
    setSilentDelete(false);
    setConfirmRestrict(false);
    setError("");
  };

  const applyRestrictMessaging = async (next) => {
    setBusy(true);
    setError("");
    try {
      await updateGroupProfile(chatId, token, { restrictMessaging: next });
      setData((current) =>
        current ? { ...current, restrictMessaging: next } : current,
      );
      setConfirmRestrict(false);
      onMessagingRestrictionChanged?.(next);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRestrict = (next) => {
    setError("");
    if (next && allowedRoleCount === 0) {
      setConfirmRestrict(true);
      return;
    }
    setConfirmRestrict(false);
    void applyRestrictMessaging(next);
  };

  const startNewRole = () => {
    setError("");
    setConfirmRestrict(false);
    setEditing({
      name: "",
      color: defaultRoleColor,
      permissions: { ...DEFAULT_PERMISSIONS },
      allowRestrictedSend: false,
    });
  };

  const startEditRole = (role) => {
    setError("");
    setConfirmRestrict(false);
    setEditing({
      id: role.id,
      name: role.name,
      color: role.color,
      permissions: { ...DEFAULT_PERMISSIONS, ...(role.permissions || {}) },
      allowRestrictedSend: Boolean(role.allowRestrictedSend),
    });
  };

  const togglePermission = (key) => {
    setEditing(
      (draft) =>
        draft && {
          ...draft,
          permissions: {
            ...draft.permissions,
            [key]: !draft.permissions?.[key],
          },
        },
    );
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
            onDismiss={() => {
              if (confirmDelete) {
                setConfirmDelete(null);
                setSilentDelete(false);
              } else {
                close();
              }
            }}
            style={styles.dialog}
          >
            <Dialog.Title>
              {confirmDelete
                ? `Delete "${confirmDelete.name}"?`
                : editing
                  ? editing.id
                    ? "Edit role"
                    : "New role"
                  : "Manage group roles"}
            </Dialog.Title>
            <Dialog.ScrollArea>
              <GestureHandlerRootView style={{ flexShrink: 1 }}>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  style={{ maxHeight: height * 0.6 }}
                  contentContainerStyle={styles.scrollContent}
                >
                  {busy && !data && <ActivityIndicator />}
                  {error ? (
                    <Text
                      accessibilityRole="alert"
                      style={{ color: colors.error }}
                    >
                      {error}
                    </Text>
                  ) : null}
                  {!data && error ? (
                    <Button onPress={() => run()}>Retry</Button>
                  ) : null}

                  {confirmDelete ? (
                    <>
                      <Text style={styles.confirmCopy}>
                        Deleting this role removes it from all assigned members.
                        Members will stay in the group.
                      </Text>
                      <Checkbox.Item
                        label="Don't generate a group message"
                        status={silentDelete ? "checked" : "unchecked"}
                        onPress={() => setSilentDelete((v) => !v)}
                        disabled={busy}
                        style={styles.checkboxRow}
                      />
                    </>
                  ) : editing ? (
                    <View style={styles.form}>
                      <TextInput
                        label="Role name"
                        mode="outlined"
                        value={editing.name}
                        maxLength={40}
                        onChangeText={(name) =>
                          setEditing((draft) => draft && { ...draft, name })
                        }
                      />

                      <View style={styles.colorSection}>
                        <View style={styles.colorHeader}>
                          <View
                            style={[
                              styles.colorSwatch,
                              { backgroundColor: editing.color },
                            ]}
                          />
                          <Text variant="labelLarge">Role color</Text>
                          <Text
                            variant="labelSmall"
                            style={{ color: colors.onSurfaceVariant }}
                          >
                            {editing.color}
                          </Text>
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
                          style={{ gap: 10 }}
                        >
                          <Panel1 style={{ height: 130 }} />
                          <HueSlider />
                        </ColorPicker>
                      </View>

                      <Divider />

                      <View style={styles.permissionsSection}>
                        <Text variant="labelLarge">Permissions</Text>
                        {PERMISSION_FIELDS.map(({ key, label }) => (
                          <Checkbox.Item
                            key={key}
                            label={label}
                            status={
                              editing.permissions?.[key]
                                ? "checked"
                                : "unchecked"
                            }
                            onPress={() => togglePermission(key)}
                            disabled={busy}
                            style={styles.checkboxRow}
                          />
                        ))}
                        <Checkbox.Item
                          label="Allow sending when restricted"
                          status={
                            editing.allowRestrictedSend
                              ? "checked"
                              : "unchecked"
                          }
                          onPress={() =>
                            setEditing(
                              (draft) =>
                                draft && {
                                  ...draft,
                                  allowRestrictedSend:
                                    !draft.allowRestrictedSend,
                                },
                            )
                          }
                          disabled={busy}
                          style={styles.checkboxRow}
                        />
                        <Text
                          variant="bodySmall"
                          style={[
                            styles.helperCopy,
                            { color: colors.onSurfaceVariant },
                          ]}
                        >
                          Requires "Send messages" to also be enabled. Admins
                          can always send messages.
                        </Text>
                      </View>

                      <View style={styles.formActions}>
                        <Button
                          mode="contained"
                          disabled={busy || !editing.name.trim()}
                          onPress={() =>
                            run(async () => {
                              await requestGroupRoles(
                                chatId,
                                token,
                                editing.id ? `/${editing.id}` : "",
                                editing.id ? "PATCH" : "POST",
                                {
                                  name: editing.name.trim(),
                                  color: editing.color,
                                  permissions: editing.permissions,
                                  allowRestrictedSend: Boolean(
                                    editing.allowRestrictedSend,
                                  ),
                                },
                              );
                              setEditing(null);
                            })
                          }
                        >
                          Save role
                        </Button>
                        <Button
                          disabled={busy}
                          onPress={() => {
                            setError("");
                            setEditing(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </View>

                      {editing.id && (
                        <>
                          <Divider />
                          <Button
                            mode="outlined"
                            textColor={colors.error}
                            disabled={busy}
                            onPress={() => {
                              setError("");
                              setSilentDelete(false);
                              setConfirmDelete(editing);
                            }}
                          >
                            Delete role
                          </Button>
                        </>
                      )}
                    </View>
                  ) : (
                    data && (
                      <>
                        <View
                          style={[
                            styles.restrictCard,
                            {
                              backgroundColor: colors.surfaceVariant,
                              borderColor: colors.outlineVariant,
                            },
                          ]}
                        >
                          <View style={styles.restrictHeader}>
                            <View style={{ flex: 1, paddingRight: 8 }}>
                              <Text variant="labelLarge">
                                Restrict messaging to selected roles
                              </Text>
                              <Text
                                variant="bodySmall"
                                style={{
                                  color: colors.onSurfaceVariant,
                                  marginTop: 2,
                                }}
                              >
                                {isRestricted
                                  ? `Only Admins and ${allowedRoleCount} allowed role${allowedRoleCount === 1 ? "" : "s"} can send messages.`
                                  : "Members with send permission can message."}
                              </Text>
                            </View>
                            <Switch
                              value={isRestricted}
                              disabled={busy}
                              onValueChange={handleToggleRestrict}
                            />
                          </View>

                          {confirmRestrict && (
                            <View
                              accessibilityRole="alert"
                              style={[
                                styles.lockoutWarning,
                                { backgroundColor: colors.errorContainer },
                              ]}
                            >
                              <Text
                                variant="bodySmall"
                                style={{
                                  color: colors.onErrorContainer,
                                  fontWeight: "600",
                                }}
                              >
                                Only Admins will be able to send messages
                              </Text>
                              <Text
                                variant="bodySmall"
                                style={{ color: colors.onErrorContainer }}
                              >
                                No custom roles currently allow sending when
                                messaging is restricted.
                              </Text>
                              <View style={styles.lockoutActions}>
                                <Button
                                  compact
                                  disabled={busy}
                                  textColor={colors.onErrorContainer}
                                  onPress={() => setConfirmRestrict(false)}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  compact
                                  mode="contained"
                                  disabled={busy}
                                  buttonColor={colors.error}
                                  textColor={colors.onError}
                                  onPress={() => applyRestrictMessaging(true)}
                                >
                                  Enable anyway
                                </Button>
                              </View>
                            </View>
                          )}
                        </View>

                        <Divider />

                        {data.roles.length === 0 ? (
                          <Text
                            style={{
                              color: colors.onSurfaceVariant,
                              paddingVertical: 8,
                            }}
                          >
                            No custom roles yet. Create one to organize members
                            and permissions.
                          </Text>
                        ) : (
                          data.roles.map((role) => (
                            <List.Item
                              key={role.id}
                              title={role.name}
                              description={summarizePermissions(role)}
                              descriptionNumberOfLines={2}
                              left={() => (
                                <View style={styles.dotWrapper}>
                                  <RoleDot color={role.color} />
                                </View>
                              )}
                              onPress={() => startEditRole(role)}
                              style={styles.roleRow}
                            />
                          ))
                        )}
                        <Button
                          mode="contained-tonal"
                          icon="plus"
                          onPress={startNewRole}
                        >
                          New role
                        </Button>
                      </>
                    )
                  )}
                </ScrollView>
              </GestureHandlerRootView>
            </Dialog.ScrollArea>
            <Dialog.Actions>
              {confirmDelete ? (
                <>
                  <Button
                    disabled={busy}
                    onPress={() => {
                      setConfirmDelete(null);
                      setSilentDelete(false);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    textColor={colors.error}
                    disabled={busy}
                    onPress={() =>
                      run(async () => {
                        await deleteGroupRole(
                          chatId,
                          confirmDelete.id,
                          token,
                          silentDelete,
                        );
                        setConfirmDelete(null);
                        setSilentDelete(false);
                        setEditing(null);
                      })
                    }
                  >
                    Delete
                  </Button>
                </>
              ) : (
                <Button disabled={busy} onPress={close}>
                  Close
                </Button>
              )}
            </Dialog.Actions>
          </Dialog>
        </Portal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  dialog: { width: "92%", maxWidth: 520, alignSelf: "center" },
  scrollContent: { paddingVertical: 12, gap: 10 },
  roleRow: { paddingHorizontal: 4, borderRadius: 10 },
  dotWrapper: { justifyContent: "center", marginLeft: 10 },
  form: { gap: 12 },
  colorSection: { gap: 8 },
  colorHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  colorSwatch: { width: 22, height: 22, borderRadius: 11 },
  permissionsSection: { gap: 2 },
  checkboxRow: { paddingHorizontal: 0, minHeight: 40 },
  helperCopy: { paddingHorizontal: 16, paddingBottom: 4 },
  restrictCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 10,
  },
  restrictHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  lockoutWarning: {
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  lockoutActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 4,
  },
  formActions: { gap: 6 },
  confirmCopy: { lineHeight: 20, paddingVertical: 6 },
});
