import * as FileSystem from "expo-file-system";
import { Image } from "expo-image";
import { Image as RNImage, Platform } from "react-native";

import { API_URL } from "../constants/API";
import {
  handleSessionExpired,
  isJwtTokenExpired,
  isTokenExpiredError,
  onSessionExpired,
} from "../utils/authSession";
import { getProxyMediaUrl } from "../utils/mediaUtils";
import { getItem } from "../utils/storage";

const CACHE_VERSION = "v1";
const DISK_CACHE_PATH =
  Platform.OS !== "web" && FileSystem?.documentDirectory
    ? `${FileSystem.documentDirectory}chat_preload_${CACHE_VERSION}.json`
    : null;

const PRELOAD_CHAT_LIMIT = 10;
const PRELOAD_MESSAGES_LIMIT = 25;

const VIDEO_EXT_REGEX =
  /\.(mp4|mov|m4v|webm|mkv|avi|3gp|3g2|wmv|flv|mpeg|mpg|ts|hevc)(\?|$)/i;
const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|gif|webp|heic|heif|bmp|svg)(\?|$)/i;

// Instant 0ms synchronous in-memory caches
let cachedChatList = [];
const cachedMessagesByChat = new Map();
const sharedAspectRatioCache = new Map();
let activeSessionKey = null;
let preloadInFlight = false;
let hydratedOnce = false;

export function unwrapMediaUrl(rawUrl) {
  const str = String(rawUrl || "").trim();
  if (!str) return "";
  const match = str.match(/[?&]url=([^&]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  return str;
}

export function toDisplayableImageUrl(rawUrl, fileName = "") {
  const clean = unwrapMediaUrl(rawUrl) || String(rawUrl || "").trim();
  if (!clean) return clean;

  const isHeic = /\.(heic|heif)(\?|$)/i.test(`${clean} ${fileName}`);
  if (
    /res\.cloudinary\.com\/[^/]+\/image\/upload\//i.test(clean) &&
    (Platform.OS === "web" || isHeic)
  ) {
    let transformed = clean;
    if (!/\/image\/upload\/[^/]*f_(jpg|auto|png|webp)/i.test(transformed)) {
      transformed = transformed.replace(
        /\/image\/upload\//i,
        "/image/upload/f_jpg,q_auto/",
      );
    }
    transformed = transformed.replace(/\.(heic|heif)(\?|$)/i, ".jpg$2");
    return transformed;
  }

  return clean;
}

export function getVideoThumbnailUrl(originalUrl) {
  const cleanUrl = unwrapMediaUrl(originalUrl).split("?")[0];
  if (!cleanUrl) return originalUrl;
  const lastSlashIdx = cleanUrl.lastIndexOf("/");
  const basePath = lastSlashIdx >= 0 ? cleanUrl.slice(0, lastSlashIdx + 1) : "";
  const leaf = lastSlashIdx >= 0 ? cleanUrl.slice(lastSlashIdx + 1) : cleanUrl;
  if (!leaf) return cleanUrl;
  const jpgLeaf = /\.[a-zA-Z0-9]{2,5}$/.test(leaf)
    ? leaf.replace(/\.[a-zA-Z0-9]{2,5}$/, ".jpg")
    : `${leaf}.jpg`;
  return `${basePath}${jpgLeaf}`;
}

export function getCachedAspectRatio(canonicalUrl) {
  const key = unwrapMediaUrl(canonicalUrl) || String(canonicalUrl || "");
  return sharedAspectRatioCache.get(key) ?? null;
}

export function setCachedAspectRatio(canonicalUrl, ratio) {
  const key = unwrapMediaUrl(canonicalUrl) || String(canonicalUrl || "");
  if (key && Number.isFinite(ratio) && ratio > 0) {
    sharedAspectRatioCache.set(key, ratio);
  }
}

async function getSessionToken() {
  try {
    const raw = await getItem("user_session");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.token || null;
  } catch {
    return null;
  }
}

// restores saved chat data into memory at startup
export async function hydrateChatCache() {
  if (hydratedOnce && cachedChatList.length > 0) return;
  try {
    let raw = null;
    if (DISK_CACHE_PATH && FileSystem?.getInfoAsync) {
      const info = await FileSystem.getInfoAsync(DISK_CACHE_PATH);
      if (info.exists) {
        raw = await FileSystem.readAsStringAsync(DISK_CACHE_PATH);
      }
    } else if (Platform.OS === "web" && typeof window !== "undefined") {
      raw = window.localStorage?.getItem(`chat_cache_${CACHE_VERSION}`);
    }

    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.chats)) {
      cachedChatList = parsed.chats;
    }
    if (parsed?.messagesByChat) {
      Object.entries(parsed.messagesByChat).forEach(([id, entry]) => {
        cachedMessagesByChat.set(Number(id), entry);
      });
    }
    if (parsed?.aspectRatios) {
      Object.entries(parsed.aspectRatios).forEach(([url, ratio]) => {
        if (Number.isFinite(ratio) && ratio > 0) {
          sharedAspectRatioCache.set(url, ratio);
        }
      });
    }
    hydratedOnce = true;
  } catch (err) {
    console.warn("[ChatCache] Hydrate skipped:", err.message);
  }
}

async function persistChatCache() {
  try {
    const messagesByChat = {};
    const chatIds = Array.from(cachedMessagesByChat.keys()).slice(0, 15);
    for (const id of chatIds) {
      const entry = cachedMessagesByChat.get(id);
      if (entry) {
        messagesByChat[id] = {
          ...entry,
          messages: (entry.messages || []).slice(-40),
        };
      }
    }

    const aspectRatios = {};
    const ratioEntries = Array.from(sharedAspectRatioCache.entries()).slice(
      -300,
    );
    for (const [k, v] of ratioEntries) {
      aspectRatios[k] = v;
    }

    const serialized = JSON.stringify({
      chats: cachedChatList.slice(0, 40),
      messagesByChat,
      aspectRatios,
    });

    if (DISK_CACHE_PATH && FileSystem?.writeAsStringAsync) {
      await FileSystem.writeAsStringAsync(DISK_CACHE_PATH, serialized);
    } else if (Platform.OS === "web" && typeof window !== "undefined") {
      window.localStorage?.setItem(`chat_cache_${CACHE_VERSION}`, serialized);
    }
  } catch (err) {
    console.warn("[ChatCache] Persist skipped:", err.message);
  }
}

export function extractMediaDescriptors(messages = []) {
  const items = [];
  const seen = new Set();

  for (const msg of messages) {
    const attachments = msg?.ATTACHMENTS || msg?.attachments || [];
    for (const att of attachments) {
      if (!att || typeof att !== "object") continue;
      const rawUrl =
        att.URL ??
        att.url ??
        att.FILE_URL ??
        att.file_url ??
        att.FILE_PATH ??
        att.file_path ??
        null;
      const rawCanonical = unwrapMediaUrl(rawUrl) || rawUrl;
      if (!rawCanonical) continue;

      const fileName =
        att.FILE_NAME ?? att.file_name ?? att.fileName ?? att.name ?? "media";
      const rawType = String(
        att.FILE_TYPE ?? att.file_type ?? att.fileType ?? "",
      ).toLowerCase();
      const urlStr = String(rawCanonical);

      const isVideo =
        rawType.startsWith("video/") ||
        /\/video\/upload\//i.test(urlStr) ||
        VIDEO_EXT_REGEX.test(urlStr) ||
        VIDEO_EXT_REGEX.test(String(fileName));

      const isImage =
        !isVideo &&
        (rawType.startsWith("image/") ||
          /\/image\/upload\//i.test(urlStr) ||
          IMAGE_EXT_REGEX.test(urlStr) ||
          IMAGE_EXT_REGEX.test(String(fileName)));

      if (!isImage && !isVideo) continue;

      const canonicalUrl = isVideo
        ? rawCanonical
        : toDisplayableImageUrl(rawCanonical, fileName);

      if (seen.has(canonicalUrl)) continue;
      seen.add(canonicalUrl);

      const knownWidth = Number(att.WIDTH ?? att.width ?? 0);
      const knownHeight = Number(att.HEIGHT ?? att.height ?? 0);
      if (knownWidth > 0 && knownHeight > 0) {
        sharedAspectRatioCache.set(canonicalUrl, knownWidth / knownHeight);
        sharedAspectRatioCache.set(rawCanonical, knownWidth / knownHeight);
      }

      const sourceUrl = isVideo
        ? getVideoThumbnailUrl(canonicalUrl)
        : canonicalUrl;
      const displayUri = getProxyMediaUrl(sourceUrl, fileName);

      items.push({
        canonicalUrl,
        displayUri: String(displayUri),
        isVideo,
      });
    }
  }

  return items;
}

// warms media previews so they can display sooner
export async function primeMediaCache({
  rawUrl,
  fileName = "media",
  isVideo = false,
  width = null,
  height = null,
  timeoutMs = 6000,
}) {
  const rawCanonical = unwrapMediaUrl(rawUrl) || rawUrl;
  if (!rawCanonical) return;

  const canonicalUrl = isVideo
    ? rawCanonical
    : toDisplayableImageUrl(rawCanonical, fileName);

  const numW = Number(width || 0);
  const numH = Number(height || 0);
  if (numW > 0 && numH > 0) {
    const ratio = numW / numH;
    sharedAspectRatioCache.set(canonicalUrl, ratio);
    sharedAspectRatioCache.set(rawCanonical, ratio);
  }

  const sourceUrl = isVideo ? getVideoThumbnailUrl(canonicalUrl) : canonicalUrl;
  const displayUri = String(getProxyMediaUrl(sourceUrl, fileName));

  const tasks = [];

  if (Platform.OS !== "web" && Image?.prefetch && displayUri) {
    tasks.push(Image.prefetch([displayUri], "memory-disk").catch(() => {}));
  }

  if (!sharedAspectRatioCache.has(canonicalUrl) && displayUri) {
    tasks.push(
      new Promise((resolve) => {
        RNImage.getSize(
          displayUri,
          (w, h) => {
            if (w && h) {
              const ratio = w / h;
              sharedAspectRatioCache.set(canonicalUrl, ratio);
              sharedAspectRatioCache.set(rawCanonical, ratio);
            }
            resolve();
          },
          () => resolve(),
        );
      }),
    );
  }

  if (tasks.length > 0) {
    await Promise.race([
      Promise.all(tasks),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  persistChatCache();
}

export async function prepareMediaBatch(messages = [], timeoutMs = 1200) {
  const descriptors = extractMediaDescriptors(messages);
  if (descriptors.length === 0) return;

  const displayUris = descriptors.map((d) => d.displayUri).filter(Boolean);
  const tasks = [];

  if (Platform.OS !== "web" && Image?.prefetch && displayUris.length > 0) {
    tasks.push(Image.prefetch(displayUris, "memory-disk").catch(() => {}));
  }

  const unmeasured = descriptors.filter(
    (d) => !sharedAspectRatioCache.has(d.canonicalUrl),
  );

  if (unmeasured.length > 0) {
    tasks.push(
      Promise.all(
        unmeasured.map(
          (item) =>
            new Promise((resolve) => {
              RNImage.getSize(
                item.displayUri,
                (w, h) => {
                  if (w && h) {
                    sharedAspectRatioCache.set(item.canonicalUrl, w / h);
                  }
                  resolve();
                },
                () => resolve(),
              );
            }),
        ),
      ),
    );
  }

  if (tasks.length > 0) {
    await Promise.race([
      Promise.all(tasks),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  persistChatCache();
}

export function getCachedChats() {
  return cachedChatList;
}

export function setCachedChats(chats) {
  if (!Array.isArray(chats)) return;
  cachedChatList = chats;
  persistChatCache();
}

export function getCachedRawMessages(chatId) {
  return cachedMessagesByChat.get(Number(chatId)) || null;
}

// combines incoming messages with the cached conversation
export function mergeRawChatMessages(chatId, incomingMessages = [], meta = {}) {
  const id = Number(chatId);
  const existingEntry = cachedMessagesByChat.get(id);
  const byId = new Map();

  for (const m of existingEntry?.messages || []) {
    const msgId = m.MESSAGE_ID ?? m.message_id;
    if (msgId != null) byId.set(Number(msgId), m);
  }
  for (const m of incomingMessages) {
    const msgId = m.MESSAGE_ID ?? m.message_id;
    if (msgId != null) byId.set(Number(msgId), m);
  }

  const merged = Array.from(byId.values()).sort(
    (a, b) =>
      Number(a.MESSAGE_ID ?? a.message_id) -
      Number(b.MESSAGE_ID ?? b.message_id),
  );

  const updated = {
    messages: merged,
    hasMore:
      meta.hasMore !== undefined
        ? meta.hasMore
        : (existingEntry?.hasMore ?? true),
    oldestMessageId:
      merged.length > 0
        ? Number(merged[0].MESSAGE_ID ?? merged[0].message_id)
        : null,
  };

  cachedMessagesByChat.set(id, updated);
  persistChatCache();
  return updated;
}

// preloads recent conversations and their media
export async function preloadTopChatsAndMedia(force = false) {
  const token = await getSessionToken();
  if (!token) {
    if (activeSessionKey) {
      clearChatCache();
    }
    return;
  }

  if (isJwtTokenExpired(token)) {
    await handleSessionExpired();
    return;
  }

  const sessionKey = token.slice(-16);
  if (!force && preloadInFlight) return;
  if (!force && activeSessionKey === sessionKey && cachedChatList.length > 0) {
    return;
  }

  preloadInFlight = true;
  try {
    await hydrateChatCache();

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    };

    const chatsRes = await fetch(`${API_URL}/api/chats?limit=20&offset=0`, {
      headers,
    });

    if (chatsRes.status === 401 || chatsRes.status === 403) {
      await handleSessionExpired();
      return;
    }
    if (!chatsRes.ok) return;

    const chatsData = await chatsRes.json().catch(() => ({}));
    if (isTokenExpiredError(chatsRes.status, chatsData?.error)) {
      await handleSessionExpired();
      return;
    }

    const chats = Array.isArray(chatsData?.chats) ? chatsData.chats : [];
    cachedChatList = chats;
    activeSessionKey = sessionKey;

    if (Platform.OS !== "web" && Image?.prefetch) {
      const avatarUrls = chats
        .map(
          (c) =>
            c.OTHER_PROFILE_PICTURE ||
            c.GROUP_ICON ||
            c.AVATAR ||
            c.profile_picture,
        )
        .filter(Boolean)
        .map((u) =>
          u.startsWith("http")
            ? u
            : `${API_URL}${u.startsWith("/") ? "" : "/"}${u}`,
        );
      if (avatarUrls.length > 0) {
        Image.prefetch(avatarUrls, "disk").catch(() => {});
      }
    }

    const top10 = chats.slice(0, PRELOAD_CHAT_LIMIT);
    const allPreloadedMessages = [];

    for (let i = 0; i < top10.length; i += 3) {
      const batch = top10.slice(i, i + 3);
      await Promise.all(
        batch.map(async (chat) => {
          const chatId = chat.CHAT_ID ?? chat.chat_id;
          if (!chatId) return;

          const cached = getCachedRawMessages(chatId);
          const latestMsg =
            cached?.messages?.[cached.messages.length - 1] || null;
          const latestId = latestMsg?.MESSAGE_ID ?? latestMsg?.message_id;

          const query = latestId
            ? `afterId=${latestId}&limit=${PRELOAD_MESSAGES_LIMIT}`
            : `limit=${PRELOAD_MESSAGES_LIMIT}`;

          const msgRes = await fetch(
            `${API_URL}/api/messages/${chatId}?${query}`,
            { headers },
          );
          if (!msgRes.ok) return;

          const data = await msgRes.json().catch(() => ({}));
          const incoming = Array.isArray(data?.messages) ? data.messages : [];
          const updated = mergeRawChatMessages(chatId, incoming, {
            hasMore: latestId ? cached?.hasMore : data?.hasMore,
          });

          allPreloadedMessages.push(...updated.messages);
        }),
      );
    }

    await prepareMediaBatch(allPreloadedMessages, 2500);
    await persistChatCache();
    console.log(
      `[ChatCache] Preloaded ${top10.length} chats & ${allPreloadedMessages.length} messages`,
    );
  } catch (err) {
    console.warn("[ChatCache] Preload skipped:", err.message);
  } finally {
    preloadInFlight = false;
  }
}

export function clearChatCache() {
  cachedChatList = [];
  cachedMessagesByChat.clear();
  sharedAspectRatioCache.clear();
  activeSessionKey = null;
  hydratedOnce = false;
  if (DISK_CACHE_PATH && FileSystem?.deleteAsync) {
    FileSystem.deleteAsync(DISK_CACHE_PATH, { idempotent: true }).catch(
      () => {},
    );
  }
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.localStorage?.removeItem(`chat_cache_${CACHE_VERSION}`);
  }
}

onSessionExpired(clearChatCache);
