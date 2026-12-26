import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Alert } from "react-native";

import { API_URL } from "../constants/API";
import {
  getCachedRawMessages,
  mergeRawChatMessages,
  restoreWebChatCache,
  setCachedAspectRatio,
} from "../services/chatCacheService";
import { retainAttachment } from "../services/attachmentService";
import {
  createMessage,
  fetchMessagePage,
  MESSAGE_PAGE_SIZE,
} from "../services/chatService";
import {
  mediaUploadGate,
  uploadMedia,
  useMediaUploadBusy,
} from "../services/mediaService";
import { getSocket } from "../services/socket";
import { getForwardedAnnouncement } from "../utils/announcementMessage.mjs";
import {
  handleSessionExpired,
  isTokenExpiredError,
} from "../utils/authSession";
import {
  confirmedMessageId,
  reconcileMessages,
} from "../utils/messageReconciliation.mjs";
import { normalizeMessage } from "../utils/messageUtils";

const INITIAL_BATCH_LIMIT = MESSAGE_PAGE_SIZE;
const OLDER_PAGE_LIMIT = 20;

// restores the initial message window from the cache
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

// manages message history, pagination, and outgoing messages
export function useChatMessages({ chatId, token, currentUserId }) {
  const [initialWindow] = useState(() =>
    getInitialWindow(chatId ? getCachedRawMessages(chatId) : null),
  );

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

  const [error, setError] = useState("");
  const messagesRef = useRef(messages);
  useLayoutEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  const scope = useRef(null);
  const outbox = useRef(new Map());

  const acknowledgeDraft = useCallback(
    (message) => {
      if (String(message.sender_id) !== String(currentUserId)) return;
      const draft = outbox.current.get(message.client_message_id);
      if (!draft) return;
      outbox.current.delete(draft.id);
      draft.release?.();
    },
    [currentUserId],
  );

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
      if (!socket?.connected) return;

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
      if (!chatId || !rawMessage) return;
      const normalizedMessage = normalizeMessage(rawMessage);
      if (!confirmedMessageId(normalizedMessage)) return;
      acknowledgeDraft(normalizedMessage);
      mergeRawChatMessages(chatId, [rawMessage]);
      setMessages((previous) =>
        reconcileMessages(previous, [normalizedMessage]),
      );
      markAsDelivered(normalizedMessage);
    },
    [chatId, markAsDelivered, acknowledgeDraft],
  );

  // reconnect from the last confirmed id, then refresh recent delivery states
  const fetchMessages = useCallback(
    ({ afterId } = {}) => {
      const active = scope.current;
      if (!chatId || !token || !active) return;
      if (active.load) {
        if (afterId)
          active.catchUpQueued = Math.min(
            active.catchUpQueued ?? afterId,
            afterId,
          );
        return active.load;
      }
      const { signal } = active.controller;
      active.load = (async () => {
        await Promise.resolve();
        if (signal.aborted) return;
        try {
          restoreWebChatCache(currentUserId);
          if (!active.hasLoaded && active.initiallyEmpty) {
            const cached = getInitialWindow(getCachedRawMessages(chatId));
            if (cached.items.length) {
              setMessages((previous) =>
                reconcileMessages(previous, cached.items),
              );
              setHasMore(cached.hasMore);
              active.initiallyEmpty = false;
              setLoading(false);
            }
          }
          setError("");
          let cursor = afterId;
          do {
            active.catchUpQueued = null;
            while (cursor && !signal.aborted) {
              const page = await fetchMessagePage(chatId, token, {
                signal,
                afterId: cursor,
              });
              if (signal.aborted) return;
              const incoming = page.messages ?? [];
              mergeRawChatMessages(chatId, incoming);
              const normalized = incoming.map(normalizeMessage);
              setMessages((previous) =>
                reconcileMessages(previous, normalized),
              );
              normalized.forEach(acknowledgeDraft);
              const next = normalized.at(-1)?.message_id;
              cursor =
                page.hasMore && Number(next) > Number(cursor) ? next : null;
            }
            const data = await fetchMessagePage(chatId, token, { signal });
            if (signal.aborted) return;
            const raw = data.messages ?? [];
            mergeRawChatMessages(chatId, raw, {
              hasMore: getCachedRawMessages(chatId)?.hasMore ?? data.hasMore,
            });
            const recent = raw.map(normalizeMessage);
            setMessages((previous) => reconcileMessages(previous, recent));
            recent.forEach(acknowledgeDraft);
            if (!active.hasLoaded && active.initiallyEmpty)
              setHasMore(Boolean(data.hasMore));
            active.hasLoaded = true;
            cursor = active.catchUpQueued;
          } while (cursor);
        } catch (err) {
          if (signal.aborted) return;
          if (err.status === 401 || isTokenExpiredError(null, err.message)) {
            await handleSessionExpired();
            return;
          }
          setError(err.message || "Unable to load messages.");
        } finally {
          active.load = null;
          if (!signal.aborted) setLoading(false);
        }
      })();
      return active.load;
    },
    [chatId, token, currentUserId, acknowledgeDraft],
  );

  // older history is rendered as soon as the page arrives
  const loadOlderMessages = useCallback(async () => {
    const active = scope.current;
    if (
      !chatId ||
      !token ||
      !active ||
      loading ||
      active.loadingOlder ||
      !hasMore
    )
      return;
    const oldestId = confirmedMessageId(messagesRef.current[0]);
    if (!oldestId) return;
    active.loadingOlder = true;
    setLoadingOlder(true);
    const { signal } = active.controller;
    try {
      const data = await fetchMessagePage(chatId, token, {
        signal,
        limit: OLDER_PAGE_LIMIT,
        beforeId: oldestId,
      });
      if (signal.aborted) return;
      const older = data.messages ?? [];
      setHasMore(Boolean(data.hasMore));
      if (older.length) {
        mergeRawChatMessages(chatId, older, { hasMore: Boolean(data.hasMore) });
        setMessages((previous) =>
          reconcileMessages(previous, older.map(normalizeMessage)),
        );
      }
    } catch (err) {
      if (signal.aborted) return;
      if (err.status === 401) await handleSessionExpired();
      else console.warn("Unable to load older messages:", err.message);
    } finally {
      active.loadingOlder = false;
      if (!signal.aborted) setLoadingOlder(false);
    }
  }, [chatId, token, loading, hasMore]);

  useEffect(() => {
    const initial = getInitialWindow(chatId && getCachedRawMessages(chatId));
    const active = {
      controller: new AbortController(),
      initiallyEmpty: initial.items.length === 0,
    };
    scope.current = active;
    fetchMessages();

    const drafts = outbox.current;
    return () => {
      active.controller.abort();
      uploadController.current?.abort();
      for (const draft of drafts.values()) {
        if (!draft.running) draft.release?.();
      }
      drafts.clear();
    };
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

      const mentionRanges = data.data?.mentionRanges ?? [];
      setMessages((prev) =>
        prev.map((m) =>
          String(m.message_id) === String(targetId)
            ? {
                ...m,
                content: trimmedText,
                mention_ranges: mentionRanges,
                is_edited: true,
              }
            : m,
        ),
      );

      mergeRawChatMessages(chatId, [
        {
          MESSAGE_ID: targetId,
          CHAT_ID: Number(chatId),
          MESSAGE_TEXT: trimmedText,
          MENTION_RANGES: mentionRanges,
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
    async (message, targetChatIds = [], chatName) => {
      if (!message?.message_id || !token || targetChatIds.length === 0) return;

      try {
        const announcement = getForwardedAnnouncement(
          message,
          chatId,
          chatName,
        );
        const sourceAttachments =
          announcement?.copyAttachments === false
            ? []
            : message.attachments || [];
        const attachments = sourceAttachments.map((attachment) => ({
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
            messageText: announcement?.content ?? (message.content || null),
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

  const runDraft = async (draft) => {
    const active = scope.current;
    if (!active || active.controller.signal.aborted || draft.running)
      return false;
    const needsUpload = Boolean(draft.attachment && !draft.uploaded);
    if (needsUpload && mediaUploadGate.isActive()) {
      setMediaError("Please wait until the current upload is complete.");
      return false;
    }
    draft.running = true;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    active.controller.signal.addEventListener("abort", cancel, { once: true });
    setMessages((previous) =>
      previous.map((message) =>
        message.message_id === draft.localId
          ? { ...message, local_status: needsUpload ? "uploading" : "pending" }
          : message,
      ),
    );

    let deadline;
    try {
      if (needsUpload) {
        uploadController.current = controller;
        setUploading(true);
        setCanCancelUpload(true);
        try {
          draft.uploaded = await mediaUploadGate.run(() =>
            uploadMedia(draft.attachment, token, controller),
          );
        } finally {
          if (uploadController.current === controller) {
            uploadController.current = null;
            setCanCancelUpload(false);
            setUploading(false);
          }
        }
        if (controller.signal.aborted) throw new Error("Upload cancelled.");
        const { secure_url, width, height } = draft.uploaded;
        if (width > 0 && height > 0)
          setCachedAspectRatio(secure_url, width / height);
        setMessages((previous) =>
          previous.map((message) =>
            message.message_id === draft.localId
              ? { ...message, local_status: "pending" }
              : message,
          ),
        );
      }

      deadline = setTimeout(cancel, 25_000);
      const data = await createMessage({
        token,
        chatId,
        messageText: draft.caption,
        messageType: draft.type,
        replyTo: draft.replyTo,
        clientMessageId: draft.id,
        roleId: draft.roleId,
        attachments: draft.uploaded
          ? [
              {
                fileName: draft.attachment.name,
                url: draft.uploaded.secure_url,
                fileType: draft.attachment.mimeType,
                fileSize: draft.uploaded.bytes,
                width: draft.uploaded.width ?? draft.attachment.width,
                height: draft.uploaded.height ?? draft.attachment.height,
                durationSeconds: draft.attachment.durationSeconds,
              },
            ]
          : undefined,
        signal: controller.signal,
      });
      if (!data?.data?.MESSAGE_ID)
        throw new Error("Message acknowledgement was missing.");
      if (!active.controller.signal.aborted) {
        addIncomingMessage({ ...data.data, CLIENT_MESSAGE_ID: draft.id });
      }
      outbox.current.delete(draft.id);
      draft.release?.();
      return true;
    } catch (err) {
      if (active.controller.signal.aborted) {
        draft.release?.();
        return false;
      }
      if (err.status === 401 || isTokenExpiredError(null, err.message)) {
        await handleSessionExpired();
        return false;
      }
      // a socket acknowledgement can arrive even if the HTTP request timed out
      if (!outbox.current.has(draft.id)) return true;
      setMessages((previous) =>
        previous.map((message) =>
          message.message_id === draft.localId
            ? { ...message, local_status: "failed" }
            : message,
        ),
      );
      return false;
    } finally {
      clearTimeout(deadline);
      active.controller.signal.removeEventListener("abort", cancel);
      draft.running = false;
    }
  };

  const queueDraft = (caption, attachment = null, roleId = null) => {
    if (
      !chatId ||
      !token ||
      !currentUserId ||
      !scope.current ||
      scope.current.controller.signal.aborted
    )
      return false;
    if (outbox.current.size >= 20) {
      Alert.alert(
        "Too many unsent messages",
        "Retry or discard an unsent message first.",
      );
      return false;
    }
    const id =
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    const type =
      { image: "IMAGE", video: "VIDEO", audio: "AUDIO", document: "DOCUMENT" }[
        attachment?.kind
      ] ??
      (attachment?.mimeType?.startsWith("audio/")
        ? "AUDIO"
        : attachment
          ? "DOCUMENT"
          : "TEXT");
    const localId = `local:${id}`;
    const replyTo = confirmedMessageId(replyMessage);
    const draft = {
      id,
      localId,
      type,
      caption,
      replyTo,
      roleId,
      attachment,
      release: attachment && retainAttachment(attachment),
    };
    outbox.current.set(id, draft);
    const message = normalizeMessage({
      MESSAGE_ID: localId,
      CLIENT_MESSAGE_ID: id,
      CHAT_ID: Number(chatId),
      SENDER_ID: currentUserId,
      MESSAGE_TEXT: caption,
      MESSAGE_TYPE: type,
      SENT_AT: new Date().toISOString(),
      REPLY_TO: replyTo,
      ATTACHMENTS: attachment
        ? [
            {
              URL: attachment.uri,
              FILE_NAME: attachment.name,
              FILE_TYPE: attachment.mimeType,
              WIDTH: attachment.width,
              HEIGHT: attachment.height,
              DURATION_SECONDS: attachment.durationSeconds,
            },
          ]
        : [],
    });
    setMessages((previous) => [
      ...previous,
      { ...message, local_status: attachment ? "uploading" : "pending" },
    ]);
    setReplyMessage(null);
    void runDraft(draft);
    return true;
  };

  // sends an outgoing text message
  const sendMessage = (roleId = null) => {
    if (editingMessage) return saveEditedMessage();
    if (!text.trim() || !queueDraft(text.trim(), null, roleId)) return false;
    setText("");
    return true;
  };

  // sends the selected attachment as a chat message
  const sendAttachment = (attachmentOverride = null, roleId = null) => {
    const attachment = attachmentOverride || selectedAttachment;
    if (!attachment || sending || mediaUploadGate.isActive()) return false;
    setMediaError("");
    if (
      !queueDraft(
        attachmentOverride ? null : text.trim() || null,
        attachment,
        roleId,
      )
    )
      return false;
    if (!attachmentOverride) {
      setSelectedAttachment(null);
      setText("");
    }
    return true;
  };

  // failed sends retain their original client id and reuse an already uploaded file
  const handleUnsentMessage = (message) => {
    const draft = outbox.current.get(message.client_message_id);
    if (message.local_status !== "failed" || !draft || draft.running) return;
    Alert.alert("Message not sent", "Retry or discard this message.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Discard",
        style: "destructive",
        onPress: () => {
          if (draft.running || !outbox.current.delete(draft.id)) return;
          draft.release?.();
          setMessages((previous) =>
            previous.filter((item) => item.message_id !== draft.localId),
          );
        },
      },
      {
        text: "Retry",
        onPress: () => {
          if (outbox.current.has(draft.id)) void runDraft(draft);
        },
      },
    ]);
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
    messagesRef,
    sendMessage,
    sendAttachment,
    handleUnsentMessage,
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
