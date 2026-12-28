import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import {
  ActivityIndicator,
  Button,
  Checkbox,
  Dialog,
  List,
  Portal,
  Text,
} from "react-native-paper";
import { requestGroupRoles } from "../../services/chatService";

// role dot component
export function RoleDot({ color }) {
  return (
    <View
      style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }}
    />
  );
}

// vertical scrollable role picker supporting both single-select and multi-select
export function RoleOptions({
  roles,
  value,
  onChange,
  emptyLabel = "Everyone",
  multiSelect = false,
  disabled,
  maxHeight = 240,
}) {
  const selectedIds = multiSelect
    ? Array.isArray(value)
      ? value
      : []
    : [];

  const toggleRole = (roleId) => {
    if (!multiSelect) {
      onChange(roleId);
      return;
    }
    const next = selectedIds.includes(roleId)
      ? selectedIds.filter((id) => id !== roleId)
      : [...selectedIds, roleId];
    onChange(next);
  };

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
      style={{ maxHeight }}
      contentContainerStyle={styles.optionsList}
    >
      {emptyLabel != null && (
        <List.Item
          title={emptyLabel}
          onPress={() => onChange(multiSelect ? [] : null)}
          disabled={disabled}
          style={styles.optionRow}
          right={() =>
            multiSelect ? (
              <Checkbox
                status={selectedIds.length === 0 ? "checked" : "unchecked"}
                onPress={() => onChange([])}
                disabled={disabled}
              />
            ) : (
              <Checkbox
                status={value == null ? "checked" : "unchecked"}
                onPress={() => onChange(null)}
                disabled={disabled}
              />
            )
          }
        />
      )}
      {roles.map((role) => {
        const isSelected = multiSelect
          ? selectedIds.includes(role.id)
          : value === role.id;
        return (
          <List.Item
            key={role.id}
            title={role.name}
            onPress={() => toggleRole(role.id)}
            disabled={disabled}
            style={styles.optionRow}
            left={() => (
              <View style={styles.dotContainer}>
                <RoleDot color={role.color} />
              </View>
            )}
            right={() => (
              <Checkbox
                status={isSelected ? "checked" : "unchecked"}
                onPress={() => toggleRole(role.id)}
                disabled={disabled}
              />
            )}
          />
        );
      })}
    </ScrollView>
  );
}

// loads and updates the group’s roles
function useGroupRoles(chatId, token, enabled) {
  const [state, setState] = useState(null);
  useFocusEffect(
    useCallback(() => {
      if (!enabled || !chatId || !token) return;
      let canceled = false;
      requestGroupRoles(chatId, token).then(
        ({ roles }) => {
          if (!canceled) setState({ chatId, token, roles });
        },
        (error) => {
          if (!canceled) setState({ chatId, token, error: error.message });
        },
      );
      return () => {
        canceled = true;
      };
    }, [enabled, chatId, token]),
  );

  return enabled && state?.chatId === chatId && state?.token === token
    ? state
    : null;
}

// group audience dialog component
export function GroupAudienceDialog({
  chatId,
  token,
  selectedRole,
  reply,
  onSelect,
  onClose,
}) {
  const state = useGroupRoles(chatId, token, true);
  const defaultAudience = reply ? "Original audience" : "Everyone";

  return (
    <Portal>
      <Dialog
        visible
        onDismiss={onClose}
        style={{ width: "90%", maxWidth: 480, alignSelf: "center" }}
      >
        <Dialog.Title>Custom send</Dialog.Title>
        <Dialog.ScrollArea>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: 360 }}
          >
            <List.Item
              title={defaultAudience}
              onPress={() => onSelect(null)}
              accessibilityRole="button"
              accessibilityState={{ selected: !selectedRole }}
            />
            {!state && <ActivityIndicator style={{ padding: 16 }} />}
            {state?.error && (
              <Text accessibilityRole="alert">{state.error}</Text>
            )}
            {state?.roles?.length === 0 && (
              <Text style={{ padding: 16 }}>
                This group has no custom roles yet.
              </Text>
            )}
            {state?.roles?.map((role) => (
              <List.Item
                key={role.id}
                title={role.name}
                left={() => (
                  <View style={{ justifyContent: "center", marginLeft: 16 }}>
                    <RoleDot color={role.color} />
                  </View>
                )}
                onPress={() => onSelect(role)}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedRole?.id === role.id }}
              />
            ))}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onClose}>Cancel</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

// lets group admins choose a role audience (or multi-select roles)
export default function GroupRolePicker({
  chatId,
  token,
  enabled = true,
  value,
  onChange,
  emptyLabel,
  multiSelect = false,
}) {
  const state = useGroupRoles(chatId, token, enabled);
  if (!state) return null;
  if (state.error) return <Text accessibilityRole="alert">{state.error}</Text>;
  if (!state.roles.length && (multiSelect ? !value?.length : value == null)) {
    return null;
  }
  return (
    <View style={{ paddingHorizontal: 10 }}>
      <Text variant="labelSmall">{multiSelect ? "Roles" : "Send to"}</Text>
      <RoleOptions
        roles={state.roles}
        value={value}
        onChange={onChange}
        emptyLabel={emptyLabel}
        multiSelect={multiSelect}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  optionsList: { paddingVertical: 4 },
  optionRow: { paddingHorizontal: 4, minHeight: 44 },
  dotContainer: { justifyContent: "center", marginLeft: 8 },
});
