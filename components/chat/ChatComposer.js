import { releaseAttachment } from "../../services/attachmentService";
import {
  Camera,
  Check,
  CircleX,
  FileText,
  Lock,
  Mic,
  Pencil,
  Plus,
  Send,
  Trash2,
  Video,
  X,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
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
import { getMessageDisplayContent } from "../../utils/messageUtils";
import {
  completeMention,
  getActiveMention,
} from "../../utils/groupMentions.mjs";
import MentionSuggestions from "./MentionSuggestions";

// chat composer component
export default function ChatComposer({
  styles,
  theme,
  text,
  setText,
  mentionChatId,
  token,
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
  mediaDisabled,
  mediaError,
  onClearMediaError,
  canCancelUpload,
  onCancelUpload,
  readOnlyMessage = null,
}) {
  const [cameraOptionsVisible, setCameraOptionsVisible] = useState(false);
  const inputRef = useRef(null);
  const [inputFocused, setInputFocused] = useState(false);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [forcedSelection, setForcedSelection] = useState(null);
  const [acceptedMention, setAcceptedMention] = useState(null);

  const {
    isRecording,
    isPreparing,
    durationSeconds,
    startRecording,
    cancelRecording,
    stopAndGetRecording,
  } = useVoiceRecorder();

  useEffect(() => {
    if (!readOnlyMessage) return;
    setCameraOptionsVisible(false);
    if (isRecording) {
      void cancelRecording();
    }
  }, [readOnlyMessage, isRecording, cancelRecording]);

  if (readOnlyMessage) {
    return (
      <View
        accessibilityRole="text"
        style={[
          styles.composerContainer,
          {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            paddingHorizontal: 16,
            paddingVertical: 14,
            borderTopWidth: 0.5,
            borderTopColor: theme.colors.outlineVariant,
            backgroundColor: theme.colors.surface,
          },
        ]}
      >
        <Lock size={16} color={theme.colors.onSurfaceVariant} />
        <Text
          style={{
            fontSize: 14,
            color: theme.colors.onSurfaceVariant,
            flexShrink: 1,
            textAlign: "center",
          }}
        >
          {readOnlyMessage}
        </Text>
      </View>
    );
  }

  const busy = sending || mediaDisabled;
  const mentionQuery =
    mentionChatId && token && inputFocused && !isRecording && !busy
      ? getActiveMention(text, selection)
      : null;
  const activeMention =
    acceptedMention?.text === text &&
    acceptedMention.start === mentionQuery?.start
      ? null
      : mentionQuery;
  const insertMention = (value) => {
    const completed = completeMention(text, activeMention, value);
    const nextSelection = { start: completed.caret, end: completed.caret };
    setAcceptedMention({ text: completed.text, start: activeMention.start });
    setSelection(nextSelection);
    setForcedSelection(nextSelection);
    setText(completed.text);
    inputRef.current?.focus();
  };
  const AttachmentIcon = attachmentMenuVisible ? X : Plus;
  const CameraIcon = cameraOptionsVisible ? CircleX : Camera;
  const SendIcon = editingMessage ? Check : Send;
  const AttachmentPreviewIcon =
    selectedAttachment?.kind === "video" ? Video : FileText;

  // finishes the recording and sends it as a voice message
  const handleStopAndSendVoice = async () => {
    if (busy) return;
    const audioAttachment = await stopAndGetRecording();
    if (audioAttachment) {
      try {
        await onSendVoiceMessage?.(audioAttachment);
      } finally {
        releaseAttachment(audioAttachment);
      }
    }
  };

  return (
    <View style={styles.composerContainer}>
      {editingMessage && (
        <View style={styles.replyBar}>
          <View style={styles.replyIndicator} />

          <View style={styles.replyContent}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
            >
              <Pencil size={13} color={theme.colors.primary} />
              <Text style={styles.replyTitle}>Editing message</Text>
            </View>

            <Text numberOfLines={1} style={styles.replyText}>
              {editingMessage.content || "Message"}
            </Text>
          </View>

          <Pressable onPress={onCancelEdit} style={styles.closeReplyButton}>
            <CircleX size={27} color={theme.colors.onSurfaceVariant} />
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
              {getMessageDisplayContent(replyMessage) ||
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
            <CircleX size={27} color={theme.colors.onSurfaceVariant} />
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
            <AttachmentPreviewIcon size={30} color={theme.colors.primary} />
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
            accessibilityLabel="Remove attachment"
            onPress={onRemoveAttachment}
            style={styles.removeAttachmentButton}
            disabled={uploading}
          >
            <CircleX size={25} color={theme.colors.onSurfaceVariant} />
          </Pressable>
        </View>
      )}

      {!!mediaError && (
        <View style={styles.attachmentPreview}>
          <Text
            accessibilityRole="alert"
            style={[
              styles.attachmentPreviewInfo,
              { color: theme.colors.error },
            ]}
          >
            {mediaError}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss attachment error"
            onPress={onClearMediaError}
            hitSlop={8}
          >
            <CircleX size={20} color={theme.colors.onSurfaceVariant} />
          </Pressable>
        </View>
      )}

      {uploading && (
        <View style={styles.attachmentPreview}>
          <ActivityIndicator size="small" color={theme.colors.primary} />
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.attachmentPreviewInfo, styles.attachmentPreviewName]}
          >
            {canCancelUpload ? "Uploading attachment…" : "Sending attachment…"}
          </Text>
          {canCancelUpload && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel upload"
              onPress={onCancelUpload}
              hitSlop={8}
            >
              <CircleX size={24} color={theme.colors.onSurfaceVariant} />
            </Pressable>
          )}
        </View>
      )}

      {cameraOptionsVisible && !isRecording && !mediaDisabled && (
        <View style={styles.cameraQuickMenu}>
          <Pressable
            style={styles.attachmentOption}
            onPress={() => {
              setCameraOptionsVisible(false);
              onTakePhoto?.();
            }}
          >
            <View style={styles.cameraIconContainer}>
              <Camera size={20} color="#FFFFFF" />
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
              <Video size={20} color="#FFFFFF" />
            </View>
            <Text style={styles.attachmentOptionText}>Video</Text>
          </Pressable>
        </View>
      )}

      {activeMention && (
        <MentionSuggestions
          key={mentionChatId}
          chatId={mentionChatId}
          token={token}
          query={activeMention.query}
          currentUserId={currentUserId}
          theme={theme}
          onSelect={insertMention}
        />
      )}

      {isRecording ? (
        <View style={[styles.composerBar, styles.recordingContainer]}>
          <Pressable
            style={styles.cancelRecordingButton}
            accessibilityLabel="Cancel recording"
            onPress={cancelRecording}
            disabled={busy}
          >
            <Trash2 size={24} color="#EF4444" />
          </Pressable>

          <View style={styles.recordingStatusBox}>
            <View style={styles.recordingDot} />
            <Text style={styles.recordingTimerText}>
              {formatAudioDuration(durationSeconds)}
            </Text>
            <Text numberOfLines={1} style={styles.recordingHintText}>
              Recording voice...
            </Text>
          </View>

          <Pressable
            style={[styles.sendButton, busy && styles.sendButtonDisabled]}
            accessibilityLabel="Send voice message"
            onPress={handleStopAndSendVoice}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator size="small" color={theme.colors.onPrimary} />
            ) : (
              <Send size={21} color={theme.colors.onPrimary} />
            )}
          </Pressable>
        </View>
      ) : (
        <View style={styles.composerBar}>
          {!editingMessage && (
            <Pressable
              style={styles.inputIcon}
              accessibilityRole="button"
              accessibilityLabel={
                attachmentMenuVisible ? "Close attachments" : "Add attachment"
              }
              disabled={mediaDisabled}
              onPress={() => {
                setCameraOptionsVisible(false);
                onToggleAttachmentMenu();
              }}
            >
              <AttachmentIcon size={22} color={theme.colors.primary} />
            </Pressable>
          )}

          <TextInput
            ref={inputRef}
            value={text}
            onChangeText={(value) => {
              setAcceptedMention(null);
              setForcedSelection(null);
              setText(value);
            }}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            selection={forcedSelection || undefined}
            onSelectionChange={({ nativeEvent }) => {
              setSelection(nativeEvent.selection);
              if (
                forcedSelection?.start === nativeEvent.selection.start &&
                forcedSelection?.end === nativeEvent.selection.end
              ) {
                setForcedSelection(null);
              }
            }}
            placeholder={
              editingMessage
                ? "Edit message"
                : selectedAttachment && !uploading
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
          (!selectedAttachment || uploading) ? (
            <>
              <Pressable
                style={styles.inputIcon}
                accessibilityRole="button"
                accessibilityLabel={
                  cameraOptionsVisible
                    ? "Close camera options"
                    : "Camera options"
                }
                disabled={busy}
                onPress={() => {
                  if (attachmentMenuVisible) onToggleAttachmentMenu();
                  setCameraOptionsVisible((prev) => !prev);
                }}
              >
                <CameraIcon size={22} color={theme.colors.primary} />
              </Pressable>

              <Pressable
                style={styles.inputIcon}
                accessibilityRole="button"
                accessibilityLabel="Record voice message"
                disabled={busy || isPreparing}
                onPress={() => {
                  setCameraOptionsVisible(false);
                  if (attachmentMenuVisible) onToggleAttachmentMenu();
                  startRecording();
                }}
              >
                <Mic size={22} color={theme.colors.primary} />
              </Pressable>
            </>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={editingMessage ? "Save edit" : "Send message"}
              style={[styles.sendButton, sending && styles.sendButtonDisabled]}
              onPress={onSend}
              disabled={
                sending ||
                (selectedAttachment &&
                  !uploading &&
                  !editingMessage &&
                  mediaDisabled) ||
                (editingMessage && text.trim().length === 0)
              }
            >
              {sending ? (
                <ActivityIndicator
                  size="small"
                  color={theme.colors.onPrimary}
                />
              ) : (
                <SendIcon size={22} color={theme.colors.onPrimary} />
              )}
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}
