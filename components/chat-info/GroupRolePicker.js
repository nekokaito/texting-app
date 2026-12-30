import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Keyboard, ScrollView, StyleSheet, View } from "react-native";
import {
  ActivityIndicator,
  Button,
  Checkbox,
  Dialog,
  List,
  Portal,
  Text,
  useTheme,
} from "react-native-paper";
import { requestGroupRoles } from "../../services/chatService";
import {
  getNoCustomRoleBorderColor,
  getNoCustomRoleColor,
} from "./RoleColorPalette";

// role dot component
export function RoleDot({ color, bordered = false }) {
  return (
    <View
      style={[
        { width: 12, height: 12, borderRadius: 6, backgroundColor: color },
        bordered && {
          borderWidth: 1.5,
          borderColor: getNoCustomRoleBorderColor(true),
        },
      ]}
    />
  );
}

// single-select radio ring indicator (visual only; row handles press)
function RadioIndicator({ selected, disabled, colors }) {
  return (
    <View
      pointerEvents="none"
      style={[
        styles.radioOuter,
        {
          borderColor: selected ? colors.primary : colors.outline,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      {selected && (
        <View style={[styles.radioInner, { backgroundColor: colors.primary }]} />
      )}
    </View>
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
  const { colors, dark } = useTheme();
  const selectedIds = multiSelect
    ? Array.isArray(value)
      ? value
      : []
    : [];
  const isEmptyNoCustomRole = /^no custom role/i.test(
    String(emptyLabel ?? "").trim(),
  );

  const toggleRole = (roleId) => {
    Keyboard.dismiss();
    if (!multiSelect) {
      onChange(roleId);
      return;
    }
    const next = selectedIds.includes(roleId)
      ? selectedIds.filter((id) => id !== roleId)
      : [...selectedIds, roleId];
    onChange(next);
  };

  const selectEmpty = () => {
    Keyboard.dismiss();
    onChange(multiSelect ? [] : null);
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
          onPress={selectEmpty}
          disabled={disabled}
          style={styles.optionRow}
          left={
            isEmptyNoCustomRole
              ? () => (
                  <View style={styles.dotContainer}>
                    <RoleDot
                      color={getNoCustomRoleColor(dark)}
                      bordered={dark}
                    />
                  </View>
                )
              : undefined
          }
          right={() =>
            multiSelect ? (
              <Checkbox
                status={selectedIds.length === 0 ? "checked" : "unchecked"}
                onPress={selectEmpty}
                disabled={disabled}
              />
            ) : (
              <RadioIndicator
                selected={value == null}
                disabled={disabled}
                colors={colors}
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
            right={() =>
              multiSelect ? (
                <Checkbox
                  status={isSelected ? "checked" : "unchecked"}
                  onPress={() => toggleRole(role.id)}
                  disabled={disabled}
                />
              ) : (
                <RadioIndicator
                  selected={isSelected}
                  disabled={disabled}
                  colors={colors}
                />
              )
            }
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
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
    alignSelf: "center",
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});
