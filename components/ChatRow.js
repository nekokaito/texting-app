import { format } from "date-fns";
import { useRouter } from "expo-router";
import {
  Archive,
  Ban,
  CheckCheck,
  Image as PhotoIcon,
  Mic,
  Paperclip,
  Pencil,
  Trash2,
  Video,
} from "lucide-react-native";
import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Menu, Portal, Snackbar, useTheme } from "react-native-paper";
import { formatChatPreview, getChatPreviewType } from "../utils/messageUtils";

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

export default function ChatRow({ chat, currentUserId }) {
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

  // Format the date safely.
  let formattedDate = "";

  if (lastMessageDate) {
    const date = new Date(lastMessageDate);

    if (!Number.isNaN(date.getTime())) {
      formattedDate = format(date, "MM.dd.yy");
    }
  }

  // Do not render a row without a valid chat ID.
  if (chatId == null) {
    return null;
  }

  const renderPreviewIcon = mediaIcons.get(getChatPreviewType(chat));

  return (
    <>
      <Menu
        visible={menuVisible}
        onDismiss={() => setMenuVisible(false)}
        anchorPosition="bottom"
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
            onLongPress={() => setMenuVisible(true)}
            style={({ pressed }) => [
              styles.row,
              (pressed || menuVisible) && {
                backgroundColor: `${colors.primary}14`,
              },
            ]}
          >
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
                    { color: colors.onSurfaceVariant },
                  ]}
                  numberOfLines={1}
                >
                  {formatChatPreview(chat, currentUserId)}
                </Text>
              </View>
            </View>

            <Text
              style={[styles.rowDate, { color: colors.onSurfaceVariant }]}
              numberOfLines={1}
            >
              {formattedDate}
            </Text>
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
      </Menu>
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
  rowDate: {
    alignSelf: "flex-start",
    maxWidth: "30%",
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
