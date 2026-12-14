import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  formatAudioDuration,
  useVoiceRecorder,
} from "../../hooks/useVoiceRecorder";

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
  onTakePhoto,
  onRecordVideo,
  onSend,
  onSendVoiceMessage,
  sending,
  uploading,
}) {
  const [cameraOptionsVisible, setCameraOptionsVisible] = useState(false);

  const {
    isRecording,
    isPreparing,
    durationSeconds,
    startRecording,
    cancelRecording,
    stopAndGetRecording,
  } = useVoiceRecorder();

  const busy = sending || uploading;

  const handleStopAndSendVoice = async () => {
    if (busy) return;
    const audioAttachment = await stopAndGetRecording();
    if (audioAttachment) {
      await onSendVoiceMessage?.(audioAttachment);
    }
  };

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
                    : replyMessage.message_type === "AUDIO"
                      ? "Voice message"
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
                ? "Image • Add a caption below"
                : selectedAttachment.kind === "video"
                  ? "Video • Add a caption below"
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

      {cameraOptionsVisible && !isRecording && (
        <View style={styles.cameraQuickMenu}>
          <Pressable
            style={styles.attachmentOption}
            onPress={() => {
              setCameraOptionsVisible(false);
              onTakePhoto?.();
            }}
          >
            <View style={styles.cameraIconContainer}>
              <Ionicons name="camera-outline" size={20} color="#FFFFFF" />
            </View>
            <Text style={styles.attachmentOptionText}>Picture</Text>
          </Pressable>

          <Pressable
            style={styles.attachmentOption}
            onPress={() => {
              setCameraOptionsVisible(false);
              onRecordVideo?.();
            }}
          >
            <View style={styles.videoCaptureIconContainer}>
              <Ionicons name="videocam-outline" size={20} color="#FFFFFF" />
            </View>
            <Text style={styles.attachmentOptionText}>Video</Text>
          </Pressable>
        </View>
      )}

      {isRecording ? (
        <View style={styles.recordingContainer}>
          <Pressable
            style={styles.cancelRecordingButton}
            onPress={cancelRecording}
            disabled={busy}
          >
            <Ionicons name="trash-outline" size={24} color="#EF4444" />
          </Pressable>

          <View style={styles.recordingStatusBox}>
            <View style={styles.recordingDot} />
            <Text style={styles.recordingTimerText}>
              {formatAudioDuration(durationSeconds)}
            </Text>
            <Text
              numberOfLines={1}
              style={styles.recordingHintText}
            >
              Recording voice...
            </Text>
          </View>

          <Pressable
            style={[styles.sendButton, busy && styles.sendButtonDisabled]}
            onPress={handleStopAndSendVoice}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator size="small" color={theme.colors.onPrimary} />
            ) : (
              <Ionicons
                name="send"
                size={21}
                color={theme.colors.onPrimary}
              />
            )}
          </Pressable>
        </View>
      ) : (
        <View style={styles.inputContainer}>
          {!editingMessage && (
            <Pressable
              style={styles.addButton}
              onPress={() => {
                setCameraOptionsVisible(false);
                onToggleAttachmentMenu();
              }}
            >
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
            placeholder={
              editingMessage
                ? "Edit message"
                : selectedAttachment
                  ? "Add a caption..."
                  : "Message"
            }
            placeholderTextColor={theme.colors.onSurfaceVariant}
            multiline
            textAlignVertical="center"
            style={styles.textInput}
          />

          {!editingMessage &&
          text.trim().length === 0 &&
          !selectedAttachment ? (
            <>
              <Pressable
                style={styles.inputIcon}
                disabled={busy}
                onPress={() => {
                  if (attachmentMenuVisible) onToggleAttachmentMenu();
                  setCameraOptionsVisible((prev) => !prev);
                }}
              >
                <Ionicons
                  name={cameraOptionsVisible ? "close-circle-outline" : "camera-outline"}
                  size={27}
                  color={theme.colors.primary}
                />
              </Pressable>

              <Pressable
                style={styles.inputIcon}
                disabled={busy || isPreparing}
                onPress={() => {
                  setCameraOptionsVisible(false);
                  if (attachmentMenuVisible) onToggleAttachmentMenu();
                  startRecording();
                }}
              >
                {uploading ? (
                  <ActivityIndicator size="small" color={theme.colors.primary} />
                ) : (
                  <Ionicons
                    name="mic-outline"
                    size={27}
                    color={theme.colors.primary}
                  />
                )}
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
      )}
    </View>
  );
}