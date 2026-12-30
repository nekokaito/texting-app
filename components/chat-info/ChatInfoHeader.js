import AppIcon from "../AppIcon";
import { Image, StyleSheet, Text, View } from "react-native";
import { IconButton, Surface, useTheme } from "react-native-paper";

// chat info header component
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
  onEditPhoto,
  savingPhoto,
  onEditDescription,
}) {
  const { colors } = useTheme();

  const profileImage = (() => {
    const uri = isGroup
      ? chat.GROUP_PROFILE_PICTURE
      : user?.profilePicture || chat?.OTHER_PROFILE_PICTURE;
    return uri ? { uri } : null;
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
        {onEditPhoto && (
          <IconButton
            icon={({ color, size }) => (
              <AppIcon name="camera-outline" color={color} size={size} />
            )}
            size={20}
            mode="contained"
            accessibilityLabel="Change group photo"
            onPress={onEditPhoto}
            disabled={savingPhoto}
            loading={savingPhoto}
            style={[styles.cameraButton, { borderColor: colors.background }]}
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

      {isGroup && (chat.GROUP_DESCRIPTION || onEditDescription) && (
        <View
          style={[styles.descriptionCard, { backgroundColor: colors.surface }]}
        >
          <View style={styles.descriptionHeader}>
            <Text
              style={[styles.descriptionLabel, { color: colors.onSurface }]}
            >
              Group description
            </Text>
            {onEditDescription && (
              <IconButton
                icon={({ color, size }) => (
                  <AppIcon name="pencil-outline" color={color} size={size} />
                )}
                size={19}
                iconColor={colors.primary}
                accessibilityLabel="Edit group description"
                onPress={onEditDescription}
                style={styles.pencilButton}
              />
            )}
          </View>
          {!!chat.GROUP_DESCRIPTION && (
            <Text
              style={[styles.description, { color: colors.onSurfaceVariant }]}
            >
              {chat.GROUP_DESCRIPTION}
            </Text>
          )}
        </View>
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
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 18,
  },
  avatar: {
    marginBottom: 14,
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
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: 0.2,
    textAlign: "center",
  },
  memberCountSubtitle: {
    fontSize: 13,
    fontWeight: "500",
    marginTop: 6,
    textAlign: "center",
  },
  username: {
    fontSize: 14,
    marginTop: 4,
    textAlign: "center",
  },
  cameraButton: {
    position: "absolute",
    right: -8,
    bottom: -4,
    margin: 0,
    borderWidth: 2,
  },
  descriptionCard: {
    alignSelf: "stretch",
    marginTop: 18,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  descriptionHeader: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 38,
  },
  descriptionLabel: { flex: 1, fontSize: 14, fontWeight: "600" },
  pencilButton: { margin: 0, marginRight: -6 },
  description: { fontSize: 14, lineHeight: 20, paddingBottom: 10 },
  phone: {
    fontSize: 14,
    marginTop: 6,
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
