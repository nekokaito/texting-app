import { useEffect, useState } from "react";
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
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
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const { height: windowHeight } = useWindowDimensions();
  const descriptionChanged = description.trim() !== initialDescription.trim();

  // dismiss any open keyboard when the dialog mounts or unmounts
  useEffect(() => {
    Keyboard.dismiss();
    return () => Keyboard.dismiss();
  }, []);

  // track the iOS keyboard so the dialog lifts above it; Android resizes natively
  useEffect(() => {
    if (Platform.OS !== "ios") return undefined;
    const onShow = Keyboard.addListener("keyboardWillShow", (event) =>
      setKeyboardHeight(event.endCoordinates?.height ?? 0),
    );
    const onHide = Keyboard.addListener("keyboardWillHide", () =>
      setKeyboardHeight(0),
    );
    const onDidHide = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardHeight(0),
    );
    return () => {
      onShow.remove();
      onHide.remove();
      onDidHide.remove();
    };
  }, []);

  const handleClose = () => {
    Keyboard.dismiss();
    onClose();
  };

  const save = async () => {
    Keyboard.dismiss();
    setSaving(true);
    setError("");
    try {
      const fields = await updateGroupProfile(chat.CHAT_ID, token, {
        description: description.trim(),
      });
      onSave(fields);
      handleClose();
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
        onDismiss={handleClose}
        style={[
          styles.dialog,
          Platform.OS === "ios" && keyboardHeight > 0
            ? { marginBottom: keyboardHeight }
            : null,
        ]}
      >
        <Dialog.Title style={styles.title}>Edit group description</Dialog.Title>
        <Dialog.ScrollArea
          style={
            keyboardHeight > 0
              ? { maxHeight: Math.max(180, windowHeight - keyboardHeight - 140) }
              : undefined
          }
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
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
              <Text
                accessibilityRole="alert"
                style={[styles.error, { color: colors.error }]}
              >
                {error}
              </Text>
            )}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={handleClose} disabled={saving}>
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
  title: { fontSize: 19, fontWeight: "600" },
  content: { gap: 14, paddingVertical: 14 },
  description: { minHeight: 96, maxHeight: 156 },
  error: { fontSize: 13, lineHeight: 18 },
});
