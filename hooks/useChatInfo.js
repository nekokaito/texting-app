import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Platform } from "react-native";

import { API_URL } from "../constants/API";
import {
  getChatWallpaper,
  loadChatWallpaper,
  onChatWallpaperChange,
  resetChatWallpaper,
  setChatWallpaperImage,
  setChatWallpaperPreset,
  syncChatWallpaperFromServer,
} from "../services/wallpaperService";
import {
  handleSessionExpired,
  isTokenExpiredError,
} from "../utils/authSession";
import { getItem } from "../utils/storage";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function useChatInfo(id) {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [chat, setChat] = useState(null);
  const [user, setUser] = useState(null);
  const [members, setMembers] = useState([]);
  const [userRole, setUserRole] = useState("MEMBER");
  const [error, setError] = useState(null);
  const [isChatMuted, setIsChatMuted] = useState(false);
  const [exitingGroup, setExitingGroup] = useState(false);

  // Per-Chat Wallpaper State
  const [wallpaper, setWallpaper] = useState(() => getChatWallpaper(id));
  const [wallpaperModalVisible, setWallpaperModalVisible] = useState(false);
  const [savingWallpaper, setSavingWallpaper] = useState(false);

  // Notices & Assignments State
  const [notices, setNotices] = useState([]);
  const [assignments, setAssignments] = useState([]);

  // Admin View Submissions State
  const [adminSubmissionsModalVisible, setAdminSubmissionsModalVisible] =
    useState(false);
  const [currentSubmissions, setCurrentSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  useEffect(() => {
    if (!id) return;
    loadChatWallpaper(id).then(setWallpaper);
    return onChatWallpaperChange(id, setWallpaper);
  }, [id]);

  const fetchNotices = useCallback(
    async (tokenOverride) => {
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
    },
    [id],
  );

  const fetchAssignments = useCallback(
    async (tokenOverride) => {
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
    },
    [id],
  );

  const fetchMuteStatus = useCallback(
    async (tokenOverride) => {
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
    },
    [id],
  );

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
  }, [id, router, fetchMuteStatus, fetchNotices, fetchAssignments]);

  useFocusEffect(
    useCallback(() => {
      loadChatInfo();
    }, [loadChatInfo]),
  );

  const handlePickWallpaperPhoto = async () => {
    try {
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

  return {
    loading,
    chat,
    user,
    members,
    userRole,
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