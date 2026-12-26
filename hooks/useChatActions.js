import { fetchWithDatabaseRetry } from "../utils/databaseRetry";
import * as ImagePicker from "expo-image-picker";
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
} from "../services/wallpaperService";
import { getItem } from "../utils/storage";

// waits before the next server check
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// manages actions available for chat messages
export function useChatActions(id) {
  const [isChatMuted, setIsChatMuted] = useState(false);
  // Per-Chat Wallpaper State
  const [wallpaper, setWallpaper] = useState(() => getChatWallpaper(id));
  const [wallpaperModalVisible, setWallpaperModalVisible] = useState(false);
  const [savingWallpaper, setSavingWallpaper] = useState(false);

  useEffect(() => {
    if (!id) return;
    setWallpaper(getChatWallpaper(id));
    loadChatWallpaper(id).then(setWallpaper);
    return onChatWallpaperChange(id, setWallpaper);
  }, [id]);

  // fetches mute status
  const fetchMuteStatus = useCallback(
    async (tokenOverride) => {
      try {
        const storedSession = await getItem("user_session");
        const token = tokenOverride || JSON.parse(storedSession)?.token;
        const res = await fetchWithDatabaseRetry(
          `${API_URL}/api/notifications/mute/${id}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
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

  // opens the photo picker and saves the selected chat wallpaper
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

  // selects wallpaper preset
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

  // resets wallpaper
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

  // updates how long notifications are muted for this chat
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

  const handleMuteOptions = () => {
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

  return {
    isChatMuted,
    fetchMuteStatus,
    applyMute,
    handleMuteOptions,
    wallpaper,
    setWallpaper,
    wallpaperModalVisible,
    setWallpaperModalVisible,
    savingWallpaper,
    handlePickWallpaperPhoto,
    handleSelectWallpaperPreset,
    handleResetWallpaper,
  };
}
