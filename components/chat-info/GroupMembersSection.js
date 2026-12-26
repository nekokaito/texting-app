import AppIcon from "../AppIcon";
import { useFocusEffect, useRouter } from "expo-router";
import { FlatList, StyleSheet, View, useWindowDimensions } from "react-native";
import {
  ActivityIndicator,
  Avatar,
  Button,
  Dialog,
  List,
  Portal,
  Searchbar,
  Surface,
  Text,
  useTheme,
} from "react-native-paper";
import { useCallback, useEffect, useState } from "react";
import { useSocket } from "../../hooks/useSocket";
import {
  fetchUserProfile,
  openDirectChat,
  requestGroupRoles,
  updateGroupMember,
} from "../../services/chatService";
import { RoleDot, RoleOptions } from "./GroupRolePicker";
import {
  getGroupMemberActions,
  GROUP_MEMBER_PREVIEW_LIMIT,
  searchGroupMembers,
} from "../../utils/groupMembers.mjs";

// group members section component
export default function GroupMembersSection({
  chatId,
  members,
  currentUserId,
  token,
  userRole,
  setMembers,
  roleRevision,
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const socket = useSocket();
  const [presence, setPresence] = useState({});
  const { height } = useWindowDimensions();
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [profile, setProfile] = useState(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [roleData, setRoleData] = useState(null);
  const [roleLoadError, setRoleLoadError] = useState("");
  const [draftRoleId, setDraftRoleId] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const member = members.find(({ userId }) => userId === selectedId);
  const actions =
    member && getGroupMemberActions(userRole, currentUserId, member);

  // refresh badges after role definitions change or the member list regains focus
  useFocusEffect(
    useCallback(() => {
      let canceled = false;
      setRoleLoadError("");
      requestGroupRoles(chatId, token).then(
        (data) => {
          if (!canceled) setRoleData(data);
        },
        (err) => {
          if (!canceled) setRoleLoadError(err.message);
        },
      );
      return () => {
        canceled = true;
      };
    }, [chatId, token, roleRevision]),
  );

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

  // adds members
  const handleAddMembers = () => {
    router.push({
      pathname: "/chats/add-members",
      params: { chatId },
    });
  };

  const dismiss = () => {
    if (busy) return;
    if (draftRoleId !== undefined) {
      setDraftRoleId(undefined);
    } else if (profile || confirmRemoval) {
      setProfile(null);
      setConfirmRemoval(false);
    } else if (member) {
      setSelectedId(null);
    } else {
      setShowAll(false);
      setQuery("");
    }
    setError("");
  };

  // keep the search open after viewing a profile or managing a member
  const runAction = async (action) => {
    setBusy(true);
    setError("");
    try {
      if (action === "profile") {
        setProfile(await fetchUserProfile(member.userId, token));
      } else if (action === "chat") {
        const directChatId = await openDirectChat(member.userId, token);
        setSelectedId(null);
        setShowAll(false);
        setQuery("");
        router.push(`/chats/${directChatId}`);
      } else {
        const result = await updateGroupMember(
          chatId,
          member.userId,
          token,
          action,
        );
        if (result.removed) {
          setMembers((current) =>
            current.filter(({ userId }) => userId !== member.userId),
          );
          setSelectedId(null);
          setConfirmRemoval(false);
        } else {
          setMembers((current) =>
            current.map((entry) =>
              entry.userId === member.userId
                ? { ...entry, role: result.role }
                : entry,
            ),
          );
        }
      }
    } catch (err) {
      setError(err.message || "Unable to complete the action.");
    } finally {
      setBusy(false);
    }
  };

  // saves custom role
  const saveCustomRole = async () => {
    setBusy(true);
    setError("");
    try {
      await requestGroupRoles(
        chatId,
        token,
        `/members/${member.userId}`,
        "PATCH",
        { roleId: draftRoleId },
      );
      setRoleData((current) => ({
        ...current,
        assignments: { ...current.assignments, [member.userId]: draftRoleId },
      }));
      setDraftRoleId(undefined);
    } catch (err) {
      setError(err.message || "Unable to set the custom role.");
    } finally {
      setBusy(false);
    }
  };

  // renders member
  const renderMember = ({ item }) => {
    const isOnline = presence[item.userId] ?? item.isOnline === true;
    const status = isOnline ? "Online" : "Offline";
    const details = item.username ? `@${item.username} · ${status}` : status;
    const customRole = roleData?.roles.find(
      (role) => role.id === roleData.assignments[item.userId],
    );
    const openMember = () => setSelectedId(item.userId);
    return (
      <List.Item
        title={memberName(item)}
        description={details}
        onPress={openMember}
        onLongPress={openMember}
        left={() => <MemberAvatar member={item} size={38} />}
        right={
          item.role !== "MEMBER" || customRole
            ? () => (
                <View style={styles.memberRoles}>
                  {item.role !== "MEMBER" && (
                    <Text style={{ color: colors.primary }}>{item.role}</Text>
                  )}
                  {customRole && (
                    <View style={styles.customRole}>
                      <RoleDot color={customRole.color} />
                      <Text
                        variant="labelMedium"
                        numberOfLines={1}
                        style={{ flexShrink: 1 }}
                      >
                        {customRole.name}
                      </Text>
                    </View>
                  )}
                </View>
              )
            : undefined
        }
        style={styles.memberRow}
      />
    );
  };

  const searchResults =
    showAll && !member ? searchGroupMembers(members, query) : [];
  const choosingRole = member && draftRoleId !== undefined;
  const showActions = member && !profile && !confirmRemoval && !choosingRole;

  return (
    <>
      <Text style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}>
        Group Members ({members.length})
      </Text>
      <Surface
        elevation={1}
        style={[styles.card, { backgroundColor: colors.surface }]}
      >
        <GroupListAction
          title="Add Members"
          icon="person-add-outline"
          onPress={handleAddMembers}
        />
        {members.slice(0, GROUP_MEMBER_PREVIEW_LIMIT).map((item) => (
          <View key={item.userId}>{renderMember({ item })}</View>
        ))}
        {members.length > GROUP_MEMBER_PREVIEW_LIMIT && (
          <GroupListAction
            title="View all members"
            icon="people-outline"
            onPress={() => setShowAll(true)}
          />
        )}
      </Surface>

      {(showAll || member) && (
        <Portal>
          <Dialog
            visible
            onDismiss={dismiss}
            dismissable={!busy}
            style={styles.dialog}
          >
            <Dialog.Title>
              {member ? memberName(profile || member) : "Group members"}
            </Dialog.Title>
            {!member && (
              <Dialog.Content>
                <Searchbar
                  placeholder="Search members"
                  accessibilityLabel="Search members"
                  value={query}
                  onChangeText={setQuery}
                />
                <FlatList
                  style={{ maxHeight: Math.max(100, height * 0.45) }}
                  data={searchResults}
                  keyExtractor={(item) => String(item.userId)}
                  renderItem={renderMember}
                  keyboardShouldPersistTaps="handled"
                  ListEmptyComponent={
                    <Text style={styles.empty}>No matching members.</Text>
                  }
                />
              </Dialog.Content>
            )}
            {showActions && (
              <Dialog.Content>
                <GroupListAction
                  title="View Profile"
                  icon="person"
                  disabled={busy}
                  onPress={() => runAction("profile")}
                />
                {actions.chat && (
                  <GroupListAction
                    title="Chat"
                    icon="chatbubble-ellipses"
                    disabled={busy}
                    onPress={() => runAction("chat")}
                  />
                )}
                {actions.promote && (
                  <GroupListAction
                    title="Make admin"
                    icon="person-add-outline"
                    disabled={busy}
                    onPress={() => runAction("promote")}
                  />
                )}
                {actions.assignRole && (
                  <GroupListAction
                    title="Set custom role"
                    icon="person-add-outline"
                    disabled={busy || (!roleData && !roleLoadError)}
                    onPress={() => {
                      setError("");
                      setDraftRoleId(
                        roleData?.assignments[member.userId] ?? null,
                      );
                    }}
                  />
                )}
                {actions.remove && (
                  <GroupListAction
                    title="Remove member"
                    icon="trash-outline"
                    disabled={busy}
                    onPress={() => {
                      setError("");
                      setConfirmRemoval(true);
                    }}
                  />
                )}
              </Dialog.Content>
            )}
            {choosingRole && (
              <Dialog.Content>
                {roleLoadError ? (
                  <Text accessibilityRole="alert">{roleLoadError}</Text>
                ) : !roleData ? (
                  <ActivityIndicator />
                ) : roleData.roles.length === 0 ? (
                  <Text>Create a role in Manage group roles first.</Text>
                ) : (
                  <RoleOptions
                    roles={roleData.roles}
                    value={draftRoleId}
                    emptyLabel="No custom role"
                    disabled={busy}
                    onChange={setDraftRoleId}
                  />
                )}
              </Dialog.Content>
            )}
            {profile && (
              <Dialog.Content style={styles.profile}>
                <MemberAvatar member={profile} size={72} />
                {!!profile.username && <Text>@{profile.username}</Text>}
                {!!profile.bio && <Text>{profile.bio}</Text>}
                {!!profile.phoneNumber && <Text>{profile.phoneNumber}</Text>}
              </Dialog.Content>
            )}
            {confirmRemoval && (
              <Dialog.Content>
                <Text>Remove {memberName(member)} from this group?</Text>
              </Dialog.Content>
            )}
            {busy && <ActivityIndicator />}
            {!!error && (
              <Dialog.Content>
                <Text accessibilityRole="alert" style={{ color: colors.error }}>
                  {error}
                </Text>
              </Dialog.Content>
            )}
            <Dialog.Actions>
              <Button onPress={dismiss} disabled={busy}>
                {confirmRemoval || choosingRole
                  ? "Cancel"
                  : profile || (showAll && member)
                    ? "Back"
                    : "Close"}
              </Button>
              {choosingRole && roleData?.roles.length > 0 && !roleLoadError && (
                <Button
                  onPress={saveCustomRole}
                  disabled={
                    busy ||
                    draftRoleId ===
                      (roleData.assignments[member.userId] ?? null)
                  }
                >
                  Save role
                </Button>
              )}
              {confirmRemoval && (
                <Button
                  onPress={() => runAction("remove")}
                  disabled={busy}
                  textColor={colors.error}
                >
                  Remove
                </Button>
              )}
            </Dialog.Actions>
          </Dialog>
        </Portal>
      )}
    </>
  );
}

function memberName(member) {
  return member.fullName || member.username || "Group member";
}

// member avatar component
function MemberAvatar({ member, size }) {
  return member.profilePicture ? (
    <Avatar.Image size={size} source={{ uri: member.profilePicture }} />
  ) : (
    <Avatar.Text
      size={size}
      label={memberName(member).charAt(0).toUpperCase()}
    />
  );
}

// group list action component
function GroupListAction({ title, icon, onPress, disabled }) {
  const { colors } = useTheme();
  return (
    <List.Item
      title={title}
      onPress={onPress}
      disabled={disabled}
      left={() => <AppIcon name={icon} size={22} color={colors.primary} />}
      style={styles.memberRow}
    />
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
  dialog: { width: "90%", maxWidth: 460, alignSelf: "center" },
  memberRoles: {
    maxWidth: "38%",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 4,
  },
  customRole: { flexDirection: "row", alignItems: "center", gap: 6 },
  memberRow: { paddingHorizontal: 4, minHeight: 48 },
  empty: { paddingVertical: 16, textAlign: "center" },
  profile: { gap: 8, alignItems: "center" },
});
