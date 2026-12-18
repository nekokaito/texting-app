import AppIcon from "../AppIcon";
import { Image, StyleSheet, Text, View } from "react-native";
import { Surface, useTheme } from "react-native-paper";

export default function ChatInfoHeader({
  chat,
  user,
  isGroup,
  isWorkOrStudyGroup,
  rawGroupType,
  membersCount,
  displayName,
  username,
  phoneNumber,
  isOnline,
}) {
  const { colors } = useTheme();

  const profileImage = (() => {
    if (isGroup) return null;
    if (user?.profilePicture) return { uri: user.profilePicture };
    if (chat?.OTHER_PROFILE_PICTURE) return { uri: chat.OTHER_PROFILE_PICTURE };
    return null;
  })();

  return (
    <Surface
      elevation={0}
      style={[styles.profileSection, { backgroundColor: colors.background }]}
    >
      <View style={styles.avatar}>
        {profileImage ? (
          <Image source={profileImage} style={styles.profileImage} />
        ) : (
          <View
            style={[
              styles.profileImage,
              styles.profilePlaceholder,
              { backgroundColor: colors.surfaceVariant },
            ]}
          >
            <AppIcon
              name={isGroup ? "people" : "person"}
              size={55}
              color={colors.onSurfaceVariant}
            />
          </View>
        )}
        {!isGroup && (
          <View
            accessible
            accessibilityLabel={isOnline ? "Online" : "Offline"}
            style={[
              styles.statusDot,
              {
                backgroundColor: isOnline ? "#34C759" : "#8E8E93",
                borderColor: colors.background,
              },
            ]}
          />
        )}
      </View>

      <Text style={[styles.name, { color: colors.onBackground }]}>
        {displayName}
      </Text>

      {isGroup && (
        <Text
          style={[
            styles.memberCountSubtitle,
            { color: colors.onSurfaceVariant },
          ]}
        >
          {isWorkOrStudyGroup
            ? `${rawGroupType === "STUDY" ? "Study" : "Work"} Group`
            : "Group"}{" "}
          • {membersCount} {membersCount === 1 ? "member" : "members"}
        </Text>
      )}

      {username && (
        <Text style={[styles.username, { color: colors.onSurfaceVariant }]}>
          @{username}
        </Text>
      )}

      {phoneNumber && (
        <Text style={[styles.phone, { color: colors.onSurfaceVariant }]}>
          {phoneNumber}
        </Text>
      )}
    </Surface>
  );
}

const styles = StyleSheet.create({
  profileSection: {
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 22,
    paddingBottom: 20,
  },
  avatar: {
    marginBottom: 12,
  },
  profileImage: {
    width: 104,
    height: 104,
    borderRadius: 52,
  },
  profilePlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    fontSize: 24,
    fontWeight: "700",
    textAlign: "center",
  },
  memberCountSubtitle: {
    fontSize: 14,
    fontWeight: "500",
    marginTop: 4,
    textAlign: "center",
  },
  username: {
    fontSize: 15,
    marginTop: 3,
    textAlign: "center",
  },
  phone: {
    fontSize: 15,
    marginTop: 5,
    textAlign: "center",
  },
  statusDot: {
    position: "absolute",
    right: 4,
    bottom: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 3,
  },
});
