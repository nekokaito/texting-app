import GroupRoleSettings from "../../../../components/chat-info/GroupRoleSettings";
import AppIcon from "../../../../components/AppIcon";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import {
  ActivityIndicator,
  Button,
  Portal,
  Snackbar,
  Surface,
  useTheme,
} from "react-native-paper";

import AcademicModals from "../../../../components/chat-info/AcademicModals";
import ChatInfoHeader from "../../../../components/chat-info/ChatInfoHeader";
import ChatWallpaperModal from "../../../../components/chat-info/ChatWallpaperModal";
import GroupAcademicSection from "../../../../components/chat-info/GroupAcademicSection";
import GroupDetailsDialog from "../../../../components/chat-info/GroupDetailsDialog";
import GroupMembersSection from "../../../../components/chat-info/GroupMembersSection";
import { useChatInfo } from "../../../../hooks/useChatInfo";
import { updateGroupProfile } from "../../../../services/chatService";
import {
  pickProfilePicture,
  uploadProfilePicture,
} from "../../../../utils/profilePicture";

// brings together chat settings and group details
export default function ChatInfoPage() {
  const { id: rawId } = useLocalSearchParams();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;

  const router = useRouter();
  const { colors } = useTheme();

  const {
    loading,
    chat,
    user,
    isOnline,
    members,
    userRole,
    groupSession,
    setChat,
    setMembers,
    error,
    exitError,
    isChatMuted,
    exitingGroup,
    blockingUser,
    blockedByMe,
    wallpaper,
    wallpaperModalVisible,
    setWallpaperModalVisible,
    savingWallpaper,
    notices,
    assignments,
    loadChatInfo,
    fetchNotices,
    fetchAssignments,
    handlePickWallpaperPhoto,
    handleSelectWallpaperPreset,
    handleResetWallpaper,
    handleMuteOptions,
    handleExitGroup,
    toggleBlockUser,
  } = useChatInfo(id);

  // Academic Modal Visibility State
  const [noticeModalVisible, setNoticeModalVisible] = useState(false);
  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [submissionModalVisible, setSubmissionModalVisible] = useState(false);
  const [editingDescription, setEditingDescription] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [roleRevision, setRoleRevision] = useState(0);
  const [photoError, setPhotoError] = useState("");

  if (loading) {
    return (
      <>
        <Stack.Screen
          options={{
            title: "Info",
            headerBackTitleVisible: false,
            headerShadowVisible: false,
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.onBackground,
          }}
        />
        <View
          style={[
            styles.loadingContainer,
            { backgroundColor: colors.background },
          ]}
        >
          <ActivityIndicator
            size="large"
            animating={true}
            color={colors.primary}
          />
          <Text
            style={[styles.loadingText, { color: colors.onSurfaceVariant }]}
          >
            Loading information...
          </Text>
        </View>
      </>
    );
  }

  if (error || !chat) {
    return (
      <>
        <Stack.Screen
          options={{
            title: "Info",
            headerBackTitleVisible: false,
            headerShadowVisible: false,
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.onBackground,
          }}
        />
        <View
          style={[
            styles.errorContainer,
            { backgroundColor: colors.background },
          ]}
        >
          <AppIcon
            name="alert-circle-outline"
            size={50}
            color={colors.onSurfaceVariant}
          />
          <Text style={[styles.errorText, { color: colors.onSurfaceVariant }]}>
            {error || "Chat information not found."}
          </Text>
          <Button
            mode="contained"
            onPress={loadChatInfo}
            style={styles.retryButton}
            contentStyle={styles.retryButtonContent}
          >
            Try Again
          </Button>
        </View>
      </>
    );
  }

  const isGroup = chat.CHAT_TYPE === "GROUP";
  const rawGroupType = String(
    chat.GROUP_TYPE || chat.groupType || "",
  ).toUpperCase();
  const isWorkOrStudyGroup =
    isGroup && (rawGroupType === "WORK" || rawGroupType === "STUDY");
  const isAdmin = userRole === "ADMIN";
  const canEditGroup = isGroup && isAdmin && !!groupSession;

  // applies group update
  const applyGroupUpdate = (fields) =>
    setChat((current) => ({ ...current, ...fields }));

  // open the picker directly from the camera button, as on the profile screen
  const changeGroupPhoto = async () => {
    setPhotoError("");
    setSavingPhoto(true);
    try {
      const photo = await pickProfilePicture();
      if (!photo) return;
      const profilePicture = await uploadProfilePicture(photo);
      const fields = await updateGroupProfile(
        chat.CHAT_ID,
        groupSession.token,
        { profilePicture },
      );
      applyGroupUpdate(fields);
    } catch (err) {
      setPhotoError(err.message || "Unable to update the group photo.");
    } finally {
      setSavingPhoto(false);
    }
  };

  const displayName = isGroup
    ? chat.TITLE || "Group Chat"
    : user?.fullName ||
    chat.DISPLAY_NAME ||
    chat.OTHER_FULL_NAME ||
    user?.username ||
    "Unknown User";

  const username = isGroup ? null : user?.username || chat.OTHER_USERNAME;
  const phoneNumber = isGroup ? null : user?.phoneNumber || null;
  const wallpaperSubtitle = savingWallpaper
    ? "Updating wallpaper..."
    : wallpaper?.type === "image"
      ? "Custom Photo"
      : wallpaper?.type === "color"
        ? wallpaper.label || "Custom Color"
        : "Default";

  return (
    <>
      <Stack.Screen
        options={{
          title: isGroup ? "Group Info" : "Info",
          headerBackTitleVisible: false,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onBackground,
        }}
      />

      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
      >
        {/* HEADER / PROFILE */}
        <ChatInfoHeader
          chat={chat}
          user={user}
          isGroup={isGroup}
          isWorkOrStudyGroup={isWorkOrStudyGroup}
          rawGroupType={rawGroupType}
          membersCount={members.length}
          displayName={displayName}
          username={username}
          phoneNumber={phoneNumber}
          isOnline={isOnline}
          onEditPhoto={canEditGroup ? changeGroupPhoto : undefined}
          savingPhoto={savingPhoto}
          onEditDescription={
            canEditGroup
              ? () => {
                  Keyboard.dismiss();
                  setEditingDescription(true);
                }
              : undefined
          }
        />

        {/* NOTICES & ASSIGNMENTS (WORK & STUDY GROUPS ONLY) */}
        {isWorkOrStudyGroup && (
          <GroupAcademicSection
            chatId={id}
            groupType={rawGroupType}
            isAdmin={isAdmin}
            notices={notices}
            assignments={assignments}
            onOpenNoticeModal={() => {
              Keyboard.dismiss();
              setNoticeModalVisible(true);
            }}
            onOpenAssignmentModal={() => {
              Keyboard.dismiss();
              router.push({
                pathname: "/chats/assignments/manage",
                params: { chatId: id, groupType: rawGroupType },
              });
            }}
            onViewSubmissions={(assignmentId, item) => {
              Keyboard.dismiss();
              router.push({
                pathname: `/chats/assignments/submissions/${assignmentId}`,
                params: {
                  chatId: id,
                  groupType: rawGroupType,
                  ...(item?.title ? { title: item.title } : {}),
                },
              });
            }}
            onOpenSubmitModal={(item) => {
              Keyboard.dismiss();
              setSelectedAssignment(item);
              setSubmissionModalVisible(true);
            }}
          />
        )}

        {canEditGroup && (
          <GroupRoleSettings
            key={`group-roles:${id}`}
            chatId={id}
            token={groupSession.token}
            restrictMessaging={
              chat.RESTRICT_MESSAGING === "Y" || chat.restrictMessaging === true
            }
            onMessagingRestrictionChanged={(next) =>
              applyGroupUpdate({
                RESTRICT_MESSAGING: next ? "Y" : "N",
                restrictMessaging: next,
              })
            }
            onRolesChanged={() => setRoleRevision((revision) => revision + 1)}
          />
        )}

        {/* GROUP MEMBERS */}
        {isGroup && groupSession && (
          <GroupMembersSection
            key={`group-members:${id}`}
            chatId={id}
            roleRevision={roleRevision}
            members={members}
            userRole={userRole}
            compactTop={canEditGroup}
            {...groupSession}
            setMembers={setMembers}
          />
        )}

        {/* MEDIA, LINKS AND DOCS */}
        <Text style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}>
          Shared Content
        </Text>
        <Surface
          elevation={1}
          style={[styles.card, { backgroundColor: colors.surface }]}
        >
          <Pressable
            style={styles.infoRow}
            onPress={() => {
              Keyboard.dismiss();
              router.push(`/chats/media/${id}`);
            }}
          >
            <AppIcon name="images-outline" size={24} color={colors.primary} />
            <View style={styles.infoContent}>
              <Text style={[styles.infoTitle, { color: colors.onSurface }]}>
                Media, Links and Docs
              </Text>
              <Text
                style={[styles.infoValue, { color: colors.onSurfaceVariant }]}
              >
                Photos, videos, shared links & documents
              </Text>
            </View>
            <AppIcon
              name="chevron-forward"
              size={20}
              color={colors.onSurfaceVariant}
            />
          </Pressable>
          <View
            style={[
              styles.separator,
              { backgroundColor: colors.outlineVariant },
            ]}
          />

          <Pressable
            style={styles.actionRow}
            onPress={() => {
              Keyboard.dismiss();
              router.push(`/chats/starred/${id}`);
            }}
          >
            <AppIcon name="star-outline" size={24} color={colors.primary} />
            <Text style={[styles.actionText, { color: colors.onSurface }]}>
              Starred Messages
            </Text>
            <AppIcon
              name="chevron-forward"
              size={20}
              color={colors.onSurfaceVariant}
            />
          </Pressable>
        </Surface>

        {/* CHAT OPTIONS */}
        <Text style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}>
          Chat Settings
        </Text>
        <Surface
          elevation={1}
          style={[styles.card, { backgroundColor: colors.surface }]}
        >
          <Pressable
            style={styles.actionRow}
            onPress={() => {
              Keyboard.dismiss();
              handleMuteOptions();
            }}
          >
            <AppIcon
              name={
                isChatMuted
                  ? "notifications-off-outline"
                  : "notifications-outline"
              }
              size={24}
              color={colors.primary}
            />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, color: colors.onSurface }}>
                Notifications
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  color: colors.onSurfaceVariant,
                  marginTop: 2,
                }}
              >
                {isChatMuted ? "Muted" : "On"}
              </Text>
            </View>
            <AppIcon
              name="chevron-forward"
              size={20}
              color={colors.onSurfaceVariant}
            />
          </Pressable>

          <View
            style={[
              styles.separator,
              { backgroundColor: colors.outlineVariant },
            ]}
          />

          <Pressable
            disabled={savingWallpaper}
            style={styles.actionRow}
            onPress={() => {
              Keyboard.dismiss();
              setWallpaperModalVisible(true);
            }}
          >
            <AppIcon
              name="color-palette-outline"
              size={24}
              color={colors.primary}
            />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, color: colors.onSurface }}>
                Chat Wallpaper
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  color: colors.onSurfaceVariant,
                  marginTop: 2,
                }}
              >
                {wallpaperSubtitle}
              </Text>
            </View>
            {savingWallpaper ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <AppIcon
                name="chevron-forward"
                size={20}
                color={colors.onSurfaceVariant}
              />
            )}
          </Pressable>
        </Surface>

        {/* PRIVACY */}
        <Text style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}>
          Privacy and Security
        </Text>
        <Surface
          elevation={1}
          style={[styles.card, { backgroundColor: colors.surface }]}
        >
          <View style={styles.infoRow}>
            <AppIcon
              name="lock-closed-outline"
              size={24}
              color={colors.primary}
            />
            <View style={styles.infoContent}>
              <Text style={[styles.infoTitle, { color: colors.onSurface }]}>
                Encryption
              </Text>
              <Text
                style={[styles.infoValue, { color: colors.onSurfaceVariant }]}
              >
                Messages are protected.
              </Text>
            </View>
          </View>
        </Surface>

        {/* DANGER SECTION */}
        <Surface
          elevation={1}
          style={[
            styles.card,
            { backgroundColor: colors.surface, marginTop: 12 },
          ]}
        >
          {isGroup ? (
            <>
              {!!exitError && (
                <View
                  accessibilityRole="alert"
                  style={[
                    styles.exitWarning,
                    { backgroundColor: colors.errorContainer },
                  ]}
                >
                  <AppIcon
                    name="warning-outline"
                    size={18}
                    color={colors.onErrorContainer}
                  />
                  <Text
                    style={[
                      styles.exitWarningText,
                      { color: colors.onErrorContainer },
                    ]}
                  >
                    {exitError}
                  </Text>
                </View>
              )}
              <Pressable
                disabled={exitingGroup}
                style={styles.actionRow}
                onPress={() => {
                  Keyboard.dismiss();
                  handleExitGroup();
                }}
              >
                {exitingGroup ? (
                  <ActivityIndicator size="small" color="#D9534F" />
                ) : (
                  <AppIcon name="log-out-outline" size={24} color="#D9534F" />
                )}
                <Text style={[styles.actionText, styles.dangerText]}>
                  {exitingGroup ? "Exiting Group..." : "Exit Group"}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable
                disabled={blockingUser || !(chat.OTHER_USER_ID || user?.userId)}
                style={styles.actionRow}
                onPress={() => {
                  Keyboard.dismiss();
                  const targetId = chat.OTHER_USER_ID || user?.userId;
                  const title = blockedByMe
                    ? `Unblock ${displayName}?`
                    : `Block ${displayName}?`;
                  const message = blockedByMe
                    ? "This contact will be able to text you again."
                    : "This contact will not be able to text you anymore.";
                  const actionLabel = blockedByMe ? "Unblock" : "Block";
                  const confirmAction = () =>
                    toggleBlockUser(targetId, !blockedByMe);

                  if (Platform.OS === "web" && typeof window !== "undefined") {
                    if (window.confirm(`${title}\n\n${message}`)) {
                      confirmAction();
                    }
                    return;
                  }

                  Alert.alert(title, message, [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: actionLabel,
                      style: blockedByMe ? "default" : "destructive",
                      onPress: confirmAction,
                    },
                  ]);
                }}
              >
                {blockingUser ? (
                  <ActivityIndicator
                    size="small"
                    color={blockedByMe ? colors.primary : "#D9534F"}
                  />
                ) : (
                  <AppIcon
                    name={
                      blockedByMe ? "checkmark-circle-outline" : "ban-outline"
                    }
                    size={24}
                    color={blockedByMe ? colors.primary : "#D9534F"}
                  />
                )}
                <Text
                  style={[
                    styles.actionText,
                    blockedByMe ? { color: colors.primary } : styles.dangerText,
                  ]}
                >
                  {blockingUser
                    ? blockedByMe
                      ? "Unblocking..."
                      : "Blocking..."
                    : blockedByMe
                      ? `Unblock ${displayName}`
                      : `Block ${displayName}`}
                </Text>
              </Pressable>

              <View
                style={[
                  styles.separator,
                  { backgroundColor: colors.outlineVariant },
                ]}
              />

              <Pressable
                style={styles.actionRow}
                onPress={() => {
                  Keyboard.dismiss();
                  Alert.alert(
                    "Report User",
                    "Reporting will be connected to the backend later.",
                  );
                }}
              >
                <AppIcon name="flag-outline" size={24} color="#D9534F" />
                <Text style={[styles.actionText, styles.dangerText]}>
                  Report User
                </Text>
              </Pressable>
            </>
          )}
        </Surface>

        <Text style={[styles.footer, { color: colors.onSurfaceVariant }]}>
          End-to-end protected conversation
        </Text>
      </ScrollView>

      {/* PORTAL OVERLAYS */}
      {canEditGroup && editingDescription && (
        <GroupDetailsDialog
          chat={chat}
          token={groupSession.token}
          onSave={applyGroupUpdate}
          onClose={() => setEditingDescription(false)}
        />
      )}
      <Portal>
        <Snackbar visible={!!photoError} onDismiss={() => setPhotoError("")}>
          {photoError}
        </Snackbar>
        <ChatWallpaperModal
          visible={wallpaperModalVisible}
          wallpaper={wallpaper}
          savingWallpaper={savingWallpaper}
          onClose={() => setWallpaperModalVisible(false)}
          onPickPhoto={handlePickWallpaperPhoto}
          onSelectPreset={handleSelectWallpaperPreset}
          onReset={handleResetWallpaper}
        />

        <AcademicModals
          chatId={id}
          groupType={rawGroupType}
          roleToken={groupSession?.token}
          noticeModalVisible={noticeModalVisible}
          onCloseNoticeModal={() => setNoticeModalVisible(false)}
          onNoticeCreated={fetchNotices}
          submissionModalVisible={submissionModalVisible}
          selectedAssignment={selectedAssignment}
          onCloseSubmissionModal={() => {
            setSubmissionModalVisible(false);
            setSelectedAssignment(null);
          }}
          onAssignmentSubmitted={fetchAssignments}
        />
      </Portal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  contentContainer: {
    alignSelf: "center",
    width: "94%",
    maxWidth: 640,
    paddingTop: 8,
    paddingBottom: 40,
  },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 12, fontSize: 15 },
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 30,
  },
  errorText: { fontSize: 16, textAlign: "center", marginTop: 15 },
  retryButton: { marginTop: 20, borderRadius: 20 },
  retryButtonContent: { height: 42 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 10,
  },
  card: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: 16 },
  infoRow: {
    minHeight: 64,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  infoContent: { flex: 1, marginLeft: 15 },
  infoTitle: { fontSize: 16 },
  infoValue: { fontSize: 13, marginTop: 3 },
  actionRow: {
    minHeight: 56,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 15,
  },
  actionText: { flex: 1, fontSize: 16 },
  dangerText: { color: "#D9534F" },
  exitWarning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 8,
  },
  exitWarningText: { flex: 1, fontSize: 13, lineHeight: 18 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 39 },
  footer: { textAlign: "center", fontSize: 12, marginTop: 25 },
});