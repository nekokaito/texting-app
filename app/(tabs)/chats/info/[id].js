import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  ActivityIndicator,
  Button,
  Portal,
  Surface,
  useTheme,
} from "react-native-paper";

import { API_URL } from "../../../../constants/API";
import {
  pickDocumentFromDevice,
  pickMediaFromGallery,
} from "../../../../services/attachmentService";
import { uploadAttachmentToCloudinary } from "../../../../services/mediaService";
import {
  getChatWallpaper,
  loadChatWallpaper,
  onChatWallpaperChange,
  PRESET_WALLPAPERS,
  resetChatWallpaper,
  setChatWallpaperImage,
  setChatWallpaperPreset,
  syncChatWallpaperFromServer,
} from "../../../../services/wallpaperService";
import {
  handleSessionExpired,
  isTokenExpiredError,
} from "../../../../utils/authSession";
import { openDocumentInApp } from "../../../../utils/mediaUtils";
import { getItem } from "../../../../utils/storage";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default function ChatInfoPage() {
  const { id: rawId } = useLocalSearchParams();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;

  const router = useRouter();
  const theme = useTheme();
  const { colors } = theme;
  const { width: windowWidth, height: windowHeight } = Dimensions.get("window");

  const [loading, setLoading] = useState(true);
  const [chat, setChat] = useState(null);
  const [user, setUser] = useState(null);
  const [members, setMembers] = useState([]);
  const [userRole, setUserRole] = useState("MEMBER");
  const [error, setError] = useState(null);
  const [isChatMuted, setIsChatMuted] = useState(false);

  // Per-Chat Wallpaper State
  const [wallpaper, setWallpaper] = useState(() => getChatWallpaper(id));
  const [wallpaperModalVisible, setWallpaperModalVisible] = useState(false);
  const [savingWallpaper, setSavingWallpaper] = useState(false);

  useEffect(() => {
    if (!id) return;
    loadChatWallpaper(id).then(setWallpaper);
    return onChatWallpaperChange(id, setWallpaper);
  }, [id]);

  // Notices & Assignments State
  const [notices, setNotices] = useState([]);
  const [assignments, setAssignments] = useState([]);

  // Modals & Forms State
  const [noticeModalVisible, setNoticeModalVisible] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeContent, setNoticeContent] = useState("");
  const [noticeAttachments, setNoticeAttachments] = useState([]);
  const [postingNotice, setPostingNotice] = useState(false);

  const [assignmentModalVisible, setAssignmentModalVisible] = useState(false);
  const [assignmentTitle, setAssignmentTitle] = useState("");
  const [assignmentDesc, setAssignmentDesc] = useState("");
  const [assignmentAttachments, setAssignmentAttachments] = useState([]);
  const [postingAssignment, setPostingAssignment] = useState(false);

  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [submissionModalVisible, setSubmissionModalVisible] = useState(false);
  const [submissionFile, setSubmissionFile] = useState(null);
  const [submissionNote, setSubmissionNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Admin View Submissions State
  const [adminSubmissionsModalVisible, setAdminSubmissionsModalVisible] =
    useState(false);
  const [currentSubmissions, setCurrentSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  const loadChatInfo = useCallback(async () => {
    if (!id) {
      setError("Chat ID is missing.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const storedSession = await getItem("user_session");

      if (!storedSession) {
        await handleSessionExpired(router);
        return;
      }

      const session = JSON.parse(storedSession);
      const token = session.token;
      const currentUserId = session.userId || session.user?.userId;

      if (!token) {
        await handleSessionExpired(router);
        return;
      }

      const chatsResponse = await fetch(`${API_URL}/api/chats?limit=50&offset=0`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      const chatsData = await chatsResponse.json().catch(() => ({}));

      if (!chatsResponse.ok) {
        if (isTokenExpiredError(chatsResponse.status, chatsData?.error)) {
          await handleSessionExpired(router);
          return;
        }
        throw new Error(chatsData?.error || "Failed to load chat information.");
      }

      const chats = chatsData?.chats || [];
      const currentChat = chats.find(
        (item) => String(item.CHAT_ID) === String(id),
      );

      if (!currentChat) {
        throw new Error("Chat information not found.");
      }

      setChat(currentChat);
      if (currentChat.WALLPAPER) {
        syncChatWallpaperFromServer(id, currentChat.WALLPAPER).then(setWallpaper);
      }

      const chatType = currentChat.CHAT_TYPE || "DIRECT";
      const rawGroupType = String(
        currentChat.GROUP_TYPE || currentChat.groupType || "",
      ).toUpperCase();
      const showAcademicFeatures =
        chatType === "GROUP" &&
        (rawGroupType === "WORK" || rawGroupType === "STUDY");

      if (chatType === "DIRECT") {
        const otherUserId = currentChat.OTHER_USER_ID;
        if (!otherUserId) {
          throw new Error("The other user's ID was not found.");
        }

        const userResponse = await fetch(`${API_URL}/api/user/${otherUserId}`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        });

        const userData = await userResponse.json();

        if (!userResponse.ok || !userData?.user) {
          throw new Error(userData?.error || "Failed to load user information.");
        }

        setUser(userData.user);
        setMembers([]);
      } else {
        setUser(null);
        const membersRes = await fetch(`${API_URL}/api/chats/${id}/members`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (membersRes.ok) {
          const membersData = await membersRes.json();
          const memberList = membersData.members || [];
          setMembers(memberList);
          const me = memberList.find(
            (m) => String(m.userId) === String(currentUserId),
          );
          if (me) setUserRole(me.role);
        }
      }

      const tasks = [fetchMuteStatus(token)];
      if (showAcademicFeatures) {
        tasks.push(fetchNotices(token), fetchAssignments(token));
      } else {
        setNotices([]);
        setAssignments([]);
      }

      await Promise.all(tasks);
    } catch (err) {
      setError(err.message || "Failed to load chat information.");
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  useFocusEffect(
    useCallback(() => {
      loadChatInfo();
    }, [loadChatInfo]),
  );

  async function fetchNotices(tokenOverride) {
    try {
      const storedSession = await getItem("user_session");
      const token = tokenOverride || JSON.parse(storedSession)?.token;
      const res = await fetch(`${API_URL}/api/chats/${id}/notices`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setNotices(data.notices || []);
      }
    } catch (err) {
      console.error("Fetch notices error:", err);
    }
  }

  async function fetchAssignments(tokenOverride) {
    try {
      const storedSession = await getItem("user_session");
      const token = tokenOverride || JSON.parse(storedSession)?.token;
      const res = await fetch(`${API_URL}/api/chats/${id}/assignments`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAssignments(data.assignments || []);
      }
    } catch (err) {
      console.error("Fetch assignments error:", err);
    }
  }

  async function fetchMuteStatus(tokenOverride) {
    try {
      const storedSession = await getItem("user_session");
      const token = tokenOverride || JSON.parse(storedSession)?.token;
      const res = await fetch(`${API_URL}/api/notifications/mute/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setIsChatMuted(Boolean(data.isMuted));
      }
    } catch (err) {
      console.error("Fetch mute status error:", err);
    }
  }

  const handlePickWallpaperPhoto = async () => {
    try {
      // Close the overlay BEFORE launching PHPicker so iOS Limited Library
      // permission sheets never stack on top of an open modal overlay.
      setWallpaperModalVisible(false);
      await wait(250);

      if (Platform.OS !== "web") {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
            "Permission Required",
            "Please allow photo library access to choose a wallpaper.",
          );
          return;
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions?.Images ?? ["images"],
        allowsEditing: true,
        quality: 0.9,
      });

      if (result.canceled || !result.assets?.[0]?.uri) return;

      setSavingWallpaper(true);
      const updated = await setChatWallpaperImage(id, result.assets[0]);
      setWallpaper(updated);
    } catch (err) {
      Alert.alert("Wallpaper Error", err.message || "Could not set wallpaper.");
    } finally {
      setSavingWallpaper(false);
    }
  };

  const handleSelectWallpaperPreset = async (preset) => {
    try {
      setSavingWallpaper(true);
      const updated = await setChatWallpaperPreset(id, preset);
      setWallpaper(updated);
      setWallpaperModalVisible(false);
    } catch (err) {
      Alert.alert("Wallpaper Error", err.message || "Could not set wallpaper.");
    } finally {
      setSavingWallpaper(false);
    }
  };

  const handleResetWallpaper = async () => {
    try {
      setSavingWallpaper(true);
      const updated = await resetChatWallpaper(id);
      setWallpaper(updated);
      setWallpaperModalVisible(false);
    } catch (err) {
      Alert.alert(
        "Wallpaper Error",
        err.message || "Could not reset wallpaper.",
      );
    } finally {
      setSavingWallpaper(false);
    }
  };

  const handleMuteOptions = () => {
    const applyMute = async (muteOption) => {
      try {
        const storedSession = await getItem("user_session");
        const token = JSON.parse(storedSession)?.token;
        const res = await fetch(`${API_URL}/api/notifications/mute`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ chatId: Number(id), muteOption }),
        });
        if (res.ok) {
          setIsChatMuted(muteOption !== "unmute");
        } else {
          const errData = await res.json().catch(() => ({}));
          Alert.alert(
            "Error",
            errData.error || "Could not update mute settings.",
          );
        }
      } catch {
        Alert.alert("Error", "Could not update mute settings.");
      }
    };

    if (isChatMuted) {
      Alert.alert(
        "Notifications Muted",
        "Unmute notifications for this chat?",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Unmute", onPress: () => applyMute("unmute") },
        ],
      );
      return;
    }

    Alert.alert("Mute Notifications", "Choose mute duration:", [
      { text: "15 Minutes", onPress: () => applyMute("15m") },
      { text: "1 Hour", onPress: () => applyMute("1h") },
      { text: "2 Hours", onPress: () => applyMute("2h") },
      { text: "6 Hours", onPress: () => applyMute("6h") },
      { text: "Until I turn it back on", onPress: () => applyMute("off") },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const pickFileToList = async (setter) => {
    try {
      const picked = await pickDocumentFromDevice();
      if (picked) setter((prev) => [...prev, picked]);
    } catch (err) {
      Alert.alert("File Error", err.message || "Could not select file.");
    }
  };

  const pickMediaToList = async (setter) => {
    try {
      const picked = await pickMediaFromGallery();
      if (picked) setter((prev) => [...prev, picked]);
    } catch (err) {
      Alert.alert("Media Error", err.message || "Could not select media.");
    }
  };

  const handleOpenFile = async (fileUrl, fileName) => {
    if (!fileUrl) {
      Alert.alert("Error", "File URL is not available.");
      return;
    }
    await openDocumentInApp(fileUrl, fileName);
  };

  async function handleCreateNotice() {
    if (!noticeTitle.trim() || !noticeContent.trim()) {
      Alert.alert("Error", "Title and content are required.");
      return;
    }

    try {
      setPostingNotice(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession)?.token;

      const uploadedAttachments = [];
      for (const item of noticeAttachments) {
        const uploaded = await uploadAttachmentToCloudinary(item, token);
        uploadedAttachments.push(uploaded);
      }

      const res = await fetch(`${API_URL}/api/chats/${id}/notices`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: noticeTitle.trim(),
          content: noticeContent.trim(),
          attachments: uploadedAttachments,
        }),
      });

      if (res.ok) {
        setNoticeModalVisible(false);
        setNoticeTitle("");
        setNoticeContent("");
        setNoticeAttachments([]);
        fetchNotices(token);
      } else {
        const errData = await res.json();
        Alert.alert("Error", errData.error || "Failed to create notice.");
      }
    } catch (err) {
      Alert.alert("Error", err.message || "An unexpected error occurred.");
    } finally {
      setPostingNotice(false);
    }
  }

  async function handleCreateAssignment() {
    if (!assignmentTitle.trim()) {
      Alert.alert("Error", "Assignment title is required.");
      return;
    }

    try {
      setPostingAssignment(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession)?.token;

      const uploadedAttachments = [];
      for (const item of assignmentAttachments) {
        const uploaded = await uploadAttachmentToCloudinary(item, token);
        uploadedAttachments.push(uploaded);
      }

      const res = await fetch(`${API_URL}/api/chats/${id}/assignments`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: assignmentTitle.trim(),
          description: assignmentDesc.trim(),
          dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          attachments: uploadedAttachments,
        }),
      });

      if (res.ok) {
        setAssignmentModalVisible(false);
        setAssignmentTitle("");
        setAssignmentDesc("");
        setAssignmentAttachments([]);
        fetchAssignments(token);
      } else {
        const errData = await res.json();
        Alert.alert("Error", errData.error || "Failed to create assignment.");
      }
    } catch (err) {
      Alert.alert("Error", err.message || "An unexpected error occurred.");
    } finally {
      setPostingAssignment(false);
    }
  }

  async function handleSubmitAssignment() {
    if (!submissionFile) {
      Alert.alert("Error", "Please select a file to submit.");
      return;
    }

    try {
      setSubmitting(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession)?.token;

      const uploaded = await uploadAttachmentToCloudinary(
        submissionFile,
        token,
      );

      const res = await fetch(
        `${API_URL}/api/assignments/${selectedAssignment.assignmentId}/submit`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            fileUrl: uploaded.fileUrl,
            fileName: uploaded.fileName,
            fileType: uploaded.fileType,
            fileSize: uploaded.fileSize,
            note: submissionNote.trim(),
          }),
        },
      );

      if (res.ok) {
        setSubmissionModalVisible(false);
        setSubmissionFile(null);
        setSubmissionNote("");
        fetchAssignments(token);
      } else {
        const errData = await res.json();
        Alert.alert("Error", errData.error || "Failed to submit assignment.");
      }
    } catch (err) {
      Alert.alert("Error", err.message || "An unexpected error occurred.");
    } finally {
      setSubmitting(false);
    }
  }

  const handleViewSubmissions = async (assignmentId) => {
    try {
      setLoadingSubmissions(true);
      setAdminSubmissionsModalVisible(true);

      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession)?.token;

      const res = await fetch(
        `${API_URL}/api/assignments/${assignmentId}/submissions`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );

      if (res.ok) {
        const data = await res.json();
        setCurrentSubmissions(data.submissions || []);
      } else {
        Alert.alert("Error", "Failed to fetch student submissions.");
      }
    } catch {
      Alert.alert("Error", "An error occurred while fetching submissions.");
    } finally {
      setLoadingSubmissions(false);
    }
  };

  function getProfileImage() {
    if (chat?.CHAT_TYPE === "GROUP") return null;
    if (user?.profilePicture) return { uri: user.profilePicture };
    if (chat?.OTHER_PROFILE_PICTURE) return { uri: chat.OTHER_PROFILE_PICTURE };
    return null;
  }

  function handleAddMembers() {
    router.push({
      pathname: "/chats/add-members",
      params: { chatId: id },
    });
  }

  if (loading) {
    return (
      <>
        <Stack.Screen
          options={{
            title: "Info",
            headerBackTitleVisible: false,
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
          <Ionicons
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
  const isAdmin = userRole === "ADMIN" || userRole === "OWNER";

  const displayName = isGroup
    ? chat.TITLE || "Group Chat"
    : user?.fullName ||
      chat.DISPLAY_NAME ||
      chat.OTHER_FULL_NAME ||
      user?.username ||
      "Unknown User";

  const username = isGroup ? null : user?.username || chat.OTHER_USERNAME;
  const phoneNumber = isGroup ? null : user?.phoneNumber || null;
  const isOnline = isGroup
    ? false
    : user?.isOnline !== undefined
      ? user.isOnline
      : chat.OTHER_IS_ONLINE;

  const wallpaperSubtitle = savingWallpaper
    ? "Updating wallpaper..."
    : wallpaper?.type === "image"
      ? "Custom Photo"
      : wallpaper?.type === "color"
        ? wallpaper.label || "Custom Color"
        : "Default Pattern";

  return (
    <>
      <Stack.Screen
        options={{
          title: isGroup ? "Group Info" : "Info",
          headerBackTitleVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onBackground,
        }}
      />

      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {/* HEADER / PROFILE */}
        <Surface
          elevation={0}
          style={[styles.profileSection, { backgroundColor: colors.background }]}
        >
          {getProfileImage() ? (
            <Image source={getProfileImage()} style={styles.profileImage} />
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
              - {members.length} {members.length === 1 ? "member" : "members"}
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
                    backgroundColor: isOnline
                      ? "#34C759"
                      : colors.onSurfaceVariant,
                  },
                ]}
              />
              <Text
                style={[styles.statusText, { color: colors.onSurfaceVariant }]}
              >
                {isOnline ? "Online" : "Offline"}
              </Text>
            </View>
          )}
        </Surface>

        {/* NOTICES & ANNOUNCEMENTS (WORK & STUDY GROUPS ONLY) */}
        {isWorkOrStudyGroup && (
          <>
            <View style={styles.featuredHeaderRow}>
              <Pressable
                style={styles.featuredHeaderButton}
                onPress={() => router.push(`/chats/notices/${id}`)}
              >
                <View
                  style={[
                    styles.featuredIconCircle,
                    { backgroundColor: colors.primaryContainer },
                  ]}
                >
                  <Ionicons
                    name="megaphone"
                    size={20}
                    color={colors.onPrimaryContainer}
                  />
                </View>
                <Text
                  style={[
                    styles.featuredSectionTitle,
                    { color: colors.onBackground },
                  ]}
                >
                  Notices & Announcements
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.onSurfaceVariant}
                />
              </Pressable>

              {isAdmin && (
                <Button
                  compact
                  mode="contained-tonal"
                  onPress={() => setNoticeModalVisible(true)}
                >
                  + Add
                </Button>
              )}
            </View>

            <Surface
              elevation={2}
              style={[
                styles.featuredCard,
                {
                  backgroundColor: colors.surface,
                  borderLeftColor: colors.primary,
                },
              ]}
            >
              {notices.length === 0 ? (
                <Pressable
                  style={styles.featuredEmptyBox}
                  onPress={() => router.push(`/chats/notices/${id}`)}
                >
                  <Text
                    style={[
                      styles.featuredEmptyText,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    No notices posted yet. Tap to view all announcements.
                  </Text>
                </Pressable>
              ) : (
                <>
                  {notices.slice(0, 2).map((item, index) => (
                    <Pressable
                      key={item.noticeId || index}
                      onPress={() => router.push(`/chats/notices/${id}`)}
                    >
                      {index > 0 && (
                        <View
                          style={[
                            styles.featuredSeparator,
                            { backgroundColor: colors.outlineVariant },
                          ]}
                        />
                      )}
                      <View style={styles.featuredItem}>
                        <View style={styles.featuredItemTopRow}>
                          <Text
                            style={[
                              styles.featuredItemTitle,
                              { color: colors.onSurface },
                            ]}
                          >
                            {item.title}
                          </Text>
                          {item.createdBy && (
                            <Text
                              style={[
                                styles.featuredMetaText,
                                { color: colors.primary },
                              ]}
                            >
                              {item.createdBy}
                            </Text>
                          )}
                        </View>

                        <Text
                          numberOfLines={3}
                          style={[
                            styles.featuredItemBody,
                            { color: colors.onSurfaceVariant },
                          ]}
                        >
                          {item.content}
                        </Text>

                        {item.attachments &&
                          item.attachments.map((att, attIdx) => (
                            <Pressable
                              key={att.attachmentId || attIdx}
                              style={[
                                styles.attachmentChip,
                                { backgroundColor: colors.secondaryContainer },
                              ]}
                              onPress={() =>
                                handleOpenFile(
                                  att.filePath || att.fileUrl,
                                  att.fileName,
                                )
                              }
                            >
                              <Ionicons
                                name="document-attach-outline"
                                size={16}
                                color={colors.onSecondaryContainer}
                              />
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.attachmentChipText,
                                  { color: colors.onSecondaryContainer },
                                ]}
                              >
                                {att.fileName || "View Attachment"}
                              </Text>
                            </Pressable>
                          ))}
                      </View>
                    </Pressable>
                  ))}

                  <Pressable
                    style={[
                      styles.viewAllFooter,
                      { borderTopColor: colors.outlineVariant },
                    ]}
                    onPress={() => router.push(`/chats/notices/${id}`)}
                  >
                    <Text
                      style={[styles.viewAllText, { color: colors.primary }]}
                    >
                      View all notices ({notices.length})
                    </Text>
                    <Ionicons
                      name="arrow-forward"
                      size={16}
                      color={colors.primary}
                    />
                  </Pressable>
                </>
              )}
            </Surface>

            {/* ASSIGNMENTS (WORK & STUDY GROUPS ONLY) */}
            <View style={styles.featuredHeaderRow}>
              <Pressable
                style={styles.featuredHeaderButton}
                onPress={() => router.push(`/chats/assignments/${id}`)}
              >
                <View
                  style={[
                    styles.featuredIconCircle,
                    { backgroundColor: colors.tertiaryContainer },
                  ]}
                >
                  <Ionicons
                    name="document-text"
                    size={20}
                    color={colors.onTertiaryContainer}
                  />
                </View>
                <Text
                  style={[
                    styles.featuredSectionTitle,
                    { color: colors.onBackground },
                  ]}
                >
                  Assignments
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.onSurfaceVariant}
                />
              </Pressable>

              {isAdmin && (
                <Button
                  compact
                  mode="contained-tonal"
                  onPress={() => setAssignmentModalVisible(true)}
                >
                  + Create
                </Button>
              )}
            </View>

            <Surface
              elevation={2}
              style={[
                styles.featuredCard,
                {
                  backgroundColor: colors.surface,
                  borderLeftColor: colors.tertiary,
                },
              ]}
            >
              {assignments.length === 0 ? (
                <Pressable
                  style={styles.featuredEmptyBox}
                  onPress={() => router.push(`/chats/assignments/${id}`)}
                >
                  <Text
                    style={[
                      styles.featuredEmptyText,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    No assignments posted yet. Tap to view assignments page.
                  </Text>
                </Pressable>
              ) : (
                <>
                  {assignments.slice(0, 2).map((item, index) => (
                    <Pressable
                      key={item.assignmentId || index}
                      onPress={() => router.push(`/chats/assignments/${id}`)}
                    >
                      {index > 0 && (
                        <View
                          style={[
                            styles.featuredSeparator,
                            { backgroundColor: colors.outlineVariant },
                          ]}
                        />
                      )}
                      <View style={styles.featuredItem}>
                        <Text
                          style={[
                            styles.featuredItemTitle,
                            { color: colors.onSurface },
                          ]}
                        >
                          {item.title}
                        </Text>

                        {!!item.description && (
                          <Text
                            numberOfLines={3}
                            style={[
                              styles.featuredItemBody,
                              { color: colors.onSurfaceVariant },
                            ]}
                          >
                            {item.description}
                          </Text>
                        )}

                        {item.attachments &&
                          item.attachments.map((att, attIdx) => (
                            <Pressable
                              key={att.attachmentId || attIdx}
                              style={[
                                styles.attachmentChip,
                                { backgroundColor: colors.secondaryContainer },
                              ]}
                              onPress={() =>
                                handleOpenFile(
                                  att.filePath || att.fileUrl,
                                  att.fileName,
                                )
                              }
                            >
                              <Ionicons
                                name="document-attach-outline"
                                size={16}
                                color={colors.onSecondaryContainer}
                              />
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.attachmentChipText,
                                  { color: colors.onSecondaryContainer },
                                ]}
                              >
                                {att.fileName || "Question Attachment"}
                              </Text>
                            </Pressable>
                          ))}

                        {isAdmin ? (
                          <Button
                            mode="contained-tonal"
                            compact
                            icon="folder-open-outline"
                            style={{ marginTop: 10, alignSelf: "flex-start" }}
                            onPress={() =>
                              handleViewSubmissions(item.assignmentId)
                            }
                          >
                            View Submissions
                          </Button>
                        ) : item.userSubmission ? (
                          <View style={styles.submissionActionsRow}>
                            <Pressable
                              style={styles.submissionInfo}
                              onPress={() =>
                                handleOpenFile(
                                  item.userSubmission.fileUrl ||
                                    item.userSubmission.filePath,
                                  item.userSubmission.fileName,
                                )
                              }
                            >
                              <Ionicons
                                name="checkmark-circle"
                                size={18}
                                color="#34C759"
                              />
                              <Text style={styles.submittedText}>
                                Submitted: {item.userSubmission.fileName}
                              </Text>
                            </Pressable>

                            <Button
                              compact
                              mode="text"
                              onPress={() => {
                                setSelectedAssignment(item);
                                setSubmissionModalVisible(true);
                              }}
                            >
                              Resubmit
                            </Button>
                          </View>
                        ) : (
                          <Button
                            mode="contained"
                            compact
                            icon="upload-outline"
                            style={{ marginTop: 10, alignSelf: "flex-start" }}
                            onPress={() => {
                              setSelectedAssignment(item);
                              setSubmissionModalVisible(true);
                            }}
                          >
                            Submit Assignment
                          </Button>
                        )}
                      </View>
                    </Pressable>
                  ))}

                  <Pressable
                    style={[
                      styles.viewAllFooter,
                      { borderTopColor: colors.outlineVariant },
                    ]}
                    onPress={() => router.push(`/chats/assignments/${id}`)}
                  >
                    <Text
                      style={[styles.viewAllText, { color: colors.primary }]}
                    >
                      Open Assignments Page ({assignments.length})
                    </Text>
                    <Ionicons
                      name="arrow-forward"
                      size={16}
                      color={colors.primary}
                    />
                  </Pressable>
                </>
              )}
            </Surface>
          </>
        )}

        {/* GROUP MEMBERS */}
        {isGroup && (
          <>
            <Text
              style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}
            >
              Group Members ({members.length})
            </Text>
            <Surface
              elevation={1}
              style={[styles.card, { backgroundColor: colors.surface }]}
            >
              <Pressable style={styles.actionRow} onPress={handleAddMembers}>
                <Ionicons
                  name="person-add-outline"
                  size={24}
                  color={colors.primary}
                />
                <Text
                  style={[
                    styles.actionText,
                    { color: colors.primary, fontWeight: "600" },
                  ]}
                >
                  Add Members
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.onSurfaceVariant}
                />
              </Pressable>

              {members.map((member) => (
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
                        style={[
                          styles.memberName,
                          { color: colors.onSurface },
                        ]}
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
              ))}
            </Surface>
          </>
        )}

        {/* MEDIA, LINKS AND DOCS */}
        <Text
          style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}
        >
          Media, Links and Docs
        </Text>
        <Surface
          elevation={1}
          style={[styles.card, { backgroundColor: colors.surface }]}
        >
          <Pressable
            style={styles.infoRow}
            onPress={() => router.push(`/chats/media/${id}`)}
          >
            <Ionicons name="images-outline" size={24} color={colors.primary} />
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
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.onSurfaceVariant}
            />
          </Pressable>
        </Surface>

        {/* CHAT OPTIONS */}
        <Text
          style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}
        >
          Chat Settings
        </Text>
        <Surface
          elevation={1}
          style={[styles.card, { backgroundColor: colors.surface }]}
        >
          <Pressable style={styles.actionRow} onPress={handleMuteOptions}>
            <Ionicons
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
            <Ionicons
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
            onPress={() => router.push(`/chats/starred/${id}`)}
          >
            <Ionicons name="star-outline" size={24} color={colors.primary} />
            <Text style={[styles.actionText, { color: colors.onSurface }]}>
              Starred Messages
            </Text>
            <Ionicons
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
            onPress={() => setWallpaperModalVisible(true)}
          >
            <Ionicons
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
              <Ionicons
                name="chevron-forward"
                size={20}
                color={colors.onSurfaceVariant}
              />
            )}
          </Pressable>
        </Surface>

        {/* PRIVACY */}
        <Text
          style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}
        >
          Privacy and Security
        </Text>
        <Surface
          elevation={1}
          style={[styles.card, { backgroundColor: colors.surface }]}
        >
          <View style={styles.infoRow}>
            <Ionicons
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
            { backgroundColor: colors.surface, marginTop: 18 },
          ]}
        >
          {isGroup ? (
            <Pressable
              style={styles.actionRow}
              onPress={() =>
                Alert.alert("Exit Group", "Are you sure you want to exit?", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Exit", style: "destructive", onPress: () => {} },
                ])
              }
            >
              <Ionicons name="log-out-outline" size={24} color="#D9534F" />
              <Text style={[styles.actionText, styles.dangerText]}>
                Exit Group
              </Text>
            </Pressable>
          ) : (
            <>
              <Pressable
                style={styles.actionRow}
                onPress={() =>
                  Alert.alert(
                    `Block ${displayName}?`,
                    "This will later create a BLOCKED_USER record.",
                    [
                      { text: "Cancel", style: "cancel" },
                      { text: "Block", style: "destructive", onPress: () => {} },
                    ],
                  )
                }
              >
                <Ionicons name="ban-outline" size={24} color="#D9534F" />
                <Text style={[styles.actionText, styles.dangerText]}>
                  Block {displayName}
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
                onPress={() =>
                  Alert.alert(
                    "Report User",
                    "Reporting will be connected to the backend later.",
                  )
                }
              >
                <Ionicons name="flag-outline" size={24} color="#D9534F" />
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

      {/* PORTAL OVERLAYS (Avoids UIKit RCTModalHostView + PHPicker touch deadlock on iOS) */}
      <Portal>
        {/* CHAT WALLPAPER OVERLAY */}
        {wallpaperModalVisible && (
          <View
            style={[
              styles.modalOverlay,
              { width: windowWidth, height: windowHeight },
            ]}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() =>
                !savingWallpaper && setWallpaperModalVisible(false)
              }
            />
            <View
              style={[
                styles.modalContent,
                {
                  backgroundColor: colors.elevation?.level3 || colors.surface,
                  borderColor: colors.outlineVariant,
                },
              ]}
            >
              <View style={styles.wallpaperHeaderRow}>
                <Text
                  style={[
                    styles.modalTitle,
                    { color: colors.onSurface, marginBottom: 0 },
                  ]}
                >
                  Chat Wallpaper
                </Text>
                <Pressable
                  hitSlop={10}
                  disabled={savingWallpaper}
                  onPress={() => setWallpaperModalVisible(false)}
                  style={styles.modalCloseIconBtn}
                >
                  <Ionicons
                    name="close"
                    size={22}
                    color={colors.onSurfaceVariant}
                  />
                </Pressable>
              </View>

              <ScrollView
                bounces={false}
                showsVerticalScrollIndicator={false}
                style={{ flexShrink: 1 }}
                contentContainerStyle={{ paddingTop: 10, paddingBottom: 6 }}
              >
                <Text
                  style={{
                    fontSize: 13.5,
                    color: colors.onSurfaceVariant,
                    marginBottom: 14,
                    lineHeight: 19,
                  }}
                >
                  Choose a photo from your gallery or select a preset background
                  for this chat.
                </Text>

                {wallpaper?.type === "image" && wallpaper?.uri ? (
                  <View style={styles.wallpaperPreviewBox}>
                    <Image
                      source={{ uri: wallpaper.uri }}
                      style={styles.wallpaperPreviewImg}
                      resizeMode="cover"
                    />
                    <View style={styles.wallpaperPreviewTag}>
                      <Text style={styles.wallpaperPreviewTagText}>
                        Active Photo
                      </Text>
                    </View>
                  </View>
                ) : null}

                <Button
                  mode="contained"
                  icon="image-outline"
                  loading={savingWallpaper}
                  disabled={savingWallpaper}
                  onPress={handlePickWallpaperPhoto}
                  style={{ marginBottom: 14 }}
                >
                  Choose Photo from Gallery
                </Button>

                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: "600",
                    color: colors.onSurfaceVariant,
                    marginBottom: 8,
                  }}
                >
                  Quick Presets
                </Text>

                <View style={styles.presetGrid}>
                  {PRESET_WALLPAPERS.map((preset) => {
                    const isSelected =
                      (preset.type === "default" &&
                        wallpaper?.type === "default") ||
                      (preset.type === "color" &&
                        wallpaper?.type === "color" &&
                        wallpaper?.color === preset.color);

                    return (
                      <Pressable
                        key={preset.id}
                        disabled={savingWallpaper}
                        onPress={() => handleSelectWallpaperPreset(preset)}
                        style={[
                          styles.presetItem,
                          {
                            borderColor: isSelected
                              ? colors.primary
                              : colors.outlineVariant,
                            borderWidth: isSelected ? 2 : 1,
                          },
                        ]}
                      >
                        {preset.type === "default" ? (
                          <Image
                            source={require("../../../../assets/images/pattern.png")}
                            style={styles.presetSwatch}
                            resizeMode="repeat"
                          />
                        ) : (
                          <View
                            style={[
                              styles.presetSwatch,
                              { backgroundColor: preset.color },
                            ]}
                          />
                        )}
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 11.5,
                            fontWeight: isSelected ? "700" : "500",
                            color: colors.onSurface,
                            marginTop: 5,
                          }}
                        >
                          {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>

              <View
                style={[
                  styles.modalButtons,
                  {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.outlineVariant,
                    paddingTop: 12,
                    marginTop: 8,
                  },
                ]}
              >
                {wallpaper?.type !== "default" && (
                  <Button
                    disabled={savingWallpaper}
                    onPress={handleResetWallpaper}
                  >
                    Reset Default
                  </Button>
                )}
                <Button
                  mode="contained-tonal"
                  disabled={savingWallpaper}
                  onPress={() => setWallpaperModalVisible(false)}
                >
                  Close
                </Button>
              </View>
            </View>
          </View>
        )}

        {/* CREATE NOTICE OVERLAY */}
        {noticeModalVisible && (
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={[
              styles.modalOverlay,
              { width: windowWidth, height: windowHeight },
            ]}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => !postingNotice && setNoticeModalVisible(false)}
            />
            <View
              style={[
                styles.modalContent,
                {
                  backgroundColor: colors.elevation?.level3 || colors.surface,
                  borderColor: colors.outlineVariant,
                },
              ]}
            >
              <ScrollView
                bounces={false}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                  New Notice & Announcement
                </Text>
                <TextInput
                  placeholder="Announcement Title"
                  placeholderTextColor={colors.onSurfaceVariant}
                  value={noticeTitle}
                  onChangeText={setNoticeTitle}
                  style={[
                    styles.input,
                    { color: colors.onSurface, borderColor: colors.outline },
                  ]}
                />
                <TextInput
                  placeholder="Write your announcement details..."
                  placeholderTextColor={colors.onSurfaceVariant}
                  value={noticeContent}
                  onChangeText={setNoticeContent}
                  multiline
                  style={[
                    styles.input,
                    {
                      color: colors.onSurface,
                      borderColor: colors.outline,
                      height: 96,
                      textAlignVertical: "top",
                    },
                  ]}
                />

                <View style={styles.attachBtnRow}>
                  <Button
                    mode="outlined"
                    icon="file-document-outline"
                    style={{ flex: 1 }}
                    onPress={() => pickFileToList(setNoticeAttachments)}
                  >
                    Attach File
                  </Button>
                  <Button
                    mode="outlined"
                    icon="image-outline"
                    style={{ flex: 1 }}
                    onPress={() => pickMediaToList(setNoticeAttachments)}
                  >
                    Photo / Video
                  </Button>
                </View>

                {noticeAttachments.length > 0 && (
                  <View style={styles.selectedFilesBox}>
                    {noticeAttachments.map((file, idx) => (
                      <View
                        key={`${file.name}-${idx}`}
                        style={[
                          styles.selectedFileChip,
                          { backgroundColor: colors.secondaryContainer },
                        ]}
                      >
                        <Ionicons
                          name="attach"
                          size={15}
                          color={colors.onSecondaryContainer}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.selectedFileText,
                            { color: colors.onSecondaryContainer },
                          ]}
                        >
                          {file.name}
                        </Text>
                        <Pressable
                          onPress={() =>
                            setNoticeAttachments((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                        >
                          <Ionicons
                            name="close-circle"
                            size={17}
                            color={colors.onSecondaryContainer}
                          />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.modalButtons}>
                  <Button
                    disabled={postingNotice}
                    onPress={() => setNoticeModalVisible(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    mode="contained"
                    loading={postingNotice}
                    disabled={postingNotice}
                    onPress={handleCreateNotice}
                  >
                    Publish
                  </Button>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        )}

        {/* CREATE ASSIGNMENT OVERLAY */}
        {assignmentModalVisible && (
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={[
              styles.modalOverlay,
              { width: windowWidth, height: windowHeight },
            ]}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() =>
                !postingAssignment && setAssignmentModalVisible(false)
              }
            />
            <View
              style={[
                styles.modalContent,
                {
                  backgroundColor: colors.elevation?.level3 || colors.surface,
                  borderColor: colors.outlineVariant,
                },
              ]}
            >
              <ScrollView
                bounces={false}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                  New Assignment
                </Text>
                <TextInput
                  placeholder="Assignment Title"
                  placeholderTextColor={colors.onSurfaceVariant}
                  value={assignmentTitle}
                  onChangeText={setAssignmentTitle}
                  style={[
                    styles.input,
                    { color: colors.onSurface, borderColor: colors.outline },
                  ]}
                />
                <TextInput
                  placeholder="Instructions..."
                  placeholderTextColor={colors.onSurfaceVariant}
                  value={assignmentDesc}
                  onChangeText={setAssignmentDesc}
                  multiline
                  style={[
                    styles.input,
                    {
                      color: colors.onSurface,
                      borderColor: colors.outline,
                      height: 96,
                      textAlignVertical: "top",
                    },
                  ]}
                />

                <View style={styles.attachBtnRow}>
                  <Button
                    mode="outlined"
                    icon="file-document-outline"
                    style={{ flex: 1 }}
                    onPress={() => pickFileToList(setAssignmentAttachments)}
                  >
                    Attach PDF / File
                  </Button>
                  <Button
                    mode="outlined"
                    icon="image-outline"
                    style={{ flex: 1 }}
                    onPress={() => pickMediaToList(setAssignmentAttachments)}
                  >
                    Photo / Video
                  </Button>
                </View>

                {assignmentAttachments.length > 0 && (
                  <View style={styles.selectedFilesBox}>
                    {assignmentAttachments.map((file, idx) => (
                      <View
                        key={`${file.name}-${idx}`}
                        style={[
                          styles.selectedFileChip,
                          { backgroundColor: colors.secondaryContainer },
                        ]}
                      >
                        <Ionicons
                          name="attach"
                          size={15}
                          color={colors.onSecondaryContainer}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.selectedFileText,
                            { color: colors.onSecondaryContainer },
                          ]}
                        >
                          {file.name}
                        </Text>
                        <Pressable
                          onPress={() =>
                            setAssignmentAttachments((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                        >
                          <Ionicons
                            name="close-circle"
                            size={17}
                            color={colors.onSecondaryContainer}
                          />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.modalButtons}>
                  <Button
                    disabled={postingAssignment}
                    onPress={() => setAssignmentModalVisible(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    mode="contained"
                    loading={postingAssignment}
                    disabled={postingAssignment}
                    onPress={handleCreateAssignment}
                  >
                    Post
                  </Button>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        )}

        {/* SUBMIT ASSIGNMENT OVERLAY */}
        {submissionModalVisible && (
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={[
              styles.modalOverlay,
              { width: windowWidth, height: windowHeight },
            ]}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => !submitting && setSubmissionModalVisible(false)}
            />
            <View
              style={[
                styles.modalContent,
                {
                  backgroundColor: colors.elevation?.level3 || colors.surface,
                  borderColor: colors.outlineVariant,
                },
              ]}
            >
              <ScrollView
                bounces={false}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                  Submit Assignment
                </Text>
                <Text
                  style={{
                    marginBottom: 12,
                    color: colors.onSurfaceVariant,
                    fontWeight: "600",
                  }}
                >
                  {selectedAssignment?.title}
                </Text>

                <View style={styles.attachBtnRow}>
                  <Button
                    mode="outlined"
                    icon="upload"
                    style={{ flex: 1 }}
                    onPress={async () => {
                      const picked = await pickDocumentFromDevice();
                      if (picked) setSubmissionFile(picked);
                    }}
                  >
                    Select File
                  </Button>
                  <Button
                    mode="outlined"
                    icon="image-outline"
                    style={{ flex: 1 }}
                    onPress={async () => {
                      const picked = await pickMediaFromGallery();
                      if (picked) setSubmissionFile(picked);
                    }}
                  >
                    Photo / Video
                  </Button>
                </View>

                {submissionFile && (
                  <View
                    style={[
                      styles.selectedFileChip,
                      {
                        backgroundColor: colors.secondaryContainer,
                        marginTop: 10,
                      },
                    ]}
                  >
                    <Ionicons
                      name="document-attach-outline"
                      size={16}
                      color={colors.onSecondaryContainer}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.selectedFileText,
                        { color: colors.onSecondaryContainer },
                      ]}
                    >
                      {submissionFile.name}
                    </Text>
                    <Pressable onPress={() => setSubmissionFile(null)}>
                      <Ionicons
                        name="close-circle"
                        size={17}
                        color={colors.onSecondaryContainer}
                      />
                    </Pressable>
                  </View>
                )}

                <TextInput
                  placeholder="Notes for instructor (optional)"
                  placeholderTextColor={colors.onSurfaceVariant}
                  value={submissionNote}
                  onChangeText={setSubmissionNote}
                  style={[
                    styles.input,
                    {
                      color: colors.onSurface,
                      borderColor: colors.outline,
                      marginTop: 12,
                    },
                  ]}
                />

                <View style={styles.modalButtons}>
                  <Button
                    disabled={submitting}
                    onPress={() => setSubmissionModalVisible(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    mode="contained"
                    loading={submitting}
                    disabled={submitting}
                    onPress={handleSubmitAssignment}
                  >
                    Submit
                  </Button>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        )}

        {/* ADMIN SUBMISSIONS OVERLAY */}
        {adminSubmissionsModalVisible && (
          <View
            style={[
              styles.modalOverlay,
              { width: windowWidth, height: windowHeight },
            ]}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setAdminSubmissionsModalVisible(false)}
            />
            <View
              style={[
                styles.modalContent,
                {
                  backgroundColor: colors.elevation?.level3 || colors.surface,
                  borderColor: colors.outlineVariant,
                },
              ]}
            >
              <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                Student Submissions
              </Text>

              {loadingSubmissions ? (
                <ActivityIndicator
                  style={{ marginVertical: 20 }}
                  color={colors.primary}
                />
              ) : currentSubmissions.length === 0 ? (
                <Text
                  style={{ marginVertical: 15, color: colors.onSurfaceVariant }}
                >
                  No submissions received yet.
                </Text>
              ) : (
                <ScrollView style={{ maxHeight: 320, marginVertical: 10 }}>
                  {currentSubmissions.map((sub, idx) => (
                    <View
                      key={sub.submissionId || idx}
                      style={{ marginBottom: 12 }}
                    >
                      {idx > 0 && (
                        <View
                          style={[
                            styles.separator,
                            {
                              backgroundColor: colors.outlineVariant,
                              marginBottom: 8,
                            },
                          ]}
                        />
                      )}
                      <Text
                        style={{ fontWeight: "bold", color: colors.onSurface }}
                      >
                        {sub.studentName || sub.userName || "Student"}
                      </Text>
                      {!!sub.note && (
                        <Text
                          style={{
                            fontSize: 13,
                            color: colors.onSurfaceVariant,
                            marginVertical: 2,
                          }}
                        >
                          Note: {sub.note}
                        </Text>
                      )}
                      <Pressable
                        style={[styles.attachmentChip, { marginTop: 6 }]}
                        onPress={() =>
                          handleOpenFile(
                            sub.fileUrl || sub.filePath,
                            sub.fileName,
                          )
                        }
                      >
                        <Ionicons
                          name="download-outline"
                          size={18}
                          color={colors.primary}
                        />
                        <Text
                          style={[
                            styles.attachmentChipText,
                            { color: colors.primary },
                          ]}
                        >
                          {sub.fileName || "Download Submission"}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              )}

              <View style={styles.modalButtons}>
                <Button onPress={() => setAdminSubmissionsModalVisible(false)}>
                  Close
                </Button>
              </View>
            </View>
          </View>
        )}
      </Portal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  contentContainer: { paddingBottom: 40 },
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
  profileSection: { alignItems: "center", paddingTop: 22, paddingBottom: 20 },
  profileImage: { width: 104, height: 104, borderRadius: 52, marginBottom: 12 },
  name: { fontSize: 24, fontWeight: "700" },
  memberCountSubtitle: { fontSize: 14, fontWeight: "500", marginTop: 4 },
  username: { fontSize: 15, marginTop: 3 },
  phone: { fontSize: 15, marginTop: 5 },
  statusContainer: { flexDirection: "row", alignItems: "center", marginTop: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  statusText: { fontSize: 13 },

  featuredHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 10,
  },
  featuredHeaderButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginRight: 8,
  },
  featuredIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  featuredSectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  featuredCard: {
    marginHorizontal: 14,
    borderRadius: 14,
    borderLeftWidth: 4,
    overflow: "hidden",
  },
  featuredEmptyBox: {
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  featuredEmptyText: {
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  featuredItem: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  featuredItemTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  featuredItemTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 23,
  },
  featuredMetaText: {
    fontSize: 12,
    fontWeight: "600",
  },
  featuredItemBody: {
    fontSize: 15,
    fontWeight: "400",
    lineHeight: 21,
    marginTop: 6,
  },
  featuredSeparator: {
    height: StyleSheet.hairlineWidth,
  },
  viewAllFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  viewAllText: {
    fontSize: 14,
    fontWeight: "700",
  },
  attachmentChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 10,
  },
  attachmentChipText: {
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
  attachBtnRow: {
    flexDirection: "row",
    gap: 8,
  },
  selectedFilesBox: {
    marginTop: 10,
    gap: 6,
  },
  selectedFileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  selectedFileText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  submissionActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
  },
  submissionInfo: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  submittedText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#34C759",
  },

  sectionTitle: {
    fontSize: 14,
    fontWeight: "600",
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 8,
  },
  card: { marginHorizontal: 0, paddingHorizontal: 16, borderRadius: 0 },
  infoRow: { minHeight: 62, flexDirection: "row", alignItems: "center" },
  infoContent: { flex: 1, marginLeft: 15 },
  infoTitle: { fontSize: 16 },
  infoValue: { fontSize: 13, marginTop: 3 },
  actionRow: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 15,
  },
  actionText: { flex: 1, fontSize: 16 },
  dangerText: { color: "#D9534F" },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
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
  footer: { textAlign: "center", fontSize: 12, marginTop: 25 },
  modalOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
    zIndex: 1000,
  },
  modalContent: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    maxHeight: "82%",
    overflow: "hidden",
  },
  wallpaperHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalCloseIconBtn: {
    padding: 4,
    borderRadius: 16,
  },
  modalTitle: { fontSize: 18, fontWeight: "700", marginBottom: 14 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 12 },
  modalButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
  },
  wallpaperPreviewBox: {
    height: 110,
    borderRadius: 10,
    overflow: "hidden",
    marginBottom: 12,
    position: "relative",
  },
  wallpaperPreviewImg: {
    width: "100%",
    height: "100%",
  },
  wallpaperPreviewTag: {
    position: "absolute",
    bottom: 8,
    left: 8,
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  wallpaperPreviewTagText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
  },
  presetGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  presetItem: {
    width: "31%",
    borderRadius: 10,
    padding: 6,
    alignItems: "center",
  },
  presetSwatch: {
    width: "100%",
    height: 44,
    borderRadius: 6,
    overflow: "hidden",
  },
});