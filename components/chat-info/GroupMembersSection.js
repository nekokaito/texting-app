import AppIcon from "../AppIcon";
import { useFocusEffect, useRouter } from "expo-router";
import {
  FlatList,
  Keyboard,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import {
  ActivityIndicator,
  Avatar,
  Button,
  Dialog,
  List,
  Portal,
  Searchbar,
  Surface,
  Switch,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSocket } from "../../hooks/useSocket";
import {
  fetchUserProfile,
  openDirectChat,
  requestGroupRoles,
  updateGroupMember,
  updateMemberRoles,
} from "../../services/chatService";
import { RoleDot, RoleOptions } from "./GroupRolePicker";
import {
  getGroupMemberActions,
  GROUP_MEMBER_PREVIEW_LIMIT,
  searchGroupMembers,
} from "../../utils/groupMembers.mjs";

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort((x, y) => x - y);
  const sortedB = [...b].sort((x, y) => x - y);
  return sortedA.every((value, idx) => value === sortedB[idx]);
}

function getAssignedRoleIds(roleData, userId) {
  const raw = roleData?.assignments?.[userId];
  return Array.isArray(raw) ? raw : [];
}

// group members section component
export default function GroupMembersSection({
  chatId,
  members,
  currentUserId,
  token,
  userRole,
  setMembers,
  roleRevision,
  compactTop = false,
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
  const [draftRoleIds, setDraftRoleIds] = useState(null);
  const [silentRoleChange, setSilentRoleChange] = useState(true);
  const [draftAdminTitle, setDraftAdminTitle] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const viewerPermissions = useMemo(() => {
    if (userRole === "ADMIN") {
      return { canManageRoles: true, canManageMembers: true };
    }
    const ids = getAssignedRoleIds(roleData, currentUserId);
    const merged = { canManageRoles: false, canManageMembers: false };
    for (const role of roleData?.roles || []) {
      if (!ids.includes(role.id)) continue;
      if (role.permissions?.canManageRoles) merged.canManageRoles = true;
      if (role.permissions?.canManageMembers) merged.canManageMembers = true;
    }
    return merged;
  }, [userRole, roleData, currentUserId]);

  const member = members.find(({ userId }) => userId === selectedId);
  const actions =
    member &&
    getGroupMemberActions(userRole, currentUserId, member, viewerPermissions);

  const loadRoles = useCallback(() => {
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
  }, [chatId, token]);

  // refresh badges after role definitions change or the member list regains focus
  useFocusEffect(
    useCallback(() => {
      return loadRoles();
    }, [loadRoles, roleRevision]),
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
    const handleRolesUpdated = ({ chatId: updatedChatId }) => {
      if (String(updatedChatId) === String(chatId)) loadRoles();
    };
    const refreshPresence = () => {
      for (const { userId } of members) {
        socket.emit("get_user_status", { userId });
      }
    };
    socket.on("user_status", handleStatus);
    socket.on("group_roles_updated", handleRolesUpdated);
    socket.on("connect", refreshPresence);
    if (socket.connected) refreshPresence();
    return () => {
      socket.off("user_status", handleStatus);
      socket.off("group_roles_updated", handleRolesUpdated);
      socket.off("connect", refreshPresence);
    };
  }, [socket, members, chatId, loadRoles]);

  // adds members
  const handleAddMembers = () => {
    router.push({
      pathname: "/chats/add-members",
      params: { chatId },
    });
  };

  const dismiss = () => {
    if (busy) return;
    Keyboard.dismiss();
    if (draftRoleIds !== null) {
      setDraftRoleIds(null);
      setSilentRoleChange(true);
    } else if (draftAdminTitle !== null) {
      setDraftAdminTitle(null);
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
  const runAction = async (action, payload) => {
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
          payload,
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
                ? {
                    ...entry,
                    role: result.role ?? entry.role,
                    adminTitle:
                      result.adminTitle !== undefined
                        ? result.adminTitle
                        : entry.adminTitle,
                  }
                : entry,
            ),
          );
          if (action === "title") setDraftAdminTitle(null);
        }
      }
    } catch (err) {
      setError(err.message || "Unable to complete the action.");
    } finally {
      setBusy(false);
    }
  };

  // saves multi-role assignment for the selected member
  const saveMemberRoles = async () => {
    Keyboard.dismiss();
    setBusy(true);
    setError("");
    try {
      await updateMemberRoles(
        chatId,
        member.userId,
        token,
        draftRoleIds,
        Boolean(silentRoleChange),
      );
      setRoleData((current) => ({
        ...current,
        assignments: {
          ...current.assignments,
          [member.userId]: draftRoleIds,
        },
      }));
      setDraftRoleIds(null);
      setSilentRoleChange(true);
    } catch (err) {
      setError(err.message || "Unable to update roles.");
    } finally {
      setBusy(false);
    }
  };

  // renders member
  const renderMember = ({ item }) => {
    const isOnline = presence[item.userId] ?? item.isOnline === true;
    const status = isOnline ? "Online" : "Offline";
    const details = item.username ? `@${item.username} · ${status}` : status;
    const assignedIds = getAssignedRoleIds(roleData, item.userId);
    const customRoles = (roleData?.roles || []).filter((role) =>
      assignedIds.includes(role.id),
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
          item.role === "ADMIN" || customRoles.length > 0
            ? () => (
                <View style={styles.memberRoles}>
                  {item.role === "ADMIN" && (
                    <Text style={{ color: colors.primary, fontWeight: "600" }}>
                      {item.adminTitle ? `ADMIN · ${item.adminTitle}` : "ADMIN"}
                    </Text>
                  )}
                  {customRoles.map((role) => (
                    <View key={role.id} style={styles.customRole}>
                      <RoleDot color={role.color} />
                      <Text
                        variant="labelMedium"
                        numberOfLines={1}
                        style={{ flexShrink: 1 }}
                      >
                        {role.name}
                      </Text>
                    </View>
                  ))}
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
  const choosingRole = member && draftRoleIds !== null;
  const editingTitle = member && draftAdminTitle !== null;
  const showActions =
    member && !profile && !confirmRemoval && !choosingRole && !editingTitle;
  const currentMemberRoleIds = member
    ? getAssignedRoleIds(roleData, member.userId)
    : [];

  return (
    <>
      <Text
        style={[
          styles.sectionTitle,
          compactTop && { paddingTop: 0 },
          { color: colors.onSurfaceVariant },
        ]}
      >
        Group Members ({members.length})
      </Text>
      <Surface
        elevation={1}
        style={[styles.card, { backgroundColor: colors.surface }]}
      >
        <GroupListAction
          title="Add Members"
          titleStyle={styles.addMembersTitle}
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
                  showsVerticalScrollIndicator={false}
                  showsHorizontalScrollIndicator={false}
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
                    icon="shield-checkmark-outline"
                    disabled={busy}
                    onPress={() => runAction("promote")}
                  />
                )}
                {actions.demote && (
                  <GroupListAction
                    title="Dismiss as admin"
                    icon="shield-outline"
                    disabled={busy}
                    onPress={() => runAction("demote")}
                  />
                )}
                {actions.editTitle && (
                  <GroupListAction
                    title="Set admin title"
                    icon="pricetag-outline"
                    disabled={busy}
                    onPress={() => {
                      Keyboard.dismiss();
                      setError("");
                      setDraftAdminTitle(member.adminTitle || "");
                    }}
                  />
                )}
                {actions.assignRole && (
                  <GroupListAction
                    title="Manage custom roles"
                    icon="people-circle-outline"
                    disabled={busy || (!roleData && !roleLoadError)}
                    onPress={() => {
                      Keyboard.dismiss();
                      setError("");
                      setSilentRoleChange(true);
                      setDraftRoleIds([...currentMemberRoleIds]);
                    }}
                  />
                )}
                {actions.remove && (
                  <GroupListAction
                    title="Remove member"
                    icon="trash-outline"
                    disabled={busy}
                    onPress={() => {
                      Keyboard.dismiss();
                      setError("");
                      setConfirmRemoval(true);
                    }}
                  />
                )}
              </Dialog.Content>
            )}
            {editingTitle && (
              <Dialog.Content>
                <TextInput
                  label="Admin title (display only)"
                  mode="outlined"
                  value={draftAdminTitle}
                  maxLength={40}
                  onChangeText={setDraftAdminTitle}
                  placeholder="e.g. Coordinator"
                />
              </Dialog.Content>
            )}
            {choosingRole && (
              <Dialog.Content style={styles.roleDialogContent}>
                {roleLoadError ? (
                  <Text accessibilityRole="alert" style={{ color: colors.error }}>
                    {roleLoadError}
                  </Text>
                ) : !roleData ? (
                  <ActivityIndicator />
                ) : roleData.roles.length === 0 ? (
                  <Text>Create a role in Manage group roles first.</Text>
                ) : (
                  <>
                    <RoleOptions
                      roles={roleData.roles}
                      value={draftRoleIds}
                      emptyLabel="No custom roles"
                      multiSelect
                      disabled={busy}
                      onChange={setDraftRoleIds}
                    />
                    <View style={styles.switchRow}>
                      <Text
                        variant="bodyLarge"
                        style={[styles.switchLabel, { color: colors.onSurface }]}
                      >
                        Post message in chat
                      </Text>
                      <Switch
                        value={!silentRoleChange}
                        disabled={busy}
                        onValueChange={(postMessage) => {
                          Keyboard.dismiss();
                          setSilentRoleChange(!postMessage);
                        }}
                      />
                    </View>
                  </>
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
                {confirmRemoval || choosingRole || editingTitle
                  ? "Cancel"
                  : profile || (showAll && member)
                    ? "Back"
                    : "Close"}
              </Button>
              {editingTitle && (
                <Button
                  disabled={busy}
                  onPress={() => runAction("title", draftAdminTitle)}
                >
                  Save title
                </Button>
              )}
              {choosingRole && roleData?.roles.length > 0 && !roleLoadError && (
                <Button
                  onPress={saveMemberRoles}
                  disabled={
                    busy || arraysEqual(draftRoleIds, currentMemberRoleIds)
                  }
                >
                  Save roles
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
function GroupListAction({ title, titleStyle, icon, onPress, disabled }) {
  const { colors } = useTheme();
  return (
    <List.Item
      title={title}
      titleStyle={titleStyle}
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
  addMembersTitle: {
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  card: {
    marginHorizontal: 0,
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  dialog: { width: "90%", maxWidth: 460, alignSelf: "center" },
  roleDialogContent: { paddingBottom: 0 },
  memberRoles: {
    maxWidth: "44%",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 4,
  },
  customRole: { flexDirection: "row", alignItems: "center", gap: 6 },
  memberRow: { paddingHorizontal: 4, minHeight: 48 },
  empty: { paddingVertical: 16, textAlign: "center" },
  profile: { gap: 8, alignItems: "center" },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 16,
    marginBottom: 20,
    paddingHorizontal: 12,
    minHeight: 40,
  },
  switchLabel: { flex: 1 },
});
