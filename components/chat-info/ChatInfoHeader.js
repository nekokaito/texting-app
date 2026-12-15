import { Ionicons } from "@expo/vector-icons";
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
      {profileImage ? (
        <Image source={profileImage} style={styles.profileImage} />
      ) : (
        <View
          style={[
            styles.profileImage,
            {
              backgroundColor: colors.surfaceVariant,
              alignItems: "center",
              justifyContent: "center",
            },
          ]}
        >
          <Ionicons
            name={isGroup ? "people" : "person"}
            size={55}
            color={colors.onSurfaceVariant}
          />
        </View>
      )}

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

      {!isGroup && (
        <View style={styles.statusContainer}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: isOnline ? "#34C759" : colors.onSurfaceVariant,
              },
            ]}
          />
          <Text style={[styles.statusText, { color: colors.onSurfaceVariant }]}>
            {isOnline ? "Online" : "Offline"}
          </Text>
        </View>
      )}
    </Surface>
  );
}

const styles = StyleSheet.create({
  profileSection: {
    alignItems: "center",
    paddingTop: 22,
    paddingBottom: 20,
  },
  profileImage: {
    width: 104,
    height: 104,
    borderRadius: 52,
    marginBottom: 12,
  },
  name: {
    fontSize: 24,
    fontWeight: "700",
  },
  memberCountSubtitle: {
    fontSize: 14,
    fontWeight: "500",
    marginTop: 4,
  },
  username: {
    fontSize: 15,
    marginTop: 3,
  },
  phone: {
    fontSize: 15,
    marginTop: 5,
  },
  statusContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  statusText: {
    fontSize: 13,
  },
});