import { ImageBackground, Text, View } from "react-native";
import GroupAvatarBadge from "./GroupAvatarBadge";

// chat header component
export default function ChatHeader({
  chat,
  loading,
  styles,
  isOnline,
  lastSeen,
}) {
  if (loading) {
    return <Text style={styles.headerLoading}>Loading...</Text>;
  }

  const displayName =
    chat?.DISPLAY_NAME ||
    chat?.OTHER_FULL_NAME ||
    chat?.OTHER_USERNAME ||
    chat?.TITLE ||
    "Chat";

  const isGroup = chat?.CHAT_TYPE === "GROUP" || chat?.isGroup;
  const picture = isGroup
    ? chat?.GROUP_PROFILE_PICTURE
    : chat?.OTHER_PROFILE_PICTURE;
  const memberCount = chat?.MEMBER_COUNT;
  const status = isGroup
    ? memberCount == null
      ? ""
      : `${memberCount} ${Number(memberCount) === 1 ? "member" : "members"}`
    : isOnline
      ? "Online"
      : lastSeen
        ? `Last seen ${lastSeen}`
        : "Offline";

  return (
    <View style={styles.headerContainer}>
      <View style={styles.headerAvatarFrame}>
        <View style={styles.headerAvatar}>
          {picture ? (
            <ImageBackground
              source={{ uri: picture }}
              style={styles.headerAvatarImage}
              imageStyle={styles.headerAvatarImageStyle}
            />
          ) : (
            <Text style={styles.headerAvatarText}>
              {displayName.charAt(0).toUpperCase()}
            </Text>
          )}
        </View>
        {isGroup && <GroupAvatarBadge />}
      </View>

      <View style={styles.headerTextContainer}>
        <Text numberOfLines={1} style={styles.headerName}>
          {displayName}
        </Text>

        {!!status && (
          <Text numberOfLines={1} style={styles.headerStatus}>
            {status}
          </Text>
        )}
      </View>
    </View>
  );
}
