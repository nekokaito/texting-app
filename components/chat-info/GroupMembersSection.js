import AppIcon from "../AppIcon";
import { useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Surface, useTheme } from "react-native-paper";
import { useEffect, useState } from "react";
import { useSocket } from "../../hooks/useSocket";

export default function GroupMembersSection({ chatId, members }) {
  const router = useRouter();
  const { colors } = useTheme();
  const socket = useSocket();
  const [presence, setPresence] = useState({});

  useEffect(() => {
    if (!socket) return;
    const handleStatus = ({ userId, status }) => {
      if (status === "ONLINE" || status === "OFFLINE") {
        setPresence((previous) => ({
          ...previous,
          [userId]: status === "ONLINE",
        }));
      }
    };
    const refreshPresence = () => {
      for (const { userId } of members) {
        socket.emit("get_user_status", { userId });
      }
    };
    socket.on("user_status", handleStatus);
    socket.on("connect", refreshPresence);
    if (socket.connected) refreshPresence();
    return () => {
      socket.off("user_status", handleStatus);
      socket.off("connect", refreshPresence);
    };
  }, [socket, members]);

  const handleAddMembers = () => {
    router.push({
      pathname: "/chats/add-members",
      params: { chatId },
    });
  };

  return (
    <>
      <Text style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}>
        Group Members ({members.length})
      </Text>
      <Surface
        elevation={1}
        style={[styles.card, { backgroundColor: colors.surface }]}
      >
        <Pressable style={styles.actionRow} onPress={handleAddMembers}>
          <AppIcon name="person-add-outline" size={24} color={colors.primary} />
          <Text
            style={[
              styles.actionText,
              { color: colors.primary, fontWeight: "600" },
            ]}
          >
            Add Members
          </Text>
          <AppIcon
            name="chevron-forward"
            size={20}
            color={colors.onSurfaceVariant}
          />
        </Pressable>

        {members.map((member) => {
          const isOnline = presence[member.userId] ?? member.isOnline === true;
          return (
            <View key={member.userId}>
              <View
                style={[
                  styles.separator,
                  { backgroundColor: colors.outlineVariant },
                ]}
              />
              <View style={styles.memberRow}>
                {member.profilePicture ? (
                  <Image
                    source={{ uri: member.profilePicture }}
                    style={styles.memberAvatar}
                  />
                ) : (
                  <View
                    style={[
                      styles.memberAvatarPlaceholder,
                      { backgroundColor: colors.surfaceVariant },
                    ]}
                  >
                    <Text
                      style={{
                        color: colors.onSurfaceVariant,
                        fontWeight: "700",
                      }}
                    >
                      {(member.fullName || member.username || "U")
                        .charAt(0)
                        .toUpperCase()}
                    </Text>
                  </View>
                )}

                <View style={styles.memberInfo}>
                  <Text
                    style={[styles.memberName, { color: colors.onSurface }]}
                    numberOfLines={1}
                  >
                    {member.fullName || member.username}
                  </Text>
                  {!!member.username && (
                    <Text
                      style={{
                        fontSize: 12,
                        color: colors.onSurfaceVariant,
                      }}
                    >
                      @{member.username}
                    </Text>
                  )}
                  <Text
                    style={{
                      fontSize: 12,
                      color: isOnline
                        ? colors.primary
                        : colors.onSurfaceVariant,
                    }}
                  >
                    {isOnline ? "Online" : "Offline"}
                  </Text>
                </View>

                {(member.role === "OWNER" || member.role === "ADMIN") && (
                  <View
                    style={[
                      styles.roleBadge,
                      { backgroundColor: colors.secondaryContainer },
                    ]}
                  >
                    <Text
                      style={[
                        styles.roleBadgeText,
                        { color: colors.onSecondaryContainer },
                      ]}
                    >
                      {member.role}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </Surface>
    </>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 14,
    fontWeight: "600",
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 8,
  },
  card: {
    marginHorizontal: 0,
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  actionRow: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 15,
  },
  actionText: {
    flex: 1,
    fontSize: 16,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
  memberAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  memberAvatarPlaceholder: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  memberInfo: {
    flex: 1,
    marginLeft: 12,
  },
  memberName: {
    fontSize: 15,
    fontWeight: "600",
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
});
