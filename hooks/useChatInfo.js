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
  const [exitingGroup, setExitingGroup] = useState(false);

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
      socket?.on("group_member_removed", onRemoved);
      return () => socket?.off("group_member_removed", onRemoved);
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
        throw new Error(data?.error || "Failed to exit group.");
      }

      router.replace("/chats");
    } catch (err) {
      const message = err.message || "Failed to exit group.";
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.alert(message);
      } else {
        Alert.alert("Error", message);
      }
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
    isChatMuted,
    exitingGroup,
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
    handleViewSubmissions,
  };
}
