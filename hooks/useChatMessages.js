import { fetchWithDatabaseRetry } from "../utils/databaseRetry";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";

import { API_URL } from "../constants/API";
import {
  getCachedRawMessages,
  hydrateChatCache,
  mergeRawChatMessages,
  prepareMediaBatch,
  primeMediaCache,
} from "../services/chatCacheService";
import { createMessage } from "../services/chatService";
import {
  mediaUploadGate,
  uploadMedia,
  useMediaUploadBusy,
} from "../services/mediaService";
import { getSocket } from "../services/socket";
import {
  handleSessionExpired,
  isTokenExpiredError,
} from "../utils/authSession";
import { mergeRecentMessages, normalizeMessage } from "../utils/messageUtils";

const INITIAL_BATCH_LIMIT = 25;
const OLDER_PAGE_LIMIT = 20;

function getInitialWindow(cachedEntry) {
  if (!cachedEntry || !Array.isArray(cachedEntry.messages)) {
    return { items: [], hasMore: true };
  }
  const latestSlice = cachedEntry.messages.slice(-INITIAL_BATCH_LIMIT);
  const moreAvailable =
    cachedEntry.messages.length > INITIAL_BATCH_LIMIT ||
    Boolean(cachedEntry.hasMore);

  return {
    items: latestSlice.map(normalizeMessage),
    hasMore: moreAvailable,
  };
}

export function useChatMessages({ chatId, token, currentUserId }) {
  const initialCached = chatId ? getCachedRawMessages(chatId) : null;
  const initialWindow = getInitialWindow(initialCached);

  const [messages, setMessages] = useState(initialWindow.items);
  const [text, setText] = useState("");
  const [replyMessage, setReplyMessage] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [selectedAttachment, setSelectedAttachment] = useState(null);
  const [loading, setLoading] = useState(initialWindow.items.length === 0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(initialWindow.hasMore);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const [canCancelUpload, setCanCancelUpload] = useState(false);
  const uploadController = useRef(null);
  const mediaBusy = useMediaUploadBusy();

  useEffect(() => () => uploadController.current?.abort(), []);
  const [error, setError] = useState("");

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const loadingOlderRef = useRef(false);

  const addMessageIfMissing = useCallback((message) => {
    setMessages((previousMessages) => {
      if (
        previousMessages.some(
          (item) => String(item.message_id) === String(message.message_id),
        )
      ) {
        return previousMessages;
      }

      return [...previousMessages, message];
    });
  }, []);

  const markAsDelivered = useCallback(
    (message) => {
      if (!message?.message_id || !chatId) return;

      if (
        currentUserId &&
        String(message.sender_id) === String(currentUserId)
      ) {
        return;
      }

      const socket = getSocket();
      if (!socket) return;

      socket.emit("message_delivered", {
        messageId: message.message_id,
        chatId: Number(chatId),
      });
    },
    [chatId, currentUserId],
  );

  // adds a live message and handles its delivery receipt
  const addIncomingMessage = useCallback(
    (rawMessage) => {
      if (chatId) {
        mergeRawChatMessages(chatId, [rawMessage]);
      }
      const normalizedMessage = normalizeMessage(rawMessage);
      addMessageIfMissing(normalizedMessage);
      markAsDelivered(normalizedMessage);
      prepareMediaBatch([rawMessage], 2500).catch((error) => {
        console.warn("Message media preparation failed:", error.message);
      });
    },
    [chatId, addMessageIfMissing, markAsDelivered],
  );

  // refreshes recent messages while keeping the cached window available
  const fetchMessages = useCallback(async () => {
    if (!chatId || !token) return;

    try {
      setError("");

      let cached = getCachedRawMessages(chatId);
      if (!cached) {
        await hydrateChatCache();
        cached = getCachedRawMessages(chatId);
      }

      if (
        cached &&
        cached.messages.length > 0 &&
        messagesRef.current.length === 0
      ) {
        const win = getInitialWindow(cached);
        setMessages(win.items);
        setHasMore(win.hasMore);
        setLoading(false);
      }

      // refresh the recent window so cached messages also get their receipts
      const response = await fetchWithDatabaseRetry(
        `${API_URL}/api/messages/${chatId}?limit=${INITIAL_BATCH_LIMIT}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
        },
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (isTokenExpiredError(response.status, data.error)) {
          await handleSessionExpired();
          return;
        }
        throw new Error(data.error || "Unable to load messages.");
      }

      const rawFetched = Array.isArray(data.messages) ? data.messages : [];

      mergeRawChatMessages(chatId, rawFetched, {
        hasMore: cached?.hasMore ?? data.hasMore,
      });
      const freshMessages = rawFetched.map(normalizeMessage);
      setMessages((previous) => mergeRecentMessages(previous, freshMessages));
      if (!cached?.messages.length) setHasMore(Boolean(data.hasMore));
      prepareMediaBatch(rawFetched, 800).catch((error) => {
        console.warn("Message media preparation failed:", error.message);
      });
    } catch (err) {
      if (isTokenExpiredError(null, err?.message)) {
        await handleSessionExpired();
        return;
      }
      setError(err.message || "Unable to load messages.");
    } finally {
      setLoading(false);
    }
  }, [chatId, token]);

  // adds older messages to the visible conversation
  const loadOlderMessages = useCallback(async () => {
    if (
      !chatId ||
      !token ||
      loading ||
      loadingOlderRef.current ||
      !hasMore ||
      messagesRef.current.length === 0
    ) {
      return;
    }

    const oldestItem = messagesRef.current[0];
    const oldestId = Number(oldestItem?.message_id ?? oldestItem?.MESSAGE_ID);
    if (!oldestId) return;

    loadingOlderRef.current = true;
    setLoadingOlder(true);

    try {
      const response = await fetchWithDatabaseRetry(
        `${API_URL}/api/messages/${chatId}?limit=${OLDER_PAGE_LIMIT}&beforeId=${oldestId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
        },
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (isTokenExpiredError(response.status, data.error)) {
          await handleSessionExpired();
        }
        return;
      }

      const rawOlder = Array.isArray(data.messages) ? data.messages : [];
      const moreAvailable =
        data.hasMore !== undefined
          ? Boolean(data.hasMore)
          : rawOlder.length >= OLDER_PAGE_LIMIT;

      if (rawOlder.length > 0) {
        await prepareMediaBatch(rawOlder, 1000);
        mergeRawChatMessages(chatId, rawOlder, { hasMore: moreAvailable });

        const normalizedOlder = rawOlder.map(normalizeMessage);
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => String(m.message_id)));
          const uniqueOlder = normalizedOlder.filter(
            (m) => !seen.has(String(m.message_id)),
          );
          return uniqueOlder.length > 0 ? [...uniqueOlder, ...prev] : prev;
        });
      }

      setHasMore(moreAvailable);
    } catch (err) {
      console.warn("[Chat] Older messages load skipped:", err.message);
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [chatId, token, loading, hasMore]);

  useEffect(() => {
    setEditingMessage(null);
    setReplyMessage(null);
    setSelectedAttachment(null);
    setText("");

    const cached = chatId ? getCachedRawMessages(chatId) : null;
    if (cached && cached.messages.length > 0) {
      const win = getInitialWindow(cached);
      setMessages(win.items);
      setHasMore(win.hasMore);
      setLoading(false);
    } else {
      setMessages([]);
      setHasMore(true);
      setLoading(true);
    }
    fetchMessages();
  }, [chatId, fetchMessages]);

  const startEditingMessage = useCallback((message) => {
    if (!message) return;
    setReplyMessage(null);
    setSelectedAttachment(null);
    setEditingMessage(message);
    setText(String(message.content || ""));
  }, []);

  const cancelEditingMessage = useCallback(() => {
    setEditingMessage(null);
    setText("");
  }, []);

  // saves the edited text and updates the local message
  const saveEditedMessage = async () => {
    if (!editingMessage || sending) return false;

    const trimmedText = text.trim();
    if (!trimmedText) {
      Alert.alert("Empty message", "Edited message cannot be empty.");
      return false;
    }

    if (!chatId || !token) {
      Alert.alert("Unable to edit", "Your chat session is not ready.");
      return false;
    }

    if (trimmedText === String(editingMessage.content || "").trim()) {
      cancelEditingMessage();
      return true;
    }

    setSending(true);
    setError("");

    try {
      const targetId = editingMessage.message_id;
      const bodyPayload = JSON.stringify({
        messageText: trimmedText,
        text: trimmedText,
        content: trimmedText,
      });

      const headers = {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      };

      let response = await fetch(`${API_URL}/api/messages/${targetId}`, {
        method: "PUT",
        headers,
        body: bodyPayload,
      });

      if (response.status === 404 || response.status === 405) {
        response = await fetch(`${API_URL}/api/messages/${targetId}`, {
          method: "PATCH",
          headers,
          body: bodyPayload,
        });
      }

      if (response.status === 404 || response.status === 405) {
        response = await fetch(`${API_URL}/api/messages/${targetId}/edit`, {
          method: "PUT",
          headers,
          body: bodyPayload,
        });
      }

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (isTokenExpiredError(response.status, data.error)) {
          await handleSessionExpired();
          return false;
        }
        throw new Error(data.error || "Unable to edit message.");
      }

      setMessages((prev) =>
        prev.map((m) =>
          String(m.message_id) === String(targetId)
            ? { ...m, content: trimmedText, is_edited: true }
            : m,
        ),
      );

      mergeRawChatMessages(chatId, [
        {
          MESSAGE_ID: targetId,
          CHAT_ID: Number(chatId),
          MESSAGE_TEXT: trimmedText,
          IS_EDITED: "Y",
        },
      ]);

      setEditingMessage(null);
      setText("");
      return true;
    } catch (err) {
      Alert.alert("Edit failed", err.message || "Could not save changes.");
      return false;
    } finally {
      setSending(false);
    }
  };

  const toggleStarMessage = useCallback(
    async (message) => {
      if (!message?.message_id || !token) return;

      const targetId = message.message_id;
      const previousStarred = Boolean(message.is_starred);
      const optimisticStarred = !previousStarred;

      setMessages((prev) =>
        prev.map((m) =>
          String(m.message_id) === String(targetId)
            ? { ...m, is_starred: optimisticStarred }
            : m,
        ),
      );

      try {
        const response = await fetch(
          `${API_URL}/api/messages/${targetId}/star`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          },
        );

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (isTokenExpiredError(response.status, data.error)) {
            await handleSessionExpired();
            return;
          }
          throw new Error(data.error || "Could not update star.");
        }

        const confirmedStarred =
          data.starred !== undefined
            ? Boolean(data.starred)
            : optimisticStarred;

        setMessages((prev) =>
          prev.map((m) =>
            String(m.message_id) === String(targetId)
              ? { ...m, is_starred: confirmedStarred }
              : m,
          ),
        );

        if (chatId) {
          mergeRawChatMessages(chatId, [
            {
              MESSAGE_ID: targetId,
              CHAT_ID: Number(chatId),
              IS_STARRED: confirmedStarred ? "Y" : "N",
            },
          ]);
        }
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            String(m.message_id) === String(targetId)
              ? { ...m, is_starred: previousStarred }
              : m,
          ),
        );
        Alert.alert("Error", err.message || "Could not update star status.");
      }
    },
    [chatId, token],
  );

  // sends a copy of a message to the selected chats
  const forwardMessage = useCallback(
    async (message, targetChatIds = []) => {
      if (!message?.message_id || !token || targetChatIds.length === 0) return;

      try {
        const attachments = (message.attachments || []).map((attachment) => ({
          fileName: attachment.FILE_NAME ?? attachment.fileName ?? "attachment",
          url:
            attachment.URL ??
            attachment.url ??
            attachment.FILE_PATH ??
            attachment.filePath,
          fileType:
            attachment.FILE_TYPE ??
            attachment.fileType ??
            "application/octet-stream",
          fileSize: attachment.FILE_SIZE ?? attachment.fileSize ?? 0,
        }));

        for (const targetChatId of new Set(targetChatIds)) {
          await createMessage({
            token,
            chatId: targetChatId,
            messageText: message.content || null,
            messageType: message.message_type || "TEXT",
            attachments,
            isForwarded: true,
          });
        }

        if (targetChatIds.some((id) => String(id) === String(chatId))) {
          await fetchMessages();
        }
      } catch (err) {
        Alert.alert(
          "Forward Failed",
          err.message || "Could not forward message.",
        );
      }
    },
    [chatId, token, fetchMessages],
  );

  // updates the conversation after a message is deleted
  const applyDeletedMessageLocally = useCallback(
    (targetId, mode = "me") => {
      if (!targetId) return;

      if (mode === "me") {
        setMessages((prev) =>
          prev.filter((m) => String(m.message_id) !== String(targetId)),
        );

        if (chatId) {
          try {
            const cached = getCachedRawMessages(chatId);
            if (cached && Array.isArray(cached.messages)) {
              cached.messages = cached.messages.filter(
                (m) =>
                  String(m.MESSAGE_ID ?? m.message_id) !== String(targetId),
              );
            }
          } catch {}
        }
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          String(m.message_id) === String(targetId)
            ? {
                ...m,
                content: "",
                message_type: "TEXT",
                attachments: [],
                is_deleted: true,
                deleted_for_all: true,
                is_starred: false,
              }
            : m,
        ),
      );

      if (chatId) {
        mergeRawChatMessages(chatId, [
          {
            MESSAGE_ID: Number(targetId),
            CHAT_ID: Number(chatId),
            MESSAGE_TEXT: null,
            MESSAGE_TYPE: "TEXT",
            DELETED_FOR_ALL: "Y",
            IS_STARRED: "N",
            ATTACHMENTS: [],
          },
        ]);
      }
    },
    [chatId],
  );

  const deleteMessage = useCallback(
    async (message, mode = "me") => {
      if (!message?.message_id || !token) return false;

      const targetId = message.message_id;

      try {
        const response = await fetch(
          `${API_URL}/api/messages/${targetId}?mode=${encodeURIComponent(mode)}`,
          {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({ mode }),
          },
        );

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (isTokenExpiredError(response.status, data.error)) {
            await handleSessionExpired();
            return false;
          }
          throw new Error(data.error || "Unable to delete message.");
        }

        if (
          editingMessage &&
          String(editingMessage.message_id) === String(targetId)
        ) {
          cancelEditingMessage();
        }
        if (
          replyMessage &&
          String(replyMessage.message_id) === String(targetId)
        ) {
          setReplyMessage(null);
        }

        applyDeletedMessageLocally(targetId, mode);
        return true;
      } catch (err) {
        Alert.alert(
          "Delete Failed",
          err.message || "Could not delete message.",
        );
        return false;
      }
    },
    [
      token,
      editingMessage,
      cancelEditingMessage,
      replyMessage,
      applyDeletedMessageLocally,
    ],
  );

  const sendMessage = async () => {
    if (editingMessage) {
      return saveEditedMessage();
    }

    const trimmedText = text.trim();
    if (!trimmedText || sending) return false;

    if (!chatId || !token) {
      Alert.alert("Unable to send", "Your chat session is not ready.");
      return false;
    }

    setSending(true);
    setError("");

    try {
      const data = await createMessage({
        token,
        chatId,
        messageText: trimmedText,
        messageType: "TEXT",
        replyTo: replyMessage?.message_id ?? null,
      });

      const payload = data.data || {};
      const rawMessage = {
        MESSAGE_ID: payload.MESSAGE_ID,
        CHAT_ID: payload.CHAT_ID ?? Number(chatId),
        SENDER_ID: payload.SENDER_ID ?? currentUserId,
        SENDER_FULL_NAME: payload.SENDER_FULL_NAME,
        SENDER_USERNAME: payload.SENDER_USERNAME,
        MESSAGE_TEXT: payload.MESSAGE_TEXT ?? trimmedText,
        MESSAGE_TYPE: payload.MESSAGE_TYPE ?? "TEXT",
        SENT_AT: payload.SENT_AT ?? new Date().toISOString(),
        REPLY_TO: payload.REPLY_TO ?? replyMessage?.message_id ?? null,
        IS_FORWARDED: payload.IS_FORWARDED ?? "N",
        IS_EDITED: payload.IS_EDITED ?? "N",
        IS_STARRED: payload.IS_STARRED ?? "N",
        DELETED_FOR_ALL: payload.DELETED_FOR_ALL ?? "N",
        ATTACHMENTS: payload.ATTACHMENTS ?? [],
      };

      mergeRawChatMessages(chatId, [rawMessage]);
      addMessageIfMissing(normalizeMessage(rawMessage));

      setText("");
      setReplyMessage(null);
      return true;
    } catch (err) {
      if (isTokenExpiredError(null, err?.message)) {
        await handleSessionExpired();
        return false;
      }
      Alert.alert("Message not sent", err.message || "Please try again.");
      return false;
    } finally {
      setSending(false);
    }
  };

  // uploads the attachment before creating its chat message
  const sendAttachment = async (attachmentOverride = null) => {
    const targetAttachment = attachmentOverride || selectedAttachment;
    if (!targetAttachment || sending) return false;

    if (!chatId || !token) {
      setMediaError("Your chat session is not ready.");
      return false;
    }

    if (mediaUploadGate.isActive()) {
      setMediaError("Please wait until the current upload is complete.");
      return false;
    }

    const controller = new AbortController();
    const draft = attachmentOverride ? "" : text;
    const captionText = draft.trim() || null;
    uploadController.current = controller;
    setUploading(true);
    setCanCancelUpload(true);
    if (draft) setText("");
    setMediaError("");

    let messageTimedOut = false;
    try {
      return await mediaUploadGate.run(async () => {
        const cloudinaryResult = await uploadMedia(
          targetAttachment,
          token,
          controller,
        );
        if (controller.signal.aborted) throw new Error("Upload cancelled.");
        setCanCancelUpload(false);

        const isAudioUpload = cloudinaryResult.kind === "audio";
        const isVideoUpload = cloudinaryResult.kind === "video";
        const isImageUpload = cloudinaryResult.kind === "image";

        const resolvedMimeType =
          targetAttachment.mimeType && targetAttachment.mimeType.includes("/")
            ? targetAttachment.mimeType
            : isAudioUpload
              ? "audio/mp4"
              : isVideoUpload
                ? "video/mp4"
                : isImageUpload
                  ? "image/jpeg"
                  : "application/octet-stream";

        const resolvedFileName =
          targetAttachment.name ||
          (isAudioUpload
            ? "voice-message.m4a"
            : isVideoUpload
              ? "video.mp4"
              : "attachment");

        const resolvedWidth =
          cloudinaryResult.width || targetAttachment.width || null;
        const resolvedHeight =
          cloudinaryResult.height || targetAttachment.height || null;

        // Preload image/video thumbnail and cache exact aspect ratio BEFORE
        // creating the message so no placeholder bubble or Socket.io race occurs
        if (isImageUpload || isVideoUpload) {
          await primeMediaCache({
            rawUrl: cloudinaryResult.secure_url,
            fileName: resolvedFileName,
            isVideo: isVideoUpload,
            width: resolvedWidth,
            height: resolvedHeight,
            timeoutMs: 6000,
          });
        }

        const attachmentData = {
          fileName: resolvedFileName,
          url: cloudinaryResult.secure_url,
          fileType: resolvedMimeType,
          fileSize: cloudinaryResult.bytes,
        };

        const messageType = isAudioUpload
          ? "AUDIO"
          : isImageUpload
            ? "IMAGE"
            : isVideoUpload
              ? "VIDEO"
              : "DOCUMENT";

        const sendDeadline = setTimeout(() => {
          messageTimedOut = true;
          controller.abort();
        }, 25_000);
        const data = await createMessage({
          token,
          chatId,
          messageText: captionText,
          messageType,
          replyTo: replyMessage?.message_id ?? null,
          attachments: [attachmentData],
          signal: controller.signal,
        }).finally(() => clearTimeout(sendDeadline));

        const payload = data.data || {};
        const payloadAttachments =
          Array.isArray(payload.ATTACHMENTS) && payload.ATTACHMENTS.length > 0
            ? payload.ATTACHMENTS.map((att) => ({
                ...att,
                WIDTH: att.WIDTH ?? resolvedWidth,
                HEIGHT: att.HEIGHT ?? resolvedHeight,
              }))
            : [
                {
                  ...attachmentData,
                  WIDTH: resolvedWidth,
                  HEIGHT: resolvedHeight,
                },
              ];

        const rawMessage = {
          MESSAGE_ID: payload.MESSAGE_ID,
          CHAT_ID: payload.CHAT_ID ?? Number(chatId),
          SENDER_ID: payload.SENDER_ID ?? currentUserId,
          SENDER_FULL_NAME: payload.SENDER_FULL_NAME,
          SENDER_USERNAME: payload.SENDER_USERNAME,
          MESSAGE_TEXT: payload.MESSAGE_TEXT ?? captionText,
          MESSAGE_TYPE: payload.MESSAGE_TYPE ?? messageType,
          SENT_AT: payload.SENT_AT ?? new Date().toISOString(),
          REPLY_TO: payload.REPLY_TO ?? replyMessage?.message_id ?? null,
          IS_FORWARDED: payload.IS_FORWARDED ?? "N",
          IS_EDITED: payload.IS_EDITED ?? "N",
          IS_STARRED: payload.IS_STARRED ?? "N",
          DELETED_FOR_ALL: payload.DELETED_FOR_ALL ?? "N",
          ATTACHMENTS: payloadAttachments,
        };

        mergeRawChatMessages(chatId, [rawMessage]);
        addMessageIfMissing(normalizeMessage(rawMessage));

        if (!attachmentOverride) setSelectedAttachment(null);
        setReplyMessage((current) =>
          current === replyMessage ? null : current,
        );
        return true;
      });
    } catch (err) {
      if (draft) setText((current) => current || draft);
      if (isTokenExpiredError(err.status, err.message)) {
        await handleSessionExpired();
        return false;
      }
      if (!controller.signal.aborted || err.name === "TimeoutError") {
        setMediaError(err.message || "Upload failed. Please try again.");
      } else if (messageTimedOut) {
        setMediaError(
          "The request timed out. Check the chat before trying again.",
        );
      }
      return false;
    } finally {
      uploadController.current = null;
      setCanCancelUpload(false);
      setUploading(false);
    }
  };

  return {
    messages,
    loading,
    loadingOlder,
    hasMore,
    loadOlderMessages,
    error,
    setError,
    fetchMessages,
    sendMessage,
    sendAttachment,
    sending,
    uploading,
    mediaBusy,
    mediaError,
    setMediaError,
    canCancelUpload,
    cancelUpload: () => uploadController.current?.abort(),
    replyMessage,
    setReplyMessage,
    editingMessage,
    startEditingMessage,
    cancelEditingMessage,
    saveEditedMessage,
    toggleStarMessage,
    forwardMessage,
    deleteMessage,
    applyDeletedMessageLocally,
    selectedAttachment,
    setSelectedAttachment,
    text,
    setText,
    addIncomingMessage,
    markAsDelivered,
    setMessages,
  };
}
