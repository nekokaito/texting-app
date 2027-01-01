import AnchoredMenu from "../AnchoredMenu";
import { SafeAreaView } from "react-native-safe-area-context";
import { fetchWithDatabaseRetry } from "../../utils/databaseRetry";
import AppIcon from "../AppIcon";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Button } from "react-native-paper";

import { API_URL } from "../../constants/API";
import { REACTION_OPTIONS, getMyReaction } from "../../constants/reactions";
import { getCachedChats } from "../../services/chatCacheService";
import { getMessageDisplayContent } from "../../utils/messageUtils";

// gets message preview text
function getMessagePreviewText(message) {
  if (!message) return "";
  const isDeleted =
    message.is_deleted === true ||
    message.IS_DELETED === "Y" ||
    message.deleted_for_all === true ||
    message.DELETED_FOR_ALL === "Y";

  if (isDeleted) {
    return "This message was deleted";
  }

  const content = getMessageDisplayContent(message).trim();
  if (content) return content;

  const type = String(message.message_type || "").toUpperCase();
  if (type === "IMAGE") return "Photo";
  if (type === "VIDEO") return "Video";
  if (type === "DOCUMENT") {
    const fileName =
      message.attachments?.[0]?.FILE_NAME || message.attachments?.[0]?.fileName;
    return fileName ? `Document: ${fileName}` : "Document";
  }
  return "Message";
}

// gets chat title
function getChatTitle(chat) {
  if (!chat) return "Chat";
  if (chat.CHAT_TYPE === "GROUP") {
    return chat.TITLE || "Group Chat";
  }
  return (
    chat.DISPLAY_NAME ||
    chat.OTHER_FULL_NAME ||
    chat.OTHER_USERNAME ||
    "Direct Chat"
  );
}

// shows available actions for the selected message
export default function MessageActionsModal({
  visible,
  anchor,
  message,
  currentUserId,
  token,
  theme,
  onClose,
  onReply,
  onEdit,
  onToggleStar,
  onForwardToChats,
  onDelete,
  onReact,
}) {
  const { colors } = theme;

  const [forwardMode, setForwardMode] = useState(false);
  const [deleteConfirmMode, setDeleteConfirmMode] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [chats, setChats] = useState(() => getCachedChats() || []);
  const [loadingChats, setLoadingChats] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedChatIds, setSelectedChatIds] = useState([]);
  const [forwarding, setForwarding] = useState(false);

  useEffect(() => {
    if (!visible || !forwardMode || !token) return;

    let cancelled = false;
    const loadChats = async () => {
      try {
        setLoadingChats(true);
        const res = await fetchWithDatabaseRetry(
          `${API_URL}/api/chats?limit=50&offset=0`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json",
            },
          },
        );
        const data = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && Array.isArray(data.chats)) {
          setChats(data.chats);
        }
      } catch {
        // Fallback to cached chats already loaded
      } finally {
        if (!cancelled) setLoadingChats(false);
      }
    };

    loadChats();
    return () => {
      cancelled = true;
    };
  }, [visible, forwardMode, token]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter((c) => getChatTitle(c).toLowerCase().includes(q));
  }, [chats, searchQuery]);

  if (!visible || !message) return null;

  const isMine =
    currentUserId != null &&
    String(message.sender_id) === String(currentUserId);

  const isDeleted =
    message.is_deleted === true ||
    message.IS_DELETED === "Y" ||
    message.deleted_for_all === true ||
    message.DELETED_FOR_ALL === "Y";

  const isAnnouncement =
    String(message.message_type || "").toUpperCase() === "ANNOUNCEMENT" ||
    /^📢\s*NOTICE:/i.test(String(message.content || "")) ||
    /^📝\s*(?:ASSIGNMENT|TASK):/i.test(String(message.content || ""));

  const canEdit = isMine && !isAnnouncement && !isDeleted;
  const canDeleteForEveryone = isMine && !isDeleted;
  const isStarred = Boolean(message.is_starred);
  const previewText = getMessagePreviewText(message);
  const myReaction = getMyReaction(message.reaction_details, currentUserId);
  const isBusy = forwarding || deleting;

  const toggleChatSelection = (targetId) => {
    const key = String(targetId);
    setSelectedChatIds((prev) =>
      prev.includes(key) ? prev.filter((id) => id !== key) : [...prev, key],
    );
  };

  const handleConfirmForward = async () => {
    if (selectedChatIds.length === 0 || forwarding) return;
    try {
      setForwarding(true);
      const numericIds = selectedChatIds.map((id) => Number(id));
      await onForwardToChats?.(message, numericIds);
      onClose?.();
    } finally {
      setForwarding(false);
    }
  };

  const handleExecuteDelete = async (mode) => {
    if (deleting) return;
    try {
      setDeleting(true);
      await onDelete?.(message, mode);
      onClose?.();
    } finally {
      setDeleting(false);
    }
  };

  if (!forwardMode && !deleteConfirmMode) {
    return (
      <AnchoredMenu
        anchor={anchor}
        visible
        dimmed
        width={300}
        onDismiss={onClose}
        contentStyle={[
          styles.menuSheet,
          {
            backgroundColor: colors.surface,
            borderColor: colors.outlineVariant,
          },
        ]}
      >
        <>
          {!isDeleted && onReact && (
            <View
              style={[
                styles.reactionBar,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.outlineVariant,
                },
              ]}
            >
              {REACTION_OPTIONS.map((option) => {
                const active = myReaction === option.emoji;
                return (
                  <Pressable
                    key={option.key}
                    accessibilityRole="button"
                    accessibilityLabel={`React with ${option.label}`}
                    hitSlop={4}
                    onPress={() => {
                      onReact?.(message, option.emoji);
                      onClose?.();
                    }}
                    style={[
                      styles.reactionButton,
                      active && { backgroundColor: `${colors.primary}33` },
                    ]}
                  >
                    <Text style={styles.reactionEmoji}>{option.emoji}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* MESSAGE PREVIEW HEADER */}
          <View
            style={[
              styles.previewBox,
              {
                backgroundColor: colors.surfaceVariant,
                borderLeftColor: colors.primary,
              },
            ]}
          >
            <Text
              style={[styles.previewSender, { color: colors.primary }]}
              numberOfLines={1}
            >
              {isMine ? "You" : message.sender_name || "User"}
            </Text>
            <Text
              style={[styles.previewBody, { color: colors.onSurfaceVariant }]}
              numberOfLines={2}
            >
              {previewText}
            </Text>
          </View>

          {/* REPLY */}
          {!isDeleted && (
            <Pressable
              style={styles.actionRow}
              onPress={() => {
                onClose?.();
                onReply?.(message);
              }}
            >
              <AppIcon
                name="arrow-undo-outline"
                size={22}
                color={colors.onSurface}
              />
              <Text style={[styles.actionLabel, { color: colors.onSurface }]}>
                Reply
              </Text>
            </Pressable>
          )}

          {/* FORWARD */}
          {!isDeleted && (
            <Pressable
              style={styles.actionRow}
              onPress={() => setForwardMode(true)}
            >
              <AppIcon
                name="arrow-redo-outline"
                size={22}
                color={colors.onSurface}
              />
              <Text style={[styles.actionLabel, { color: colors.onSurface }]}>
                Forward
              </Text>
            </Pressable>
          )}

          {/* EDIT (OWN MESSAGES ONLY) */}
          {canEdit && (
            <Pressable
              style={styles.actionRow}
              onPress={() => {
                onClose?.();
                onEdit?.(message);
              }}
            >
              <AppIcon
                name="pencil-outline"
                size={22}
                color={colors.onSurface}
              />
              <Text style={[styles.actionLabel, { color: colors.onSurface }]}>
                Edit
              </Text>
            </Pressable>
          )}

          {/* STAR / UNSTAR */}
          {!isDeleted && (
            <Pressable
              style={styles.actionRow}
              onPress={() => {
                onClose?.();
                onToggleStar?.(message);
              }}
            >
              <AppIcon
                name={isStarred ? "star" : "star-outline"}
                size={22}
                color={isStarred ? "#F59E0B" : colors.onSurface}
              />
              <Text style={[styles.actionLabel, { color: colors.onSurface }]}>
                {isStarred ? "Unstar" : "Star"}
              </Text>
            </Pressable>
          )}

          {/* DELETE */}
          <Pressable
            style={styles.actionRow}
            onPress={() => setDeleteConfirmMode(true)}
          >
            <AppIcon name="trash-outline" size={22} color={colors.error} />
            <Text style={[styles.actionLabel, { color: colors.error }]}>
              Delete
            </Text>
          </Pressable>

        </>
      </AnchoredMenu>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => !isBusy && onClose?.()}
    >
      <SafeAreaView style={styles.modalArea}>
        <Pressable
          style={styles.backdrop}
          onPress={() => !isBusy && onClose?.()}
        >
          <Pressable
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.outlineVariant,
              },
            ]}
            onPress={() => {}}
          >
            {deleteConfirmMode ? (
              /* DELETE CONFIRMATION VIEW */
              <View>
                <View style={styles.forwardHeader}>
                  <Pressable
                    hitSlop={8}
                    disabled={deleting}
                    onPress={() => setDeleteConfirmMode(false)}
                  >
                    <AppIcon
                      name="arrow-back"
                      size={22}
                      color={colors.onSurface}
                    />
                  </Pressable>
                  <Text
                    style={[styles.forwardTitle, { color: colors.onSurface }]}
                  >
                    Delete Message?
                  </Text>
                  <View style={{ width: 22 }} />
                </View>

                <View
                  style={[
                    styles.previewBox,
                    {
                      backgroundColor: colors.surfaceVariant,
                      borderLeftColor: colors.error,
                    },
                  ]}
                >
                  <Text
                    style={[styles.previewSender, { color: colors.error }]}
                    numberOfLines={1}
                  >
                    {isMine ? "You" : message.sender_name || "User"}
                  </Text>
                  <Text
                    style={[
                      styles.previewBody,
                      { color: colors.onSurfaceVariant },
                    ]}
                    numberOfLines={2}
                  >
                    {previewText}
                  </Text>
                </View>

                {deleting ? (
                  <View style={styles.deletingBox}>
                    <ActivityIndicator size="small" color={colors.error} />
                    <Text
                      style={[
                        styles.deletingText,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Deleting message...
                    </Text>
                  </View>
                ) : (
                  <>
                    {canDeleteForEveryone && (
                      <Pressable
                        style={styles.deleteOptionRow}
                        onPress={() => handleExecuteDelete("everyone")}
                      >
                        <AppIcon
                          name="trash-outline"
                          size={22}
                          color={colors.error}
                        />
                        <View style={styles.deleteOptionTextCol}>
                          <Text
                            style={[
                              styles.actionLabel,
                              { color: colors.error },
                            ]}
                          >
                            Delete for everyone
                          </Text>
                          <Text
                            style={[
                              styles.deleteOptionSub,
                              { color: colors.onSurfaceVariant },
                            ]}
                          >
                            Remove for all participants & permanently delete
                            media
                          </Text>
                        </View>
                      </Pressable>
                    )}

                    <Pressable
                      style={styles.deleteOptionRow}
                      onPress={() => handleExecuteDelete("me")}
                    >
                      <AppIcon
                        name="eye-off-outline"
                        size={22}
                        color={colors.error}
                      />
                      <View style={styles.deleteOptionTextCol}>
                        <Text
                          style={[styles.actionLabel, { color: colors.error }]}
                        >
                          Delete for me
                        </Text>
                        <Text
                          style={[
                            styles.deleteOptionSub,
                            { color: colors.onSurfaceVariant },
                          ]}
                        >
                          Remove this message from your view only
                        </Text>
                      </View>
                    </Pressable>
                  </>
                )}

                <View
                  style={[
                    styles.divider,
                    { backgroundColor: colors.outlineVariant },
                  ]}
                />

                <Pressable
                  style={styles.cancelRow}
                  disabled={deleting}
                  onPress={onClose}
                >
                  <Text
                    style={[
                      styles.cancelText,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    Cancel
                  </Text>
                </Pressable>
              </View>
            ) : (
              /* FORWARD CHAT PICKER */
              <View style={styles.forwardContainer}>
                <View style={styles.forwardHeader}>
                  <Pressable
                    hitSlop={8}
                    disabled={forwarding}
                    onPress={() => setForwardMode(false)}
                  >
                    <AppIcon
                      name="arrow-back"
                      size={22}
                      color={colors.onSurface}
                    />
                  </Pressable>
                  <Text
                    style={[styles.forwardTitle, { color: colors.onSurface }]}
                  >
                    Forward to...
                  </Text>
                  <View style={{ width: 22 }} />
                </View>

                <View
                  style={[
                    styles.searchBox,
                    {
                      backgroundColor: colors.surfaceVariant,
                      borderColor: colors.outlineVariant,
                    },
                  ]}
                >
                  <AppIcon
                    name="search-outline"
                    size={18}
                    color={colors.onSurfaceVariant}
                  />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Search chats..."
                    placeholderTextColor={colors.onSurfaceVariant}
                    style={[styles.searchInput, { color: colors.onSurface }]}
                  />
                </View>

                {loadingChats && chats.length === 0 ? (
                  <ActivityIndicator
                    style={{ marginVertical: 24 }}
                    color={colors.primary}
                  />
                ) : (
                  <FlatList
                    data={filteredChats}
                    keyExtractor={(item, idx) =>
                      String(item.CHAT_ID ?? item.chat_id ?? idx)
                    }
                    style={styles.chatList}
                    keyboardShouldPersistTaps="handled"
                    ListEmptyComponent={
                      <Text
                        style={[
                          styles.emptyText,
                          { color: colors.onSurfaceVariant },
                        ]}
                      >
                        No chats found.
                      </Text>
                    }
                    renderItem={({ item }) => {
                      const targetId = item.CHAT_ID ?? item.chat_id;
                      const isSelected = selectedChatIds.includes(
                        String(targetId),
                      );
                      const title = getChatTitle(item);
                      const isGroup = item.CHAT_TYPE === "GROUP";
                      const avatarUri = isGroup
                        ? item.GROUP_PROFILE_PICTURE
                        : item.OTHER_PROFILE_PICTURE;

                      return (
                        <Pressable
                          style={styles.chatPickerRow}
                          onPress={() => toggleChatSelection(targetId)}
                        >
                          {avatarUri ? (
                            <Image
                              source={{ uri: avatarUri }}
                              style={styles.chatAvatar}
                            />
                          ) : (
                            <View
                              style={[
                                styles.chatAvatarPlaceholder,
                                { backgroundColor: colors.surfaceVariant },
                              ]}
                            >
                              <AppIcon
                                name={isGroup ? "people" : "person"}
                                size={18}
                                color={colors.onSurfaceVariant}
                              />
                            </View>
                          )}

                          <Text
                            numberOfLines={1}
                            style={[
                              styles.chatPickerName,
                              { color: colors.onSurface },
                            ]}
                          >
                            {title}
                          </Text>

                          <AppIcon
                            name={
                              isSelected
                                ? "checkmark-circle"
                                : "ellipse-outline"
                            }
                            size={24}
                            color={
                              isSelected
                                ? colors.primary
                                : colors.onSurfaceVariant
                            }
                          />
                        </Pressable>
                      );
                    }}
                    showsVerticalScrollIndicator={false}
                    showsHorizontalScrollIndicator={false}
                  />
                )}

                <View style={styles.forwardFooter}>
                  <Button disabled={forwarding} onPress={onClose}>
                    Cancel
                  </Button>
                  <Button
                    mode="contained"
                    icon="send"
                    loading={forwarding}
                    disabled={selectedChatIds.length === 0 || forwarding}
                    onPress={handleConfirmForward}
                  >
                    Forward
                    {selectedChatIds.length > 0
                      ? ` (${selectedChatIds.length})`
                      : ""}
                  </Button>
                </View>
              </View>
            )}
          </Pressable>
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  menuSheet: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  reactionBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    paddingVertical: 8,
    marginBottom: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 6,
  },
  reactionButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  reactionEmoji: {
    fontSize: 22,
    lineHeight: 26,
  },
  modalArea: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    padding: 12,
  },
  sheet: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: 14,
    paddingBottom: 10,
    paddingHorizontal: 14,
    maxHeight: "82%",
  },
  previewBox: {
    borderLeftWidth: 3.5,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 8,
  },
  previewSender: {
    fontSize: 12.5,
    fontWeight: "700",
    marginBottom: 2,
  },
  previewBody: {
    fontSize: 13.5,
    lineHeight: 18,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  actionLabel: {
    fontSize: 16,
    fontWeight: "500",
  },
  deleteOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 12,
    paddingHorizontal: 6,
  },
  deleteOptionTextCol: {
    flex: 1,
  },
  deleteOptionSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  deletingBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 22,
  },
  deletingText: {
    fontSize: 14.5,
    fontWeight: "500",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
  cancelRow: {
    alignItems: "center",
    paddingVertical: 11,
  },
  cancelText: {
    fontSize: 15.5,
    fontWeight: "600",
  },
  forwardContainer: {
    maxHeight: 460,
  },
  forwardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  forwardTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    height: 40,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 0,
  },
  chatList: {
    maxHeight: 280,
  },
  chatPickerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    gap: 12,
  },
  chatAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  chatAvatarPlaceholder: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  chatPickerName: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
  },
  emptyText: {
    textAlign: "center",
    paddingVertical: 24,
    fontSize: 14,
  },
  forwardFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 10,
    paddingTop: 8,
  },
});
