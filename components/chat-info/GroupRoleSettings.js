import { useState } from "react";
import {
  Keyboard,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import {
  GestureHandlerRootView,
  ScrollView,
} from "react-native-gesture-handler";
import {
  ActivityIndicator,
  Button,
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
import {
  ROLE_COLOR_SWATCHES,
  RoleColorSwatchPicker,
  isPresetRoleColor,
} from "./RoleColorPalette";

const PERMISSION_FIELDS = [
  { key: "canSendMessages", label: "Send messages", defaultValue: true },
  {
    key: "canViewSubmissions",
    label: "View submissions",
    defaultValue: false,
  },
  { key: "canManageTasks", label: "Manage tasks", defaultValue: false },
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
  const [silentDelete, setSilentDelete] = useState(true);
  const [confirmRestrict, setConfirmRestrict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isRestricted =
    data?.restrictMessaging ?? Boolean(initialRestrictMessaging);
  const allowedRoleCount = (data?.roles || []).filter(
    (role) => role.allowRestrictedSend && role.permissions?.canSendMessages,
  ).length;
  const hasLegacyColor =
    Boolean(editing?.color) && !isPresetRoleColor(editing.color);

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
    setSilentDelete(true);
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
    Keyboard.dismiss();
    setError("");
    if (next && allowedRoleCount === 0) {
      setConfirmRestrict(true);
      return;
    }
    setConfirmRestrict(false);
    void applyRestrictMessaging(next);
  };

  const startNewRole = () => {
    Keyboard.dismiss();
    setError("");
    setConfirmRestrict(false);
    setEditing({
      name: "",
      color: ROLE_COLOR_SWATCHES[0],
      permissions: { ...DEFAULT_PERMISSIONS },
      allowRestrictedSend: false,
    });
  };

  const startEditRole = (role) => {
    Keyboard.dismiss();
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
    Keyboard.dismiss();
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

  const toggleRestrictedSend = () => {
    Keyboard.dismiss();
    setEditing(
      (draft) =>
        draft && {
          ...draft,
          allowRestrictedSend: !draft.allowRestrictedSend,
        },
    );
  };

  const selectRoleColor = (color) => {
    Keyboard.dismiss();
    setEditing((draft) => draft && { ...draft, color });
  };

  return (
    <View style={styles.triggerWrapper}>
      <Button
        mode="outlined"
        onPress={() => {
          Keyboard.dismiss();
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
                setSilentDelete(true);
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
                  showsVerticalScrollIndicator={false}
                  showsHorizontalScrollIndicator={false}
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
                      <View style={styles.switchRow}>
                        <Text
                          variant="bodySmall"
                          style={[styles.switchLabel, { color: colors.onSurface }]}
                        >
                          Post message in chat
                        </Text>
                        <Switch
                          value={!silentDelete}
                          disabled={busy}
                          onValueChange={(postMessage) => {
                            Keyboard.dismiss();
                            setSilentDelete(!postMessage);
                          }}
                        />
                      </View>
                      <Text
                        variant="bodySmall"
                        style={[
                          styles.switchHint,
                          { color: colors.onSurfaceVariant },
                        ]}
                      >
                        Off keeps the role deletion silent in chat.
                      </Text>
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
                              {
                                backgroundColor: editing.color || "transparent",
                                borderColor: colors.outline,
                              },
                            ]}
                          />
                          <Text variant="labelLarge">Role color</Text>
                          <Text
                            variant="labelSmall"
                            style={{ color: colors.onSurfaceVariant }}
                          >
                            {editing.color || "None"}
                          </Text>
                        </View>
                        {hasLegacyColor && (
                          <View
                            style={[
                              styles.legacyChip,
                              {
                                backgroundColor: colors.surfaceVariant,
                                borderColor: colors.outlineVariant,
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.legacySwatch,
                                { backgroundColor: editing.color },
                              ]}
                            />
                            <Text
                              variant="labelSmall"
                              style={{ color: colors.onSurfaceVariant }}
                            >
                              Custom (legacy) · {editing.color}
                            </Text>
                          </View>
                        )}
                        <RoleColorSwatchPicker
                          value={editing.color}
                          onChange={selectRoleColor}
                          onDismissKeyboard={() => Keyboard.dismiss()}
                        />
                        {hasLegacyColor && (
                          <Text
                            variant="bodySmall"
                            style={[
                              styles.colorHint,
                              { color: colors.onSurfaceVariant },
                            ]}
                          >
                            Tap a preset to replace the saved legacy color.
                            Saving without a selection keeps it.
                          </Text>
                        )}
                      </View>

                      <Divider />

                      <View style={styles.permissionsSection}>
                        <Text variant="labelLarge">Permissions</Text>
                        {PERMISSION_FIELDS.map(({ key, label }) => (
                          <View key={key} style={styles.switchRow}>
                            <Text
                              variant="bodySmall"
                              style={[
                                styles.switchLabel,
                                { color: colors.onSurface },
                              ]}
                            >
                              {label}
                            </Text>
                            <Switch
                              value={Boolean(editing.permissions?.[key])}
                              onValueChange={() => togglePermission(key)}
                              disabled={busy}
                            />
                          </View>
                        ))}
                        <View style={styles.switchRow}>
                          <Text
                            variant="bodySmall"
                            style={[
                              styles.switchLabel,
                              { color: colors.onSurface },
                            ]}
                          >
                            Allow sending when restricted
                          </Text>
                          <Switch
                            value={Boolean(editing.allowRestrictedSend)}
                            onValueChange={toggleRestrictedSend}
                            disabled={busy}
                          />
                        </View>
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
                          onPress={() => {
                            Keyboard.dismiss();
                            void run(async () => {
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
                            });
                          }}
                        >
                          Save role
                        </Button>
                        <Button
                          disabled={busy}
                          onPress={() => {
                            Keyboard.dismiss();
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
                              Keyboard.dismiss();
                              setError("");
                              setSilentDelete(true);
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
                                  onPress={() => {
                                    Keyboard.dismiss();
                                    setConfirmRestrict(false);
                                  }}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  compact
                                  mode="contained"
                                  disabled={busy}
                                  buttonColor={colors.error}
                                  textColor={colors.onError}
                                  onPress={() => {
                                    Keyboard.dismiss();
                                    void applyRestrictMessaging(true);
                                  }}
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
                      Keyboard.dismiss();
                      setConfirmDelete(null);
                      setSilentDelete(true);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    textColor={colors.error}
                    disabled={busy}
                    onPress={() => {
                      Keyboard.dismiss();
                      void run(async () => {
                        await deleteGroupRole(
                          chatId,
                          confirmDelete.id,
                          token,
                          silentDelete,
                        );
                        setConfirmDelete(null);
                        setSilentDelete(true);
                        setEditing(null);
                      });
                    }}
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
  triggerWrapper: {
    paddingHorizontal: 12,
    paddingTop: 22,
    paddingBottom: 22,
  },
  dialog: { width: "92%", maxWidth: 520, alignSelf: "center" },
  scrollContent: { paddingVertical: 12, gap: 10 },
  roleRow: { paddingHorizontal: 4, borderRadius: 10 },
  dotWrapper: { justifyContent: "center", marginLeft: 10 },
  form: { gap: 12 },
  colorSection: { gap: 8 },
  colorHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  colorSwatch: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
  },
  legacyChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  legacySwatch: { width: 14, height: 14, borderRadius: 7 },
  colorHint: { paddingHorizontal: 4 },
  permissionsSection: { gap: 2 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 16,
    minHeight: 40,
  },
  switchLabel: { flex: 1, fontSize: 12 },
  switchHint: { paddingHorizontal: 16, paddingBottom: 4 },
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
