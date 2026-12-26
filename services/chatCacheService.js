import { Platform } from "react-native";

import { onSessionExpired } from "../utils/authSession";
import { createExpiringCache } from "../utils/expiringCache.mjs";
import { fetchMessagePage, MESSAGE_PAGE_SIZE } from "./chatService";

const CACHE_TTL = 30 * 60 * 1000;
const CHAT_LIMIT = 20;
const MESSAGE_LIMIT = 60;
let cachedChatList = [];
let chatListExpiresAt = 0;
const cachedMessagesByChat = createExpiringCache(CHAT_LIMIT, CACHE_TTL);
const sharedAspectRatioCache = createExpiringCache(300, CACHE_TTL);
let warmupController = null;
let webCacheOwner = null;
let persistTimer = null;
const WEB_CACHE_KEY = "chat_cache_v2";

// extracts the original url from a media link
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

// prepares an image url for display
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

// gets video thumbnail url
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
  return `${basePath}${jpgLeaf}`.replace(
    /^(https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/)(?=v\d+\/)/,
    "$1c_limit,w_480,q_auto/",
  );
}

// gets cached aspect ratio
export function getCachedAspectRatio(canonicalUrl) {
  const key = unwrapMediaUrl(canonicalUrl) || String(canonicalUrl || "");
  return sharedAspectRatioCache.get(key) ?? null;
}

// sets cached aspect ratio
export function setCachedAspectRatio(canonicalUrl, ratio) {
  const key = unwrapMediaUrl(canonicalUrl) || String(canonicalUrl || "");
  if (key && Number.isFinite(ratio) && ratio > 0) {
    sharedAspectRatioCache.set(key, ratio);
  }
}

// gets cached chats
export function getCachedChats() {
  return Date.now() < chatListExpiresAt ? cachedChatList : [];
}

// a browser reload can restore a small cache after the account is known
export function restoreWebChatCache(userId) {
  if (Platform.OS !== "web" || typeof window === "undefined" || !userId) return;
  const owner = String(userId);
  if (webCacheOwner === owner) return;
  if (webCacheOwner) {
    cachedChatList = [];
    chatListExpiresAt = 0;
    cachedMessagesByChat.clear();
    sharedAspectRatioCache.clear();
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  webCacheOwner = owner;
  try {
    window.localStorage.removeItem("chat_cache_v1");
    const saved = JSON.parse(
      window.localStorage.getItem(WEB_CACHE_KEY) || "null",
    );
    if (
      saved?.owner !== owner ||
      !Number.isFinite(saved.expiresAt) ||
      saved.expiresAt <= Date.now()
    )
      return;
    if (getCachedChats().length === 0 && Array.isArray(saved.chats)) {
      cachedChatList = saved.chats.slice(0, CHAT_LIMIT);
      chatListExpiresAt = saved.expiresAt;
    }
    for (const [id, entry] of saved.messages ?? []) {
      if (!getCachedRawMessages(id) && Array.isArray(entry.messages)) {
        cachedMessagesByChat.set(
          Number(id),
          {
            messages: entry.messages.slice(-MESSAGE_PAGE_SIZE),
            hasMore: Boolean(entry.hasMore),
          },
          saved.expiresAt,
        );
      }
    }
  } catch (error) {
    console.warn("Browser chat cache could not be read:", error.message);
  }
}

// schedules web cache write
function scheduleWebCacheWrite() {
  if (!webCacheOwner || persistTimer !== null) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const chats = getCachedChats();
    if (!chats.length) return;
    try {
      const messages = chats.slice(0, 2).flatMap((chat) => {
        const id = chat.CHAT_ID ?? chat.chat_id;
        const entry = getCachedRawMessages(id);
        return entry
          ? [
              [
                id,
                {
                  messages: entry.messages.slice(-MESSAGE_PAGE_SIZE),
                  hasMore:
                    entry.hasMore || entry.messages.length > MESSAGE_PAGE_SIZE,
                },
              ],
            ]
          : [];
      });
      window.localStorage.setItem(
        WEB_CACHE_KEY,
        JSON.stringify({
          owner: webCacheOwner,
          expiresAt: chatListExpiresAt,
          chats,
          messages,
        }),
      );
    } catch (error) {
      console.warn("Browser chat cache could not be saved:", error.message);
    }
  }, 500);
}

// sets cached chats
export function setCachedChats(chats) {
  if (!Array.isArray(chats)) return;
  cachedChatList = chats.slice(0, CHAT_LIMIT);
  chatListExpiresAt = Date.now() + CACHE_TTL;
  scheduleWebCacheWrite();
}

// gets cached raw messages
export function getCachedRawMessages(chatId) {
  return cachedMessagesByChat.get(Number(chatId)) ?? null;
}

// updates cached messages
export function patchCachedMessages(chatId, ids, patch, senderId) {
  const entry = getCachedRawMessages(chatId);
  if (!entry) return;
  entry.messages = entry.messages.map((message) => {
    if (!ids.has(String(message.MESSAGE_ID ?? message.message_id)))
      return message;
    if (
      senderId != null &&
      String(message.SENDER_ID ?? message.sender_id) !== String(senderId)
    )
      return message;
    if (
      message.MESSAGE_STATUS === "SEEN" &&
      patch.MESSAGE_STATUS &&
      patch.MESSAGE_STATUS !== "SEEN"
    )
      return message;
    return { ...message, ...patch };
  });
  scheduleWebCacheWrite();
}

// keep only the latest contiguous window for revisiting a conversation
export function mergeRawChatMessages(chatId, incomingMessages = [], meta = {}) {
  const id = Number(chatId);
  const existing = cachedMessagesByChat.get(id);
  const byId = new Map();
  for (const message of [
    ...(meta.replace ? [] : (existing?.messages ?? [])),
    ...incomingMessages,
  ]) {
    const messageId = Number(message.MESSAGE_ID ?? message.message_id);
    if (messageId > 0)
      byId.set(messageId, { ...byId.get(messageId), ...message });
  }

  const merged = [...byId.entries()].sort(([a], [b]) => a - b);
  const updated = {
    messages: merged.slice(-MESSAGE_LIMIT).map(([, message]) => message),
    hasMore:
      merged.length > MESSAGE_LIMIT ||
      (meta.hasMore ?? existing?.hasMore ?? true),
  };
  cachedMessagesByChat.set(id, updated);
  scheduleWebCacheWrite();
  return updated;
}

// warm two recent conversations without issuing another chat-list request
export async function warmRecentChats(chats, token) {
  if (warmupController) return;
  const controller = new AbortController();
  warmupController = controller;
  try {
    for (const chat of chats.slice(0, 2)) {
      if (controller.signal.aborted) break;
      const id = chat.CHAT_ID ?? chat.chat_id;
      if (!id || getCachedRawMessages(id)) continue;
      const data = await fetchMessagePage(id, token, {
        signal: controller.signal,
        background: true,
      });
      if (!controller.signal.aborted && !getCachedRawMessages(id)) {
        mergeRawChatMessages(id, data.messages, { hasMore: data.hasMore });
      }
    }
  } catch (error) {
    if (!controller.signal.aborted)
      console.warn("Chat warmup skipped:", error.message);
  } finally {
    if (warmupController === controller) warmupController = null;
  }
}

// clears chat cache
export function clearChatCache() {
  warmupController?.abort();
  warmupController = null;
  cachedChatList = [];
  chatListExpiresAt = 0;
  cachedMessagesByChat.clear();
  sharedAspectRatioCache.clear();
  clearTimeout(persistTimer);
  persistTimer = null;
  webCacheOwner = null;
  if (Platform.OS === "web" && typeof window !== "undefined") {
    try {
      window.localStorage.removeItem("chat_cache_v1");
      window.localStorage.removeItem(WEB_CACHE_KEY);
    } catch (error) {
      console.warn("Browser chat cache could not be cleared:", error.message);
    }
  }
}

onSessionExpired(clearChatCache);
