import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";

export default function ChatComposer({
  styles,
  theme,
  text,
  setText,
  replyMessage,
  currentUserId,
  onClearReply,
  editingMessage,
  onCancelEdit,
  selectedAttachment,
  onRemoveAttachment,
  attachmentMenuVisible,
  onToggleAttachmentMenu,
  onSend,
  sending,
  uploading,
}) {
  const busy = sending || uploading;

  return (
    <View style={styles.composerContainer}>
      {editingMessage && (
        <View style={styles.replyBar}>
          <View style={styles.replyIndicator} />

          <View style={styles.replyContent}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Ionicons
                name="pencil"
                size={13}
                color={theme.colors.primary}
              />
              <Text style={styles.replyTitle}>Editing message</Text>
            </View>

            <Text numberOfLines={1} style={styles.replyText}>
              {editingMessage.content || "Message"}
            </Text>
          </View>

          <Pressable onPress={onCancelEdit} style={styles.closeReplyButton}>
            <Ionicons
              name="close-circle"
              size={27}
              color={theme.colors.onSurfaceVariant}
            />
          </Pressable>
        </View>
      )}

      {!editingMessage && replyMessage && (
        <View style={styles.replyBar}>
          <View style={styles.replyIndicator} />

          <View style={styles.replyContent}>
            <Text style={styles.replyTitle}>
              {String(replyMessage.sender_id) === String(currentUserId)
                ? "You"
                : replyMessage.sender_name || "User"}
            </Text>

            <Text numberOfLines={1} style={styles.replyText}>
              {replyMessage.content ||
                (replyMessage.message_type === "IMAGE"
                  ? "Photo"
                  : replyMessage.message_type === "VIDEO"
                    ? "Video"
                    : "Attachment")}
            </Text>
          </View>

          <Pressable onPress={onClearReply} style={styles.closeReplyButton}>
            <Ionicons
              name="close-circle"
              size={27}
              color={theme.colors.onSurfaceVariant}
            />
          </Pressable>
        </View>
      )}

      {!editingMessage && selectedAttachment && (
        <View style={styles.attachmentPreview}>
          {selectedAttachment.kind === "image" ? (
            <Image
              source={{ uri: selectedAttachment.uri }}
              style={styles.attachmentPreviewImage}
              resizeMode="cover"
            />
          ) : (
            <Ionicons
              name={
                selectedAttachment.kind === "video"
                  ? "videocam-outline"
                  : "document-outline"
              }
              size={30}
              color={theme.colors.primary}
            />
          )}

          <View style={styles.attachmentPreviewInfo}>
            <Text numberOfLines={1} style={styles.attachmentPreviewName}>
              {selectedAttachment.name}
            </Text>

            <Text style={styles.attachmentPreviewType}>
              {selectedAttachment.kind === "image"
                ? "Image"
                : selectedAttachment.kind === "video"
                  ? "Video"
                  : "Document"}
            </Text>
          </View>

          <Pressable
            onPress={onRemoveAttachment}
            style={styles.removeAttachmentButton}
            disabled={uploading}
          >
            <Ionicons
              name="close-circle"
              size={25}
              color={theme.colors.onSurfaceVariant}
            />
          </Pressable>
        </View>
      )}

      <View style={styles.inputContainer}>
        {!editingMessage && (
          <Pressable style={styles.addButton} onPress={onToggleAttachmentMenu}>
            <Ionicons
              name={attachmentMenuVisible ? "close" : "add"}
              size={27}
              color={theme.colors.primary}
            />
          </Pressable>
        )}

        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={editingMessage ? "Edit message" : "Message"}
          placeholderTextColor={theme.colors.onSurfaceVariant}
          multiline
          textAlignVertical="center"
          style={styles.textInput}
        />

        {!editingMessage && text.trim().length === 0 && !selectedAttachment ? (
          <>
            <Pressable
              style={styles.inputIcon}
              onPress={() =>
                Alert.alert("Camera", "Camera will be added later.")
              }
            >
              <Ionicons
                name="camera-outline"
                size={27}
                color={theme.colors.primary}
              />
            </Pressable>

            <Pressable
              style={styles.inputIcon}
              onPress={() =>
                Alert.alert("Voice", "Voice recording will be added later.")
              }
            >
              <Ionicons
                name="mic-outline"
                size={27}
                color={theme.colors.primary}
              />
            </Pressable>
          </>
        ) : (
          <Pressable
            style={[
              styles.sendButton,
              sending && styles.sendButtonDisabled,
            ]}
            onPress={onSend}
            disabled={busy || (editingMessage && text.trim().length === 0)}
          >
            {busy ? (
              <ActivityIndicator
                size="small"
                color={theme.colors.onPrimary}
              />
            ) : (
              <Ionicons
                name={editingMessage ? "checkmark" : "send"}
                size={22}
                color={theme.colors.onPrimary}
              />
            )}
          </Pressable>
        )}
      </View>
    </View>
  );
}