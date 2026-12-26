import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ScrollView, View } from "react-native";
import {
  ActivityIndicator,
  Button,
  Chip,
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

// role options component
export function RoleOptions({
  roles,
  value,
  onChange,
  emptyLabel = "Everyone",
  disabled,
}) {
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="handled">
      <View
        style={{
          flexDirection: "row",
          gap: 8,
          alignItems: "center",
          paddingVertical: 5,
        }}
      >
        <Chip
          compact
          selected={value == null}
          onPress={() => onChange(null)}
          disabled={disabled}
        >
          {emptyLabel}
        </Chip>
        {roles.map((role) => (
          <Chip
            compact
            key={role.id}
            selected={value === role.id}
            onPress={() => onChange(role.id)}
            disabled={disabled}
            showSelectedOverlay
            showSelectedCheck={false}
            icon={() => <RoleDot color={role.color} />}
          >
            {role.name}
          </Chip>
        ))}
      </View>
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

// lets group admins choose a member role
export default function GroupRolePicker({
  chatId,
  token,
  enabled = true,
  value,
  onChange,
  emptyLabel,
}) {
  const state = useGroupRoles(chatId, token, enabled);
  if (!state) return null;
  if (state.error) return <Text accessibilityRole="alert">{state.error}</Text>;
  if (!state.roles.length && value == null) return null;
  return (
    <View style={{ paddingHorizontal: 10 }}>
      <Text variant="labelSmall">Send to</Text>
      <RoleOptions
        roles={state.roles}
        value={value}
        onChange={onChange}
        emptyLabel={emptyLabel}
      />
    </View>
  );
}
