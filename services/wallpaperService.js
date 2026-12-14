import * as FileSystem from "expo-file-system";
import { Platform } from "react-native";

import { API_URL } from "../constants/API";
import * as storage from "../utils/storage";
import { uploadAttachmentToCloudinary } from "./mediaService";
import { getSocket } from "./socket";

const WALLPAPER_KEY_PREFIX = "chat_wallpaper_v2_";
const wallpapersByChat = new Map();
const loadedChats = new Set();
const listenersByChat = new Map();

export const PRESET_WALLPAPERS = [
  { id: "default", type: "default", label: "Default Pattern" },
  { id: "midnight", type: "color", color: "#0F172A", label: "Midnight" },
  { id: "obsidian", type: "color", color: "#12101C", label: "Deep Violet" },
  { id: "forest", type: "color", color: "#0F241D", label: "Dark Pine" },
  { id: "sand", type: "color", color: "#EFEAE2", label: "Classic Sand" },
  { id: "mist", type: "color", color: "#E8EEF5", label: "Soft Mist" },
];

function getChatKey(chatId) {
  return String(chatId || "");
}

function getStorageKey(chatId) {
  return `${WALLPAPER_KEY_PREFIX}${getChatKey(chatId)}`;
}

function notifyChatListeners(chatId, wallpaper) {
  const key = getChatKey(chatId);
  const set = listenersByChat.get(key);
  if (!set) return;
  for (const cb of set) {
    try {
      cb(wallpaper);
    } catch {}
  }
}

export function onChatWallpaperChange(chatId, callback) {
  const key = getChatKey(chatId);
  if (!key || typeof callback !== "function") return () => {};

  if (!listenersByChat.has(key)) {
    listenersByChat.set(key, new Set());
  }
  const set = listenersByChat.get(key);
  set.add(callback);

  return () => {
    set.delete(callback);
    if (set.size === 0) {
      listenersByChat.delete(key);
    }
  };
}

export function getChatWallpaper(chatId) {
  const key = getChatKey(chatId);
  if (!key) return { type: "default" };
  return wallpapersByChat.get(key) || { type: "default" };
}

function parseWallpaperPayload(raw) {
  if (!raw) return null;
  if (typeof raw === "object" && raw.type) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.type) return parsed;
    } catch {
      if (raw.startsWith("http")) {
        return { type: "image", uri: raw };
      }
      if (raw.startsWith("#")) {
        return { type: "color", color: raw, label: "Custom" };
      }
    }
  }
  return null;
}

async function persistChatWallpaperLocal(chatId, config) {
  const key = getChatKey(chatId);
  if (!key) return;

  const storageKey = getStorageKey(key);
  const serialized = JSON.stringify(config);

  if (Platform.OS === "web" && typeof window !== "undefined") {
    try {
      window.localStorage?.setItem(storageKey, serialized);
    } catch {}
  }

  try {
    if (typeof storage.setItem === "function") {
      await storage.setItem(storageKey, serialized);
    }
  } catch (err) {
    console.warn("[Wallpaper] Failed to persist local chat wallpaper:", err?.message);
  }
}

export async function loadChatWallpaper(chatId) {
  const key = getChatKey(chatId);
  if (!key) return { type: "default" };

  if (loadedChats.has(key) && wallpapersByChat.has(key)) {
    return wallpapersByChat.get(key);
  }

  try {
    const storageKey = getStorageKey(key);
    let raw = null;

    if (Platform.OS === "web" && typeof window !== "undefined") {
      raw = window.localStorage?.getItem(storageKey);
    }
    if (!raw && typeof storage.getItem === "function") {
      raw = await storage.getItem(storageKey);
    }

    const parsed = parseWallpaperPayload(raw);
    if (parsed) {
      wallpapersByChat.set(key, parsed);
    } else if (!wallpapersByChat.has(key)) {
      wallpapersByChat.set(key, { type: "default" });
    }
  } catch (err) {
    console.warn("[Wallpaper] Failed to load chat wallpaper:", err?.message);
  } finally {
    loadedChats.add(key);
  }

  return wallpapersByChat.get(key) || { type: "default" };
}

export async function syncChatWallpaperFromServer(chatId, serverWallpaper) {
  const key = getChatKey(chatId);
  if (!key) return null;

  const parsed = parseWallpaperPayload(serverWallpaper);
  if (!parsed) return getChatWallpaper(key);

  const existing = wallpapersByChat.get(key);
  const isSame =
    existing &&
    existing.type === parsed.type &&
    existing.uri === parsed.uri &&
    existing.color === parsed.color;

  wallpapersByChat.set(key, parsed);
  loadedChats.add(key);
  await persistChatWallpaperLocal(key, parsed);

  if (!isSame) {
    notifyChatListeners(key, parsed);
  }

  return parsed;
}

async function broadcastAndSaveChatWallpaper(chatId, config, tokenOverride) {
  const key = getChatKey(chatId);
  if (!key) return;

  try {
    const socket = getSocket();
    if (socket) {
      socket.emit("update_chat_wallpaper", {
        chatId: Number(key),
        wallpaper: config,
      });
    }
  } catch {}

  try {
    let token = tokenOverride;
    if (!token && typeof storage.getItem === "function") {
      const rawSession = await storage.getItem("user_session");
      token = rawSession ? JSON.parse(rawSession)?.token : null;
    }

    if (!token) return;

    await fetch(`${API_URL}/api/chats/${key}/wallpaper`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ wallpaper: config }),
    }).catch(() => {});
  } catch (err) {
    console.warn("[Wallpaper] Server sync skipped:", err?.message);
  }
}

export async function setChatWallpaperImage(chatId, pickedAsset, token) {
  const key = getChatKey(chatId);
  const pickedUri =
    typeof pickedAsset === "string" ? pickedAsset : pickedAsset?.uri;

  if (!key || !pickedUri) return getChatWallpaper(key);

  let finalUri = String(pickedUri);

  // Upload to Cloudinary so other participants in this chat also receive the image
  if (!finalUri.startsWith("http")) {
    try {
      let authToken = token;
      if (!authToken && typeof storage.getItem === "function") {
        const rawSession = await storage.getItem("user_session");
        authToken = rawSession ? JSON.parse(rawSession)?.token : null;
      }

      if (authToken) {
        const filePayload =
          typeof pickedAsset === "object"
            ? {
                uri: pickedAsset.uri,
                name: pickedAsset.fileName || "wallpaper.jpg",
                mimeType: pickedAsset.mimeType || "image/jpeg",
                kind: "image",
              }
            : {
                uri: finalUri,
                name: "wallpaper.jpg",
                mimeType: "image/jpeg",
                kind: "image",
              };

        const uploaded = await uploadAttachmentToCloudinary(
          filePayload,
          authToken,
        );
        if (uploaded?.fileUrl) {
          finalUri = uploaded.fileUrl;
        }
      }
    } catch (uploadErr) {
      console.warn(
        "[Wallpaper] Cloudinary upload failed, falling back to local copy:",
        uploadErr?.message,
      );
    }
  }

  // Local fallback copy if upload failed on mobile
  if (
    Platform.OS !== "web" &&
    FileSystem?.documentDirectory &&
    !finalUri.startsWith("http")
  ) {
    try {
      const cleanPath = finalUri.split("?")[0];
      const extMatch = cleanPath.match(/\.(jpg|jpeg|png|webp|heic)$/i);
      const ext = extMatch ? extMatch[0].toLowerCase() : ".jpg";
      const destUri = `${FileSystem.documentDirectory}chat_wallpaper_${key}_${Date.now()}${ext}`;

      await FileSystem.copyAsync({
        from: finalUri,
        to: destUri,
      });
      finalUri = destUri;
    } catch {}
  }

  const nextConfig = { type: "image", uri: finalUri };
  wallpapersByChat.set(key, nextConfig);
  loadedChats.add(key);
  await persistChatWallpaperLocal(key, nextConfig);
  notifyChatListeners(key, nextConfig);
  await broadcastAndSaveChatWallpaper(key, nextConfig, token);

  return nextConfig;
}

export async function setChatWallpaperPreset(chatId, preset, token) {
  const key = getChatKey(chatId);
  if (!key) return { type: "default" };

  if (!preset || preset.type === "default") {
    return resetChatWallpaper(key, token);
  }

  const nextConfig = {
    type: "color",
    color: preset.color,
    label: preset.label,
  };

  wallpapersByChat.set(key, nextConfig);
  loadedChats.add(key);
  await persistChatWallpaperLocal(key, nextConfig);
  notifyChatListeners(key, nextConfig);
  await broadcastAndSaveChatWallpaper(key, nextConfig, token);

  return nextConfig;
}

export async function resetChatWallpaper(chatId, token) {
  const key = getChatKey(chatId);
  if (!key) return { type: "default" };

  const nextConfig = { type: "default" };
  wallpapersByChat.set(key, nextConfig);
  loadedChats.add(key);
  await persistChatWallpaperLocal(key, nextConfig);
  notifyChatListeners(key, nextConfig);
  await broadcastAndSaveChatWallpaper(key, nextConfig, token);

  return nextConfig;
}