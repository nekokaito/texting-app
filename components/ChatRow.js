import AnchoredMenu from "./AnchoredMenu";
import GroupAvatarBadge from "./chat/GroupAvatarBadge";
import { useRouter } from "expo-router";
import { playNavigationHaptic } from "../utils/navigationHaptics";
import {
  Archive,
  Ban,
  Check,
  CheckCheck,
  Image as PhotoIcon,
  Mic,
  Paperclip,
  Pencil,
  Trash2,
  Video,
} from "lucide-react-native";
import { memo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Menu, Portal, Snackbar, useTheme } from "react-native-paper";
import {
  formatChatListTime,
  formatChatPreview,
  getChatPreviewType,
  getReactionPreviewText,
} from "../utils/messageUtils";

const demoActions = [
  { title: "Archive", Icon: Archive },
  { title: "Change nickname", Icon: Pencil },
  { title: "Delete", Icon: Trash2 },
  { title: "Block", Icon: Ban },
  { title: "Mark as seen", Icon: CheckCheck },
];

const mediaIcons = new Map([
  ["IMAGE", (props) => <PhotoIcon {...props} />],
  ["VIDEO", (props) => <Video {...props} />],
  ["DOCUMENT", (props) => <Paperclip {...props} />],
  ["AUDIO", (props) => <Mic {...props} />],
]);

// chat row component
function ChatRow({ chat, currentUserId, online }) {
  const { colors } = useTheme();
  const router = useRouter();
  const [menuVisible, setMenuVisible] = useState(false);
  const [demoAction, setDemoAction] = useState(null);

  // Support all variations of chat ID
  const chatId = chat.chatId ?? chat.CHAT_ID ?? chat.chat_id;

  // Comprehensive fallback sequence to eliminate "Unknown"
  const displayName =
    chat.name ||
    chat.title ||
    chat.chatName ||
    chat.CHAT_NAME ||
    chat.TITLE ||
    chat.DISPLAY_NAME ||
    chat.display_name ||
    chat.OTHER_FULL_NAME ||
    chat.OTHER_USERNAME ||
    chat.SAVED_NAME ||
    chat.savedName ||
    (chat.CHAT_TYPE === "GROUP" || chat.isGroup ? "Group Chat" : "Unknown");

  const profileImage =
    chat.GROUP_PROFILE_PICTURE ??
    chat.OTHER_PROFILE_PICTURE ??
    chat.otherUser?.profilePicture ??
    chat.profile_image ??
    null;

  const lastMessageDate =
    chat.lastMessageTime ??
    chat.LAST_MESSAGE_SENT_AT ??
    chat.last_message?.created_at ??
    chat.CREATED_AT ??
    chat.created_at;

  const formattedDate = formatChatListTime(lastMessageDate);
  const unreadCount = Number(chat.UNREAD_COUNT) || 0;
  const hasUnreadReaction = Boolean(
    chat.hasUnreadReaction || Number(chat.HAS_UNREAD_REACTION) === 1,
  );
  const hasNewerReaction =
    chat.hasNewerReaction != null || chat.HAS_NEWER_REACTION != null
      ? Boolean(chat.hasNewerReaction || Number(chat.HAS_NEWER_REACTION) === 1)
      : hasUnreadReaction;
  const reactionPreview = hasNewerReaction
    ? getReactionPreviewText(chat, currentUserId)
    : "";
  const showUnread = unreadCount > 0 || hasUnreadReaction;
  const senderId = chat.LAST_MESSAGE_SENDER_ID;
  const isMine =
    currentUserId != null && String(senderId) === String(currentUserId);
  const seen = Number(chat.LAST_MESSAGE_SEEN) === 1;
  const Tick = seen ? CheckCheck : Check;
  const isGroup = chat.isGroup || chat.CHAT_TYPE === "GROUP";
  const isOnline =
    !isGroup &&
    (online ?? chat.otherUser?.isOnline ?? chat.OTHER_IS_ONLINE === "Y");

  // Do not render a row without a valid chat ID.
  if (chatId == null) {
    return null;
  }

  const renderPreviewIcon = mediaIcons.get(getChatPreviewType(chat));

  return (
    <>
      <AnchoredMenu
        visible={menuVisible}
        onDismiss={() => setMenuVisible(false)}
        contentStyle={[styles.menu, { borderColor: colors.outlineVariant }]}
        anchor={
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: menuVisible }}
            accessibilityHint="Opens the chat. Long press for conversation actions."
            accessibilityActions={[
              { name: "showActions", label: "Show conversation actions" },
            ]}
            onAccessibilityAction={({ nativeEvent }) => {
              if (nativeEvent.actionName === "showActions")
                setMenuVisible(true);
            }}
            onPress={() => router.push(`/(tabs)/chats/${chatId}`)}
            onLongPress={() => {
              playNavigationHaptic("menu");
              setMenuVisible(true);
            }}
            style={({ pressed }) => [
              styles.row,
              (pressed || menuVisible) && {
                backgroundColor: `${colors.primary}14`,
              },
            ]}
          >
            <View>
              {profileImage ? (
                <Image
                  source={{ uri: profileImage }}
                  style={{
                    width: 50,
                    height: 50,
                    borderRadius: 50,
                  }}
                />
              ) : (
                <View
                  style={{
                    width: 50,
                    height: 50,
                    borderRadius: 50,
                    backgroundColor: colors.primaryContainer,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 18,
                      fontWeight: "bold",
                      color: colors.onPrimaryContainer,
                    }}
                  >
                    {displayName.substring(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
              {isGroup && <GroupAvatarBadge />}
              {isOnline && (
                <View
                  accessible
                  accessibilityLabel="Online"
                  style={[styles.onlineDot, { borderColor: colors.background }]}
                />
              )}
            </View>

            <View style={styles.rowContent}>
              <Text
                style={{
                  fontSize: 18,
                  fontWeight: "bold",
                  color: colors.onSurface,
                }}
                numberOfLines={1}
              >
                {displayName}
              </Text>

              <View style={styles.preview}>
                {renderPreviewIcon?.({
                  size: 15,
                  color: colors.onSurfaceVariant,
                })}
                <Text
                  style={[
                    styles.previewText,
                    showUnread
                      ? { color: colors.onSurface, fontWeight: "600" }
                      : { color: colors.onSurfaceVariant },
                  ]}
                  numberOfLines={1}
                >
                  {reactionPreview || formatChatPreview(chat, currentUserId)}
                </Text>
              </View>
            </View>

            <View style={styles.metadata}>
              <View style={styles.timestamp}>
                {isMine && !reactionPreview && (
                  <Tick
                    size={15}
                    color={colors.primary}
                    accessibilityLabel={seen ? "Read" : "Sent"}
                  />
                )}
                <Text
                  style={{ color: colors.onSurfaceVariant }}
                  numberOfLines={1}
                >
                  {formattedDate}
                </Text>
              </View>
              {unreadCount > 0 && (
                <View
                  accessible
                  accessibilityLabel={`${unreadCount} unread messages`}
                  style={[
                    styles.unreadBadge,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text style={{ color: colors.onPrimary, fontWeight: "700" }}>
                    {unreadCount}
                  </Text>
                </View>
              )}
            </View>
          </Pressable>
        }
      >
        {demoActions.map(({ title, Icon }) => (
          <Menu.Item
            key={title}
            title={title}
            rippleColor="transparent"
            leadingIcon={({ size, color }) => (
              <Icon size={size} color={color} />
            )}
            onPress={() => {
              setMenuVisible(false);
              setDemoAction(title);
            }}
          />
        ))}
      </AnchoredMenu>
      {demoAction && (
        <Portal>
          <Snackbar
            visible
            onDismiss={() => setDemoAction(null)}
            duration={2200}
          >
            {demoAction} · Demo only
          </Snackbar>
        </Portal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginHorizontal: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginTop: 10,
    borderRadius: 16,
  },
  rowContent: {
    flex: 1,
    minWidth: 0,
  },
  onlineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 13,
    height: 13,
    borderWidth: 2,
    borderRadius: 7,
    backgroundColor: "#F6D64A",
  },
  metadata: {
    alignSelf: "stretch",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 4,
  },
  timestamp: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  unreadBadge: {
    minWidth: 22,
    minHeight: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  preview: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  previewText: {
    flex: 1,
    fontSize: 16,
  },
  menu: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

export default memo(ChatRow);
