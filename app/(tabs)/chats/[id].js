import { fetchWithDatabaseRetry } from "../../../utils/databaseRetry";
import AppIcon from "../../../components/AppIcon";
import { useHeaderHeight } from "@react-navigation/elements";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Menu, Portal, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ChatWallpaperModal from "../../../components/chat-info/ChatWallpaperModal";
import AttachmentMenu from "../../../components/chat/AttachmentMenu";
import ChatComposer from "../../../components/chat/ChatComposer";
import ChatHeader from "../../../components/chat/ChatHeader";
import MediaViewerModal from "../../../components/chat/MediaViewerModal";
import MessageActionsModal from "../../../components/chat/MessageActionsModal";
import MessageBubble from "../../../components/chat/MessageBubble";
import { API_URL } from "../../../constants/API";
import { useChatActions } from "../../../hooks/useChatActions";
import { useChatAttachments } from "../../../hooks/useChatAttachments";
import { useChatMessages } from "../../../hooks/useChatMessages";
import { useChatSession } from "../../../hooks/useChatSession";
import { useSocket } from "../../../hooks/useSocket";
import { getCachedChats } from "../../../services/chatCacheService";
import { stopAllMediaPlayback } from "../../../components/chat/VoiceMessagePlayer";
import { getSocket } from "../../../services/socket";
import {
  loadChatWallpaper,
  syncChatWallpaperFromServer,
} from "../../../services/wallpaperService";
import { createChatStyles } from "../../../styles/chatStyles";
import { getDefaultWallpaperColor } from "../../../constants/YellowTheme";

const keyExtractor = (item, index) => String(item.message_id ?? index);

export default function ChatPage() {
  const { id } = useLocalSearchParams();
  const chatSocket = useSocket();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const styles = useMemo(() => createChatStyles(theme), [theme]);
  const chatId = Array.isArray(id) ? id[0] : id;

  const flatListRef = useRef(null);
  const scrollOffsetRef = useRef(0);
  const isRestoringScrollRef = useRef(false);
  const hasMessagesRef = useRef(false);
  const userHasScrolledRef = useRef(false);
  const isUserDraggingRef = useRef(false);
  const previousMessagesLengthRef = useRef(0);
  const isNearBottomRef = useRef(true);
  const isScreenFocusedRef = useRef(true);

  const {
    isChatMuted,
    fetchMuteStatus,
    applyMute,
    wallpaper,
    setWallpaper,
    wallpaperModalVisible,
    setWallpaperModalVisible,
    savingWallpaper,
    handlePickWallpaperPhoto,
    handleSelectWallpaperPreset,
    handleResetWallpaper,
  } = useChatActions(chatId);
  const [chatMenuVisible, setChatMenuVisible] = useState(false);
  const [muteStatusLoading, setMuteStatusLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);

  const cachedHeaderChat = useMemo(
    () =>
      getCachedChats().find(
        (item) => String(item.CHAT_ID ?? item.chat_id) === String(chatId),
      ) || null,
    [chatId],
  );

  const [chatInfo, setChatInfo] = useState(cachedHeaderChat);
  const [chatInfoLoading, setChatInfoLoading] = useState(!cachedHeaderChat);
  const [otherUserOnline, setOtherUserOnline] = useState(
    cachedHeaderChat?.OTHER_IS_ONLINE === "Y" ||
      cachedHeaderChat?.OTHER_IS_ONLINE === true,
  );
  const [otherUserLastSeen, setOtherUserLastSeen] = useState(null);
  const [attachmentMenuVisible, setAttachmentMenuVisible] = useState(false);

  const [pinnedItems, setPinnedItems] = useState([]);
  const [pinnedIndex, setPinnedIndex] = useState(0);
  const [pinnedDismissed, setPinnedDismissed] = useState(false);

  const [viewerVisible, setViewerVisible] = useState(false);
  const [activeMedia, setActiveMedia] = useState({
    url: "",
    resolvedUri: "",
    type: "image",
    name: "",
    aspectRatio: 16 / 9,
  });

  const {
    token,
    currentUserId,
    loading: sessionLoading,
    error: sessionError,
  } = useChatSession();

  const {
    messages,
    loading: messagesLoading,
    loadingOlder,
    hasMore,
    loadOlderMessages,
    setMessages,
    error,
    setError,
    sendMessage,
    sendAttachment,
    sending,
    uploading,
    replyMessage,
    setReplyMessage,
    editingMessage,
    startEditingMessage,
    cancelEditingMessage,
    toggleStarMessage,
    forwardMessage,
    deleteMessage,
    applyDeletedMessageLocally,
    selectedAttachment,
    setSelectedAttachment,
    text,
    setText,
    fetchMessages,
    addIncomingMessage,
  } = useChatMessages({
    chatId,
    token,
    currentUserId,
  });

  const { capturePhoto, recordVideo, pickMedia, pickDocument } =
    useChatAttachments({
      onAttachmentSelected: setSelectedAttachment,
      onCloseMenu: () => setAttachmentMenuVisible(false),
    });

  const loading = sessionLoading || messagesLoading;
  const displayError = sessionError || error;

  // Newest-first order for inverted FlatList so offset 0 is natively the bottom
  const invertedMessages = useMemo(
    () => (Array.isArray(messages) ? [...messages].reverse() : []),
    [messages],
  );

  // loads notices and assignments for the pinned area
  const loadPinnedAnnouncements = useCallback(async () => {
    if (!chatId || !token) return;

    try {
      const [noticesRes, assignmentsRes] = await Promise.all([
        fetchWithDatabaseRetry(`${API_URL}/api/chats/${chatId}/notices`, {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null),
        fetchWithDatabaseRetry(`${API_URL}/api/chats/${chatId}/assignments`, {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null),
      ]);

      const combined = [];

      if (noticesRes && noticesRes.ok) {
        const nData = await noticesRes.json().catch(() => ({}));
        for (const n of nData.notices || []) {
          combined.push({
            key: `notice-${n.noticeId}`,
            kind: "NOTICE",
            id: n.noticeId,
            title: n.title,
            preview: n.content || "Tap to view notice",
            createdAt: n.createdAt ? new Date(n.createdAt).getTime() : 0,
          });
        }
      }

      if (assignmentsRes && assignmentsRes.ok) {
        const aData = await assignmentsRes.json().catch(() => ({}));
        for (const a of aData.assignments || []) {
          const dueLabel = a.dueDate
            ? `Due ${new Date(a.dueDate).toLocaleDateString([], {
                day: "numeric",
                month: "short",
              })}`
            : "";
          combined.push({
            key: `assignment-${a.assignmentId}`,
            kind: "ASSIGNMENT",
            id: a.assignmentId,
            title: a.title,
            preview:
              a.description || dueLabel || "Tap to view & submit assignment",
            createdAt: a.createdAt ? new Date(a.createdAt).getTime() : 0,
          });
        }
      }

      combined.sort((a, b) => b.createdAt - a.createdAt);
      const topPinned = combined.slice(0, 3);

      setPinnedItems(topPinned);
      setPinnedIndex((prev) =>
        topPinned.length === 0 ? 0 : Math.min(prev, topPinned.length - 1),
      );
    } catch (err) {
      console.warn("[PinnedBanner] Failed to load pinned items:", err);
    }
  }, [chatId, token]);

  const resolvedChatInfo = useMemo(() => {
    if (chatInfo) return chatInfo;
    if (!Array.isArray(messages) || messages.length === 0) return null;

    const otherMsg = messages.find(
      (m) =>
        m?.sender_id != null &&
        currentUserId != null &&
        String(m.sender_id) !== String(currentUserId),
    );

    if (!otherMsg) return null;

    return {
      CHAT_ID: Number(chatId),
      OTHER_USER_ID: otherMsg.sender_id,
      OTHER_FULL_NAME: otherMsg.sender_name || "User",
      OTHER_USERNAME: otherMsg.sender_username || "",
      OTHER_PROFILE_PICTURE: otherMsg.sender_avatar || null,
    };
  }, [chatInfo, messages, currentUserId, chatId]);

  // restores the last saved position in the message list
  const applySavedScrollOffset = useCallback(() => {
    const savedOffset = scrollOffsetRef.current;
    if (savedOffset <= 0) return;
    flatListRef.current?.scrollToOffset({
      offset: savedOffset,
      animated: false,
    });
  }, []);

  const prepareForNavigation = useCallback(() => {
    isScreenFocusedRef.current = false;
    if (scrollOffsetRef.current > 0) {
      isRestoringScrollRef.current = true;
    }
  }, []);

  const scrollToAbsoluteBottom = useCallback((animated = true) => {
    if (!isScreenFocusedRef.current || isRestoringScrollRef.current) return;
    scrollOffsetRef.current = 0;
    flatListRef.current?.scrollToOffset({
      offset: 0,
      animated,
    });
  }, []);

  useEffect(() => {
    scrollOffsetRef.current = 0;
    isRestoringScrollRef.current = false;
    userHasScrolledRef.current = false;
    isUserDraggingRef.current = false;
    previousMessagesLengthRef.current = 0;
    isNearBottomRef.current = true;
    setPinnedIndex(0);
    setPinnedDismissed(false);
    setActionMessage(null);
  }, [chatId]);

  useFocusEffect(
    useCallback(() => {
      isScreenFocusedRef.current = true;
      const savedOffset = scrollOffsetRef.current;
      let outerRaf = null;
      let innerRaf = null;

      if (savedOffset > 0) {
        isRestoringScrollRef.current = true;
        userHasScrolledRef.current = true;
        isNearBottomRef.current = false;
        applySavedScrollOffset();

        outerRaf = requestAnimationFrame(() => {
          applySavedScrollOffset();
          innerRaf = requestAnimationFrame(() => {
            applySavedScrollOffset();
            isRestoringScrollRef.current = false;
          });
        });
      }

      if (chatId) {
        loadChatWallpaper(chatId).then(setWallpaper);
      }
      loadPinnedAnnouncements();

      return () => {
        if (outerRaf !== null) cancelAnimationFrame(outerRaf);
        if (innerRaf !== null) cancelAnimationFrame(innerRaf);
        stopAllMediaPlayback();
        prepareForNavigation();
      };
    }, [
      chatId,
      loadPinnedAnnouncements,
      applySavedScrollOffset,
      prepareForNavigation,
    ]),
  );

  const latestMessageId = messages[messages.length - 1]?.message_id;

  // only mark messages seen while this conversation is visible
  useFocusEffect(
    useCallback(() => {
      if (!chatSocket || !chatId || !latestMessageId || loading) return;

      const markSeen = () => {
        if (chatSocket.connected && AppState.currentState === "active") {
          chatSocket.emit("chat_seen", { chatId, throughId: latestMessageId });
        }
      };
      markSeen();
      chatSocket.on("connect", markSeen);
      const subscription = AppState.addEventListener("change", markSeen);
      return () => {
        chatSocket.off("connect", markSeen);
        subscription.remove();
      };
    }, [chatSocket, chatId, latestMessageId, loading]),
  );

  useEffect(() => {
    if (!chatId || !token) return;

    const socket = chatSocket;
    if (!socket) return;

    const join = () => socket.emit("join_chat", { chatId });
    const rejoin = () => {
      join();
      fetchMessages();
    };
    if (socket.connected) join();
    socket.on("connect", rejoin);

    return () => {
      socket.off("connect", rejoin);
      if (socket.connected) socket.emit("leave_chat", { chatId });
    };
  }, [chatId, token, chatSocket, fetchMessages]);

  useEffect(() => {
    if (!chatId || !token) return;

    const socket = chatSocket;
    if (!socket) return;

    const handleReceiveMessage = (message) => {
      const incomingChatId =
        message.CHAT_ID ?? message.chat_id ?? message.chatId;

      if (String(incomingChatId) !== String(chatId)) {
        return;
      }

      addIncomingMessage(message);

      const msgType = String(
        message.MESSAGE_TYPE ?? message.message_type ?? "",
      ).toUpperCase();
      const msgText = String(
        message.MESSAGE_TEXT ?? message.content ?? "",
      ).trim();

      if (
        msgType === "ANNOUNCEMENT" ||
        /^📢\s*NOTICE:/i.test(msgText) ||
        /^📝\s*ASSIGNMENT:/i.test(msgText)
      ) {
        setPinnedDismissed(false);
        setPinnedIndex(0);
        loadPinnedAnnouncements();
      }
    };

    const handleMessageEdited = (payload) => {
      const incomingChatId =
        payload?.chatId ?? payload?.CHAT_ID ?? payload?.chat_id;
      if (incomingChatId && String(incomingChatId) !== String(chatId)) {
        return;
      }

      const targetId =
        payload?.messageId ?? payload?.MESSAGE_ID ?? payload?.message_id;
      const updatedText =
        payload?.messageText ??
        payload?.MESSAGE_TEXT ??
        payload?.content ??
        payload?.text;

      if (!targetId || updatedText === undefined) return;

      setMessages((prev) =>
        prev.map((m) =>
          String(m.message_id) === String(targetId)
            ? { ...m, content: String(updatedText), is_edited: true }
            : m,
        ),
      );
    };

    const handleMessageDeleted = (payload) => {
      const incomingChatId =
        payload?.chatId ?? payload?.CHAT_ID ?? payload?.chat_id;
      if (incomingChatId && String(incomingChatId) !== String(chatId)) {
        return;
      }

      const targetId =
        payload?.messageId ?? payload?.MESSAGE_ID ?? payload?.message_id;
      if (!targetId) return;

      applyDeletedMessageLocally(targetId, payload?.mode || "everyone");
    };

    const handlePinnedUpdate = (payload) => {
      const incomingChatId = payload?.chatId ?? payload?.CHAT_ID;
      if (incomingChatId && String(incomingChatId) !== String(chatId)) {
        return;
      }
      setPinnedDismissed(false);
      setPinnedIndex(0);
      loadPinnedAnnouncements();
    };

    const handleWallpaperUpdated = (payload) => {
      const incomingChatId = payload?.chatId ?? payload?.CHAT_ID;
      if (!incomingChatId || String(incomingChatId) !== String(chatId)) {
        return;
      }
      if ("wallpaper" in payload) {
        syncChatWallpaperFromServer(chatId, payload.wallpaper).then(
          setWallpaper,
        );
      }
    };

    socket.on("receive_message", handleReceiveMessage);
    socket.on("message_edited", handleMessageEdited);
    socket.on("message_deleted", handleMessageDeleted);
    socket.on("group_pinned_update", handlePinnedUpdate);
    socket.on("chat_wallpaper_updated", handleWallpaperUpdated);

    return () => {
      socket.off("receive_message", handleReceiveMessage);
      socket.off("message_edited", handleMessageEdited);
      socket.off("message_deleted", handleMessageDeleted);
      socket.off("group_pinned_update", handlePinnedUpdate);
      socket.off("chat_wallpaper_updated", handleWallpaperUpdated);
    };
  }, [
    chatId,
    token,
    addIncomingMessage,
    applyDeletedMessageLocally,
    loadPinnedAnnouncements,
    chatSocket,
    setMessages,
  ]);

  useEffect(() => {
    if (!chatId || !token) return;

    const socket = chatSocket;
    if (!socket) return;

    const handleMessageStatus = (statusUpdate) => {
      const incomingChatId =
        statusUpdate.chatId ?? statusUpdate.CHAT_ID ?? statusUpdate.chat_id;

      if (incomingChatId && String(incomingChatId) !== String(chatId)) {
        return;
      }

      const messageId =
        statusUpdate.messageId ??
        statusUpdate.MESSAGE_ID ??
        statusUpdate.message_id;

      const status =
        statusUpdate.status ??
        statusUpdate.STATUS ??
        statusUpdate.message_status;

      if (!status || (!messageId && !Array.isArray(statusUpdate.messageIds)))
        return;
      const ids = new Set((statusUpdate.messageIds ?? [messageId]).map(String));
      const nextStatus = String(status).toUpperCase();

      setMessages((previousMessages) =>
        previousMessages.map((message) => {
          if (
            !ids.has(String(message.message_id)) ||
            String(message.sender_id) !== String(currentUserId) ||
            String(message.sender_id) === String(statusUpdate.userId) ||
            message.message_status === "SEEN" ||
            message.message_status === nextStatus
          ) {
            return message;
          }
          return {
            ...message,
            message_status: nextStatus,
          };
        }),
      );
    };

    socket.on("message_status", handleMessageStatus);

    return () => {
      socket.off("message_status", handleMessageStatus);
    };
  }, [chatId, token, setMessages, chatSocket, currentUserId]);

  useEffect(() => {
    if (!chatId || !token) return;

    let cancelled = false;

    const loadChatInfo = async () => {
      try {
        if (!cachedHeaderChat) {
          setChatInfoLoading(true);
        }

        const response = await fetchWithDatabaseRetry(
          `${API_URL}/api/chats?limit=50&offset=0`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json",
            },
          },
        );

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            data.message || data.error || "Failed to load chat details.",
          );
        }

        const chats = Array.isArray(data.chats) ? data.chats : [];
        const selectedChat = chats.find(
          (item) => String(item.CHAT_ID ?? item.chat_id) === String(chatId),
        );

        if (!cancelled && selectedChat) {
          setChatInfo(selectedChat);
          if ("WALLPAPER" in selectedChat) {
            syncChatWallpaperFromServer(
              chatId,
              selectedChat.WALLPAPER || null,
            ).then(setWallpaper);
          }
          const initialOnline =
            selectedChat.OTHER_IS_ONLINE === "Y" ||
            selectedChat.OTHER_IS_ONLINE === true;
          setOtherUserOnline(initialOnline);
          if (initialOnline) {
            setOtherUserLastSeen(null);
          }
        }
      } catch {
        if (!cancelled && !cachedHeaderChat) {
          setChatInfo(null);
        }
      } finally {
        if (!cancelled) {
          setChatInfoLoading(false);
        }
      }
    };

    loadChatInfo();

    return () => {
      cancelled = true;
    };
  }, [chatId, token, cachedHeaderChat]);

  useEffect(() => {
    if (!chatId || !token || !resolvedChatInfo?.OTHER_USER_ID) {
      return;
    }

    const socket = getSocket();
    if (!socket) return;

    const otherUserId = Number(resolvedChatInfo.OTHER_USER_ID);

    const formatLastSeen = (lastSeen) => {
      if (!lastSeen) return null;
      const date = new Date(lastSeen);
      if (Number.isNaN(date.getTime())) return null;

      const now = new Date();
      const isToday =
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate();

      if (isToday) {
        return `today at ${date.toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        })}`;
      }

      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      const isYesterday =
        date.getFullYear() === yesterday.getFullYear() &&
        date.getMonth() === yesterday.getMonth() &&
        date.getDate() === yesterday.getDate();

      if (isYesterday) {
        return `yesterday at ${date.toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        })}`;
      }

      return `on ${date.toLocaleDateString([], {
        day: "numeric",
        month: "short",
        year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
      })} at ${date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })}`;
    };

    const handleUserStatus = (statusUpdate) => {
      const incomingUserId =
        statusUpdate?.userId ?? statusUpdate?.USER_ID ?? statusUpdate?.user_id;

      if (!incomingUserId || String(incomingUserId) !== String(otherUserId)) {
        return;
      }

      const status = String(
        statusUpdate?.status ?? statusUpdate?.STATUS ?? "OFFLINE",
      ).toUpperCase();

      const online = status === "ONLINE";
      setOtherUserOnline(online);
      setOtherUserLastSeen(
        online ? null : formatLastSeen(statusUpdate?.lastSeen),
      );
    };

    socket.on("user_status", handleUserStatus);
    socket.emit("get_user_status", { userId: otherUserId });

    return () => {
      socket.off("user_status", handleUserStatus);
    };
  }, [chatId, token, resolvedChatInfo?.OTHER_USER_ID]);

  useEffect(() => {
    hasMessagesRef.current = messages.length > 0;
    const previousLength = previousMessagesLengthRef.current;

    if (
      isScreenFocusedRef.current &&
      !isRestoringScrollRef.current &&
      previousLength > 0 &&
      messages.length > previousLength &&
      !loadingOlder &&
      (isNearBottomRef.current || !userHasScrolledRef.current)
    ) {
      requestAnimationFrame(() => {
        scrollToAbsoluteBottom(true);
      });
    }

    previousMessagesLengthRef.current = messages.length;
  }, [messages.length, loadingOlder, scrollToAbsoluteBottom]);

  useEffect(() => {
    const handleKeyboardShow = () => {
      if (
        !isScreenFocusedRef.current ||
        isRestoringScrollRef.current ||
        !hasMessagesRef.current
      ) {
        return;
      }
      if (isNearBottomRef.current || !userHasScrolledRef.current) {
        setTimeout(() => {
          scrollToAbsoluteBottom(true);
        }, 60);
      }
    };

    const subscriptions = [
      Keyboard.addListener("keyboardDidShow", handleKeyboardShow),
    ];

    if (Platform.OS === "ios") {
      subscriptions.push(
        Keyboard.addListener("keyboardWillShow", handleKeyboardShow),
      );
    }

    return () => {
      subscriptions.forEach((sub) => sub.remove());
    };
  }, [scrollToAbsoluteBottom]);

  const handleSendMessage = async () => {
    const wasEditing = Boolean(editingMessage);
    const success = await sendMessage();
    if (success && !wasEditing) {
      isRestoringScrollRef.current = false;
      userHasScrolledRef.current = false;
      isNearBottomRef.current = true;
      scrollOffsetRef.current = 0;
      requestAnimationFrame(() => {
        scrollToAbsoluteBottom(true);
      });
    }
  };

  const handleSendAttachment = async (attachmentOverride = null) => {
    const success = await sendAttachment(attachmentOverride);
    if (success) {
      isRestoringScrollRef.current = false;
      userHasScrolledRef.current = false;
      isNearBottomRef.current = true;
      scrollOffsetRef.current = 0;
      requestAnimationFrame(() => {
        scrollToAbsoluteBottom(true);
      });
    }
  };

  const handleRetry = () => {
    setError("");
    fetchMessages();
  };

  const messageByIdMap = useMemo(() => {
    const map = new Map();
    for (const m of messages) {
      if (m?.message_id != null) {
        map.set(String(m.message_id), m);
      }
    }
    return map;
  }, [messages]);

  const handleMessageLongPress = useCallback((message) => {
    setActionMessage(message);
  }, []);

  const handleOpenMedia = useCallback((mediaPayload) => {
    setActiveMedia({
      url: mediaPayload.url || "",
      resolvedUri: mediaPayload.resolvedUri || "",
      type: mediaPayload.type || "image",
      name: mediaPayload.name || "media",
      aspectRatio: mediaPayload.aspectRatio || 16 / 9,
    });
    setViewerVisible(true);
  }, []);

  const handleOpenAnnouncement = useCallback(
    (kind) => {
      if (!chatId) return;
      prepareForNavigation();
      if (kind === "ASSIGNMENT") {
        router.push(`/chats/assignments/${chatId}`);
      } else {
        router.push(`/chats/notices/${chatId}`);
      }
    },
    [chatId, router, prepareForNavigation],
  );

  const renderMessageItem = useCallback(
    ({ item }) => {
      if (item.message_type === "WALLPAPER_CHANGE") {
        return (
          <View style={styles.chatActivityNotice}>
            <Text style={styles.chatActivityNoticeText}>{item.content}</Text>
          </View>
        );
      }

      return (
        <MessageBubble
          message={item}
          replyPreview={
            item.reply_to
              ? messageByIdMap.get(String(item.reply_to)) || null
              : null
          }
          currentUserId={currentUserId}
          theme={theme}
          styles={styles}
          onLongPress={handleMessageLongPress}
          onOpenMedia={handleOpenMedia}
          onOpenAnnouncement={handleOpenAnnouncement}
        />
      );
    },
    [
      messageByIdMap,
      currentUserId,
      theme,
      styles,
      handleMessageLongPress,
      handleOpenMedia,
      handleOpenAnnouncement,
    ],
  );

  const activePinnedItem =
    !pinnedDismissed && pinnedItems.length > 0
      ? pinnedItems[pinnedIndex % pinnedItems.length]
      : null;

  const screenHeader = (
    <Stack.Screen
      options={{
        headerStyle: {
          backgroundColor: theme.colors.background,
          height: insets.top + 56,
        },
        headerTitle: () => (
          <ChatHeader
            chat={resolvedChatInfo}
            loading={chatInfoLoading && !resolvedChatInfo}
            isOnline={otherUserOnline}
            lastSeen={otherUserLastSeen}
            styles={styles}
          />
        ),
        headerRight: () => (
          <Menu
            visible={chatMenuVisible}
            onDismiss={() => setChatMenuVisible(false)}
            anchor={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chat options"
                accessibilityState={{ expanded: chatMenuVisible }}
                onPress={async () => {
                  setChatMenuVisible(true);
                  setMuteStatusLoading(true);
                  try {
                    await fetchMuteStatus(token);
                  } finally {
                    setMuteStatusLoading(false);
                  }
                }}
                hitSlop={10}
                style={{ padding: 5, marginRight: 6 }}
              >
                <AppIcon
                  name="ellipsis-horizontal"
                  size={30}
                  color={theme.colors.primary}
                />
              </Pressable>
            }
          >
            <Menu.Item
              title={isChatMuted ? "Unmute" : "Mute"}
              leadingIcon="bell-outline"
              disabled={!token || muteStatusLoading}
              onPress={() => {
                setChatMenuVisible(false);
                applyMute(isChatMuted ? "unmute" : "off");
              }}
            />
            <Menu.Item
              title="Change wallpaper"
              leadingIcon="image-outline"
              disabled={
                !token || loading || (displayError && messages.length === 0)
              }
              onPress={() => {
                setChatMenuVisible(false);
                setWallpaperModalVisible(true);
              }}
            />
            <Menu.Item
              title="Delete chat"
              leadingIcon="trash-outline"
              disabled
            />
            <Menu.Item
              title="View info"
              leadingIcon="information-circle-outline"
              onPress={() => {
                setChatMenuVisible(false);
                prepareForNavigation();
                router.push(`/chats/info/${chatId}`);
              }}
            />
          </Menu>
        ),
      }}
    />
  );

  if (loading && !sessionError) {
    return (
      <View style={styles.errorContainer}>
        {screenHeader}
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={styles.statusText}>Loading messages...</Text>
      </View>
    );
  }

  if (displayError && messages.length === 0) {
    return (
      <View style={styles.errorContainer}>
        {screenHeader}
        <AppIcon
          name="alert-circle-outline"
          size={38}
          color={theme.colors.onSurfaceVariant}
        />
        <Text style={styles.errorText}>{displayError}</Text>
        {!sessionError && (
          <Pressable style={styles.retryButton} onPress={handleRetry}>
            <Text style={styles.retryButtonText}>Try again</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {screenHeader}

      <View
        style={[
          styles.chatBackground,
          {
            backgroundColor: getDefaultWallpaperColor(theme.dark),
            paddingBottom: insets.bottom,
          },
        ]}
      >
        {wallpaper?.type === "image" && wallpaper?.uri ? (
          <Image
            source={{ uri: wallpaper.uri }}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: "100%",
              height: "100%",
              opacity: theme.dark ? 0.45 : 0.85,
            }}
            resizeMode="cover"
            pointerEvents="none"
          />
        ) : wallpaper?.type === "color" && wallpaper?.color ? (
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: wallpaper.color,
            }}
            pointerEvents="none"
          />
        ) : null}

        <KeyboardAvoidingView
          style={styles.chatBackground}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={headerHeight}
        >
          {activePinnedItem && (
            <View
              style={[
                pinnedStyles.banner,
                {
                  backgroundColor: theme.colors.surface,
                  borderBottomColor: theme.colors.outlineVariant,
                },
              ]}
            >
              {pinnedItems.length > 1 && (
                <View style={pinnedStyles.indicatorColumn}>
                  {pinnedItems.map((pItem, idx) => {
                    const isCurrent = idx === pinnedIndex % pinnedItems.length;
                    return (
                      <View
                        key={pItem.key}
                        style={[
                          pinnedStyles.indicatorPill,
                          {
                            backgroundColor: isCurrent
                              ? activePinnedItem.kind === "ASSIGNMENT"
                                ? theme.colors.tertiary
                                : theme.colors.primary
                              : theme.colors.outlineVariant,
                          },
                        ]}
                      />
                    );
                  })}
                </View>
              )}

              <Pressable
                style={pinnedStyles.bannerMain}
                onPress={() => handleOpenAnnouncement(activePinnedItem.kind)}
              >
                <View
                  style={[
                    pinnedStyles.iconBox,
                    {
                      backgroundColor:
                        activePinnedItem.kind === "ASSIGNMENT"
                          ? theme.colors.tertiaryContainer
                          : theme.colors.primaryContainer,
                    },
                  ]}
                >
                  <AppIcon
                    name={
                      activePinnedItem.kind === "ASSIGNMENT"
                        ? "document-text"
                        : "megaphone"
                    }
                    size={16}
                    color={
                      activePinnedItem.kind === "ASSIGNMENT"
                        ? theme.colors.onTertiaryContainer
                        : theme.colors.onPrimaryContainer
                    }
                  />
                </View>

                <View style={pinnedStyles.textColumn}>
                  <View style={pinnedStyles.labelRow}>
                    <AppIcon
                      name="pin"
                      size={11}
                      color={
                        activePinnedItem.kind === "ASSIGNMENT"
                          ? theme.colors.tertiary
                          : theme.colors.primary
                      }
                    />
                    <Text
                      style={[
                        pinnedStyles.labelText,
                        {
                          color:
                            activePinnedItem.kind === "ASSIGNMENT"
                              ? theme.colors.tertiary
                              : theme.colors.primary,
                        },
                      ]}
                    >
                      {activePinnedItem.kind === "ASSIGNMENT"
                        ? "Pinned Assignment"
                        : "Pinned Notice"}
                      {pinnedItems.length > 1
                        ? ` (${(pinnedIndex % pinnedItems.length) + 1}/${
                            pinnedItems.length
                          })`
                        : ""}
                    </Text>
                  </View>

                  <Text
                    numberOfLines={1}
                    style={[
                      pinnedStyles.titleText,
                      { color: theme.colors.onSurface },
                    ]}
                  >
                    {activePinnedItem.title}
                    <Text
                      style={[
                        pinnedStyles.previewText,
                        { color: theme.colors.onSurfaceVariant },
                      ]}
                    >
                      {activePinnedItem.preview
                        ? ` — ${activePinnedItem.preview}`
                        : ""}
                    </Text>
                  </Text>
                </View>
              </Pressable>

              {pinnedItems.length > 1 && (
                <Pressable
                  hitSlop={8}
                  onPress={() =>
                    setPinnedIndex((prev) => (prev + 1) % pinnedItems.length)
                  }
                  style={pinnedStyles.actionIconBtn}
                >
                  <AppIcon
                    name="chevron-down"
                    size={18}
                    color={theme.colors.onSurfaceVariant}
                  />
                </Pressable>
              )}

              <Pressable
                hitSlop={8}
                onPress={() => setPinnedDismissed(true)}
                style={pinnedStyles.actionIconBtn}
              >
                <AppIcon
                  name="close"
                  size={18}
                  color={theme.colors.onSurfaceVariant}
                />
              </Pressable>
            </View>
          )}

          {attachmentMenuVisible && (
            <AttachmentMenu
              styles={styles}
              onMediaPress={pickMedia}
              onDocumentPress={pickDocument}
            />
          )}

          {displayError ? (
            <Pressable style={styles.inlineError} onPress={handleRetry}>
              <Text style={styles.inlineErrorText}>
                {displayError} Tap to retry.
              </Text>
            </Pressable>
          ) : null}

          <FlatList
            ref={flatListRef}
            data={invertedMessages}
            inverted={invertedMessages.length > 0}
            keyExtractor={keyExtractor}
            renderItem={renderMessageItem}
            initialNumToRender={25}
            maxToRenderPerBatch={25}
            windowSize={11}
            contentContainerStyle={[
              styles.messageList,
              { paddingTop: 18, paddingBottom: 18 },
            ]}
            showsVerticalScrollIndicator={false}
            scrollsToTop={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustContentInsets={false}
            removeClippedSubviews={false}
            onLayout={() => {
              if (isRestoringScrollRef.current) {
                applySavedScrollOffset();
              }
            }}
            onContentSizeChange={() => {
              if (isRestoringScrollRef.current) {
                applySavedScrollOffset();
              }
            }}
            onScrollBeginDrag={() => {
              isRestoringScrollRef.current = false;
              isUserDraggingRef.current = true;
              userHasScrolledRef.current = true;
            }}
            onScrollEndDrag={() => {
              isUserDraggingRef.current = false;
            }}
            onMomentumScrollEnd={() => {
              isUserDraggingRef.current = false;
            }}
            onScroll={({ nativeEvent }) => {
              const distanceFromBottom = nativeEvent.contentOffset.y;

              if (isRestoringScrollRef.current) {
                if (
                  scrollOffsetRef.current > 0 &&
                  Math.abs(distanceFromBottom - scrollOffsetRef.current) > 2
                ) {
                  applySavedScrollOffset();
                }
                return;
              }

              if (!isScreenFocusedRef.current) {
                return;
              }

              scrollOffsetRef.current = distanceFromBottom;

              const distanceFromTop =
                nativeEvent.contentSize.height -
                nativeEvent.layoutMeasurement.height -
                nativeEvent.contentOffset.y;

              if (distanceFromBottom > 8) {
                userHasScrolledRef.current = true;
                isNearBottomRef.current = distanceFromBottom <= 24;
              } else {
                userHasScrolledRef.current = false;
                isNearBottomRef.current = true;
              }

              if (
                userHasScrolledRef.current &&
                hasMore &&
                !loadingOlder &&
                distanceFromTop < 140
              ) {
                loadOlderMessages();
              }
            }}
            scrollEventThrottle={16}
            ListHeaderComponent={<View style={{ height: 14 }} />}
            ListFooterComponent={
              loadingOlder ? (
                <View style={{ paddingVertical: 12, alignItems: "center" }}>
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.primary}
                  />
                </View>
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>
                  No messages yet. Say hello!
                </Text>
              </View>
            }
          />

          <ChatComposer
            styles={styles}
            theme={theme}
            text={text}
            setText={setText}
            replyMessage={replyMessage}
            currentUserId={currentUserId}
            onClearReply={() => setReplyMessage(null)}
            editingMessage={editingMessage}
            onCancelEdit={cancelEditingMessage}
            selectedAttachment={selectedAttachment}
            onRemoveAttachment={() => setSelectedAttachment(null)}
            attachmentMenuVisible={attachmentMenuVisible}
            onToggleAttachmentMenu={() =>
              setAttachmentMenuVisible((previous) => !previous)
            }
            onTakePhoto={capturePhoto}
            onRecordVideo={recordVideo}
            onSend={
              selectedAttachment && !editingMessage
                ? () => handleSendAttachment()
                : handleSendMessage
            }
            onSendVoiceMessage={(audioAttachment) =>
              handleSendAttachment(audioAttachment)
            }
            sending={sending}
            uploading={uploading}
          />
        </KeyboardAvoidingView>
      </View>

      <Portal>
        <ChatWallpaperModal
          visible={wallpaperModalVisible}
          wallpaper={wallpaper}
          savingWallpaper={savingWallpaper}
          onClose={() => setWallpaperModalVisible(false)}
          onPickPhoto={handlePickWallpaperPhoto}
          onSelectPreset={handleSelectWallpaperPreset}
          onReset={handleResetWallpaper}
        />
      </Portal>

      <MediaViewerModal
        visible={viewerVisible}
        mediaUrl={activeMedia.url}
        resolvedUri={activeMedia.resolvedUri}
        mediaType={activeMedia.type}
        fileName={activeMedia.name}
        aspectRatio={activeMedia.aspectRatio}
        onClose={() => setViewerVisible(false)}
      />

      <MessageActionsModal
        visible={Boolean(actionMessage)}
        message={actionMessage}
        currentUserId={currentUserId}
        token={token}
        theme={theme}
        onClose={() => setActionMessage(null)}
        onReply={(msg) => {
          cancelEditingMessage();
          setReplyMessage(msg);
        }}
        onEdit={(msg) => startEditingMessage(msg)}
        onToggleStar={(msg) => toggleStarMessage(msg)}
        onForwardToChats={(msg, targetChatIds) =>
          forwardMessage(msg, targetChatIds)
        }
        onDelete={(msg, mode) => deleteMessage(msg, mode)}
      />
    </View>
  );
}

const pinnedStyles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 15,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  indicatorColumn: {
    justifyContent: "center",
    gap: 3,
    marginRight: 8,
  },
  indicatorPill: {
    width: 3,
    height: 9,
    borderRadius: 2,
  },
  bannerMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  textColumn: {
    flex: 1,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  labelText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  titleText: {
    fontSize: 13.5,
    fontWeight: "700",
    marginTop: 1,
  },
  previewText: {
    fontSize: 13,
    fontWeight: "400",
  },
  actionIconBtn: {
    padding: 5,
    marginLeft: 2,
  },
});
