import { fetchWithDatabaseRetry } from "../utils/databaseRetry";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Platform } from "react-native";

import { API_URL } from "../constants/API";
import {
  handleSessionExpired,
  isTokenExpiredError,
} from "../utils/authSession";
import { getItem } from "../utils/storage";

import { syncChatWallpaperFromServer } from "../services/wallpaperService";
import { subscribeToChatPresence } from "../services/chatPresence";
import { getSocket } from "../services/socket";
import { blockUser, unblockUser } from "../services/userService";
import { useChatActions } from "./useChatActions";

// loads chat details and manages group actions
export function useChatInfo(id) {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [chat, setChat] = useState(null);
  const [user, setUser] = useState(null);
  const [presence, setPresence] = useState(null);
  const [members, setMembers] = useState([]);
  const [groupSession, setGroupSession] = useState(null);
  const [userRole, setUserRole] = useState("MEMBER");
  const [error, setError] = useState(null);
  const [exitError, setExitError] = useState("");
  const [exitingGroup, setExitingGroup] = useState(false);
  const [blockingUser, setBlockingUser] = useState(false);

  const {
    isChatMuted,
    fetchMuteStatus,
    handleMuteOptions,
    wallpaper,
    setWallpaper,
    wallpaperModalVisible,
    setWallpaperModalVisible,
    savingWallpaper,
    handlePickWallpaperPhoto,
    handleSelectWallpaperPreset,
    handleResetWallpaper,
  } = useChatActions(id);

  // Notices & Assignments State
  const [notices, setNotices] = useState([]);
  const [assignments, setAssignments] = useState([]);

  // Admin View Submissions State
  const [adminSubmissionsModalVisible, setAdminSubmissionsModalVisible] =
    useState(false);
  const [currentSubmissions, setCurrentSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  // fetches notices
  const fetchNotices = useCallback(
    async (tokenOverride) => {
      try {
        const storedSession = await getItem("user_session");
        const token = tokenOverride || JSON.parse(storedSession)?.token;
        const res = await fetchWithDatabaseRetry(
          `${API_URL}/api/chats/${id}/notices`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (res.ok) {
          const data = await res.json();
          setNotices(data.notices || []);
        }
      } catch (err) {
        console.error("Fetch notices error:", err);
      }
    },
    [id],
  );

  // fetches assignments
  const fetchAssignments = useCallback(
    async (tokenOverride) => {
      try {
        const storedSession = await getItem("user_session");
        const token = tokenOverride || JSON.parse(storedSession)?.token;
        const res = await fetchWithDatabaseRetry(
          `${API_URL}/api/chats/${id}/assignments`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (res.ok) {
          const data = await res.json();
          setAssignments(data.assignments || []);
        }
      } catch (err) {
        console.error("Fetch assignments error:", err);
      }
    },
    [id],
  );

  // loads conversation details and group membership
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

      const chatsResponse = await fetchWithDatabaseRetry(
        `${API_URL}/api/chats?chatId=${encodeURIComponent(id)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        },
      );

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
        syncChatWallpaperFromServer(id, currentChat.WALLPAPER).then(
          setWallpaper,
        );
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

        const userResponse = await fetchWithDatabaseRetry(
          `${API_URL}/api/user/${otherUserId}`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          },
        );

        const userData = await userResponse.json();

        if (!userResponse.ok || !userData?.user) {
          throw new Error(
            userData?.error || "Failed to load user information.",
          );
        }

        setUser(userData.user);
        setMembers([]);
      } else {
        setUser(null);
        const membersRes = await fetchWithDatabaseRetry(
          `${API_URL}/api/chats/${id}/members`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        const membersData = await membersRes.json();
        if (!membersRes.ok)
          throw new Error(membersData.error || "Failed to load group members.");
        const memberList = membersData.members || [];
        const me = memberList.find(
          (m) => String(m.userId) === String(currentUserId),
        );
        setMembers(memberList);
        setUserRole(me?.role || currentChat.MY_ROLE || "MEMBER");
        setGroupSession({ token, currentUserId });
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
  }, [
    id,
    router,
    fetchMuteStatus,
    fetchNotices,
    fetchAssignments,
    setWallpaper,
  ]);

  useFocusEffect(
    useCallback(() => {
      loadChatInfo();
      const socket = getSocket();
      const onRemoved = ({ chatId }) => {
        if (String(chatId) === String(id)) router.replace("/chats");
      };
      const onBlockUpdated = ({ blockerId, blockedUserId, blocked }) => {
        setChat((current) => {
          if (!current || current.CHAT_TYPE === "GROUP") return current;
          const peerId = String(current.OTHER_USER_ID);
          if (peerId === String(blockedUserId)) {
            setUser((u) =>
              u && String(u.userId) === peerId
                ? { ...u, blockedByMe: blocked }
                : u,
            );
            return {
              ...current,
              BLOCKED_BY_ME: blocked,
              blockedByMe: blocked,
              IS_BLOCKED: blocked || Boolean(current.BLOCKED_BY_OTHER),
              isBlocked: blocked || Boolean(current.BLOCKED_BY_OTHER),
            };
          }
          if (peerId === String(blockerId)) {
            setUser((u) =>
              u && String(u.userId) === peerId
                ? { ...u, blockedByOther: blocked }
                : u,
            );
            return {
              ...current,
              BLOCKED_BY_OTHER: blocked,
              blockedByOther: blocked,
              IS_BLOCKED: blocked || Boolean(current.BLOCKED_BY_ME),
              isBlocked: blocked || Boolean(current.BLOCKED_BY_ME),
            };
          }
          return current;
        });
      };
      socket?.on("group_member_removed", onRemoved);
      socket?.on("user_block_updated", onBlockUpdated);
      return () => {
        socket?.off("group_member_removed", onRemoved);
        socket?.off("user_block_updated", onBlockUpdated);
      };
    }, [id, loadChatInfo, router]),
  );

  const otherUserId = chat?.CHAT_TYPE !== "GROUP" ? chat?.OTHER_USER_ID : null;
  useFocusEffect(
    useCallback(() => {
      setPresence(null);
      const socket = getSocket();
      if (!socket || !otherUserId) return;

      return subscribeToChatPresence(socket, otherUserId, (online) => {
        setPresence({ userId: otherUserId, online });
      });
    }, [otherUserId]),
  );

  // leaves the group and updates navigation
  const performExitGroup = async () => {
    if (!id || exitingGroup) return;

    try {
      setExitingGroup(true);
      setExitError("");

      const storedSession = await getItem("user_session");
      if (!storedSession) {
        await handleSessionExpired(router);
        return;
      }

      const session = JSON.parse(storedSession);
      const token = session?.token || session?.accessToken || session?.jwt;
      if (!token) {
        await handleSessionExpired(router);
        return;
      }

      const res = await fetch(`${API_URL}/api/chats/${id}/leave`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (isTokenExpiredError(res.status, data?.error)) {
          await handleSessionExpired(router);
          return;
        }
        const err = new Error(data?.error || "Failed to exit group.");
        if (data?.code) err.code = data.code;
        throw err;
      }

      router.replace("/chats");
    } catch (err) {
      const message = err.message || "Failed to exit group.";
      setExitError(message);
    } finally {
      setExitingGroup(false);
    }
  };

  const handleExitGroup = () => {
    if (exitingGroup) return;

    if (Platform.OS === "web" && typeof window !== "undefined") {
      if (window.confirm("Are you sure you want to exit this group?")) {
        performExitGroup();
      }
      return;
    }

    Alert.alert("Exit Group", "Are you sure you want to exit?", [
      { text: "Cancel", style: "cancel" },
      { text: "Exit", style: "destructive", onPress: performExitGroup },
    ]);
  };

  // blocks or unblocks the peer in a direct chat
  const toggleBlockUser = async (targetUserId, shouldBlock) => {
    if (!targetUserId || blockingUser) return;
    try {
      setBlockingUser(true);
      const storedSession = await getItem("user_session");
      if (!storedSession) {
        await handleSessionExpired(router);
        return;
      }
      const session = JSON.parse(storedSession);
      const token = session?.token || session?.accessToken || session?.jwt;
      if (!token) {
        await handleSessionExpired(router);
        return;
      }
      const result = shouldBlock
        ? await blockUser(targetUserId, token)
        : await unblockUser(targetUserId, token);
      const nextBlocked = Boolean(result.blocked);
      setChat((current) =>
        current
          ? {
              ...current,
              BLOCKED_BY_ME: nextBlocked,
              blockedByMe: nextBlocked,
              IS_BLOCKED: nextBlocked || Boolean(current.BLOCKED_BY_OTHER),
              isBlocked: nextBlocked || Boolean(current.BLOCKED_BY_OTHER),
            }
          : current,
      );
      setUser((current) =>
        current ? { ...current, blockedByMe: nextBlocked } : current,
      );
    } catch (err) {
      if (isTokenExpiredError(err.status, err.message)) {
        await handleSessionExpired(router);
        return;
      }
      const message =
        err.message ||
        (shouldBlock
          ? "Unable to block this contact."
          : "Unable to unblock this contact.");
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.alert(message);
      } else {
        Alert.alert("Error", message);
      }
    } finally {
      setBlockingUser(false);
    }
  };

  const handleViewSubmissions = async (assignmentId) => {
    try {
      setLoadingSubmissions(true);
      setAdminSubmissionsModalVisible(true);

      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession)?.token;

      const res = await fetchWithDatabaseRetry(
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

  return {
    loading,
    chat,
    user,
    isOnline:
      Boolean(otherUserId) &&
      (presence?.userId === otherUserId
        ? presence.online
        : chat.OTHER_IS_ONLINE === "Y" || chat.OTHER_IS_ONLINE === true),
    members,
    userRole,
    groupSession,
    setChat,
    setMembers,
    error,
    exitError,
    setExitError,
    isChatMuted,
    exitingGroup,
    blockingUser,
    blockedByMe: Boolean(chat?.BLOCKED_BY_ME || user?.blockedByMe),
    blockedByOther: Boolean(chat?.BLOCKED_BY_OTHER || user?.blockedByOther),
    wallpaper,
    wallpaperModalVisible,
    setWallpaperModalVisible,
    savingWallpaper,
    notices,
    assignments,
    adminSubmissionsModalVisible,
    setAdminSubmissionsModalVisible,
    currentSubmissions,
    loadingSubmissions,
    loadChatInfo,
    fetchNotices,
    fetchAssignments,
    handlePickWallpaperPhoto,
    handleSelectWallpaperPreset,
    handleResetWallpaper,
    handleMuteOptions,
    handleExitGroup,
    toggleBlockUser,
    handleViewSubmissions,
  };
}
