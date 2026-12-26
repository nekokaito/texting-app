import { API_URL } from "../constants/API";
import { getItem, saveItem } from "../utils/storage";
import { uploadAttachmentToCloudinary } from "./mediaService";

const WALLPAPER_KEY_PREFIX = "chat_wallpaper_v2_";
const wallpapersByChat = new Map();
const loadedChats = new Set();
const listenersByChat = new Map();

export const PRESET_WALLPAPERS = [
  { id: "default", type: "default", label: "Default" },
  { id: "midnight", type: "color", color: "#0F172A", label: "Midnight" },
  { id: "obsidian", type: "color", color: "#12101C", label: "Deep Violet" },
  { id: "forest", type: "color", color: "#0F241D", label: "Dark Pine" },
  { id: "sand", type: "color", color: "#EFEAE2", label: "Classic Sand" },
  { id: "mist", type: "color", color: "#E8EEF5", label: "Soft Mist" },
];

// builds the cache key for a chat
function getChatKey(chatId) {
  return String(chatId || "");
}

// gets storage key
function getStorageKey(chatId) {
  return `${WALLPAPER_KEY_PREFIX}${getChatKey(chatId)}`;
}

// notifies chat listeners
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

// gets chat wallpaper
export function getChatWallpaper(chatId) {
  const key = getChatKey(chatId);
  if (!key) return { type: "default" };
  return wallpapersByChat.get(key) || { type: "default" };
}

// parses wallpaper payload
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

// saves the wallpaper choice on this device
async function persistChatWallpaperLocal(chatId, config) {
  const key = getChatKey(chatId);
  if (!key) return;

  const storageKey = getStorageKey(key);
  const serialized = JSON.stringify(config);

  try {
    await saveItem(storageKey, serialized);
  } catch (err) {
    console.warn(
      "[Wallpaper] Failed to persist local chat wallpaper:",
      err?.message,
    );
  }
}

// loads chat wallpaper
export async function loadChatWallpaper(chatId) {
  const key = getChatKey(chatId);
  if (!key) return { type: "default" };

  if (loadedChats.has(key) && wallpapersByChat.has(key)) {
    return wallpapersByChat.get(key);
  }

  try {
    const raw = await getItem(getStorageKey(key));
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

// updates the local wallpaper using the server's value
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

// gets wallpaper token
async function getWallpaperToken(token) {
  if (token) return token;
  const rawSession = await getItem("user_session");
  const sessionToken = rawSession ? JSON.parse(rawSession)?.token : null;
  if (!sessionToken)
    throw new Error("Sign in to change this chat's wallpaper.");
  return sessionToken;
}

// saves the wallpaper on the server before updating local state
async function saveChatWallpaper(chatId, config, tokenOverride) {
  const token = await getWallpaperToken(tokenOverride);
  const response = await fetch(`${API_URL}/api/chats/${chatId}/wallpaper`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ wallpaper: config }),
  });
  const result = await response.json();
  if (!response.ok || !result.success || !result.wallpaper) {
    throw new Error(result.error || "Could not save the chat wallpaper.");
  }

  return syncChatWallpaperFromServer(chatId, result.wallpaper);
}

// sets chat wallpaper image
export async function setChatWallpaperImage(chatId, pickedAsset, token) {
  const key = getChatKey(chatId);
  const pickedUri =
    typeof pickedAsset === "string" ? pickedAsset : pickedAsset?.uri;
  if (!key || !pickedUri) return getChatWallpaper(key);

  const authToken = await getWallpaperToken(token);
  let uri = pickedUri;
  if (!/^https?:\/\//i.test(uri)) {
    const uploaded = await uploadAttachmentToCloudinary(
      {
        uri: pickedUri,
        name: pickedAsset.fileName || "wallpaper.jpg",
        mimeType: pickedAsset.mimeType || "image/jpeg",
        kind: "image",
      },
      authToken,
    );
    uri = uploaded?.fileUrl;
    if (!uri) throw new Error("Could not upload the chat wallpaper.");
  }

  return saveChatWallpaper(key, { type: "image", uri }, authToken);
}

// sets chat wallpaper preset
export async function setChatWallpaperPreset(chatId, preset, token) {
  const key = getChatKey(chatId);
  if (!key) return { type: "default" };
  if (!preset || preset.type === "default")
    return resetChatWallpaper(key, token);

  return saveChatWallpaper(
    key,
    {
      type: "color",
      color: preset.color,
      label: preset.label,
    },
    token,
  );
}

// resets chat wallpaper
export async function resetChatWallpaper(chatId, token) {
  const key = getChatKey(chatId);
  if (!key) return { type: "default" };
  return saveChatWallpaper(key, { type: "default" }, token);
}
