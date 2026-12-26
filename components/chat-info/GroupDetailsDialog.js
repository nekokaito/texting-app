import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import {
  Button,
  Dialog,
  Portal,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import { updateGroupProfile } from "../../services/chatService";

// group details dialog component
export default function GroupDetailsDialog({ chat, token, onSave, onClose }) {
  const { colors } = useTheme();
  const initialDescription = chat.GROUP_DESCRIPTION || "";
  const [description, setDescription] = useState(initialDescription);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const descriptionChanged = description.trim() !== initialDescription.trim();

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const fields = await updateGroupProfile(chat.CHAT_ID, token, {
        description: description.trim(),
      });
      onSave(fields);
      onClose();
    } catch (err) {
      setError(err.message || "Unable to save the group description.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Portal>
      <Dialog
        visible
        dismissable={!saving}
        onDismiss={onClose}
        style={styles.dialog}
      >
        <Dialog.Title>Edit group description</Dialog.Title>
        <Dialog.ScrollArea>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            <TextInput
              mode="outlined"
              label="Description"
              accessibilityLabel="Group description"
              multiline
              maxLength={500}
              value={description}
              onChangeText={setDescription}
              disabled={saving}
              style={styles.description}
            />
            {!!error && (
              <Text accessibilityRole="alert" style={{ color: colors.error }}>
                {error}
              </Text>
            )}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onPress={save}
            loading={saving}
            disabled={saving || !descriptionChanged}
          >
            Save
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  dialog: { width: "90%", maxWidth: 460, alignSelf: "center" },
  content: { gap: 12, paddingVertical: 12 },
  description: { minHeight: 90, maxHeight: 150 },
});
