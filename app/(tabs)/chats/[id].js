import { Ionicons } from "@expo/vector-icons";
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
import { useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import AttachmentMenu from "../../../components/chat/AttachmentMenu";
import ChatComposer from "../../../components/chat/ChatComposer";
import ChatHeader from "../../../components/chat/ChatHeader";
import MediaViewerModal from "../../../components/chat/MediaViewerModal";
import MessageBubble from "../../../components/chat/MessageBubble";
import { API_URL } from "../../../constants/API";
import { useChatAttachments } from "../../../hooks/useChatAttachments";
import { useChatMessages } from "../../../hooks/useChatMessages";
import { useChatSession } from "../../../hooks/useChatSession";
import { getCachedChats } from "../../../services/chatCacheService";
import { getSocket } from "../../../services/socket";
import { createChatStyles } from "../../../styles/chatStyles";

const keyExtractor = (item, index) => String(item.message_id ?? index);

export default function ChatPage() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const styles = useMemo(() => createChatStyles(theme), [theme]);
  const chatId = Array.isArray(id) ? id[0] : id;

  const flatListRef = useRef(null);
  const hasMessagesRef = useRef(false);
  const userHasScrolledRef = useRef(false);
  const initialSettledRef = useRef(false);
  const settleTimerRef = useRef(null);
  const lastContentHeightRef = useRef(0);
  const previousMessagesLengthRef = useRef(0);
  const isNearBottomRef = useRef(true);
  const hasFocusedOnceRef = useRef(false);

  const [isAtInitialBottom, setIsAtInitialBottom] = useState(false);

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

  const fetchMessagesRef = useRef(fetchMessages);
  fetchMessagesRef.current = fetchMessages;

  const { pickMedia, pickDocument } = useChatAttachments({
    onAttachmentSelected: setSelectedAttachment,
    onCloseMenu: () => setAttachmentMenuVisible(false),
  });

  const loading = sessionLoading || messagesLoading;
  const displayError = sessionError || error;

  const loadPinnedAnnouncements = useCallback(async () => {
    if (!chatId || !token) return;

    try {
      const [noticesRes, assignmentsRes] = await Promise.all([
        fetch(`${API_URL}/api/chats/${chatId}/notices`, {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null),
        fetch(`${API_URL}/api/chats/${chatId}/assignments`, {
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

  useEffect(() => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    userHasScrolledRef.current = false;
    initialSettledRef.current = false;
    lastContentHeightRef.current = 0;
    setIsAtInitialBottom(false);
    previousMessagesLengthRef.current = 0;
    isNearBottomRef.current = true;
    hasFocusedOnceRef.current = false;
    setPinnedIndex(0);
    setPinnedDismissed(false);

    return () => {
      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current);
      }
    };
  }, [chatId]);

  useEffect(() => {
    loadPinnedAnnouncements();
  }, [loadPinnedAnnouncements]);

  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }

      if (chatId && token && typeof fetchMessagesRef.current === "function") {
        fetchMessagesRef.current();
        loadPinnedAnnouncements();
      }
    }, [chatId, token, loadPinnedAnnouncements]),
  );

  useEffect(() => {
    if (!chatId || !token) return;

    const socket = getSocket();
    if (!socket) return;

    socket.emit("join_chat", { chatId });

    return () => {
      socket.emit("leave_chat", { chatId });
    };
  }, [chatId, token]);

  useEffect(() => {
    if (!chatId || !token) return;

    const socket = getSocket();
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

      const messageId = message.MESSAGE_ID ?? message.message_id;
      const senderId = message.SENDER_ID ?? message.sender_id;

      if (messageId && senderId && String(senderId) !== String(currentUserId)) {
        markMessageAsSeen({
          message_id: messageId,
          sender_id: senderId,
        });
      }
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

    socket.on("receive_message", handleReceiveMessage);
    socket.on("group_pinned_update", handlePinnedUpdate);

    return () => {
      socket.off("receive_message", handleReceiveMessage);
      socket.off("group_pinned_update", handlePinnedUpdate);
    };
  }, [
    chatId,
    token,
    currentUserId,
    addIncomingMessage,
    loadPinnedAnnouncements,
  ]);

  useEffect(() => {
    if (!chatId || !token) return;

    const socket = getSocket();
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

      if (!messageId || !status) return;

      setMessages((previousMessages) =>
        previousMessages.map((message) => {
          if (String(message.message_id) !== String(messageId)) {
            return message;
          }
          return {
            ...message,
            message_status: String(status).toUpperCase(),
          };
        }),
      );
    };

    socket.on("message_status", handleMessageStatus);

    return () => {
      socket.off("message_status", handleMessageStatus);
    };
  }, [chatId, token, setMessages]);

  useEffect(() => {
    if (!chatId || !token) return;

    let cancelled = false;

    const loadChatInfo = async () => {
      try {
        if (!cachedHeaderChat) {
          setChatInfoLoading(true);
        }

        const response = await fetch(`${API_URL}/api/chats?limit=50&offset=0`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
        });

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
          const initialOnline =
            selectedChat.OTHER_IS_ONLINE === "Y" ||
            selectedChat.OTHER_IS_ONLINE === true;
          setOtherUserOnline(initialOnline);
          if (initialOnline) {
            setOtherUserLastSeen(null);
          }
        }
      } catch (err) {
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
      setOtherUserLastSeen(online ? null : formatLastSeen(statusUpdate?.lastSeen));
    };

    socket.on("user_status", handleUserStatus);
    socket.emit("get_user_status", { userId: otherUserId });

    return () => {
      socket.off("user_status", handleUserStatus);
    };
  }, [chatId, token, resolvedChatInfo?.OTHER_USER_ID]);

  const scrollToAbsoluteBottom = useCallback((animated = true, knownHeight = 0) => {
    const targetOffset = knownHeight || lastContentHeightRef.current;
    if (targetOffset > 0) {
      flatListRef.current?.scrollToOffset({
        offset: targetOffset,
        animated,
      });
    }
    flatListRef.current?.scrollToEnd({ animated });
  }, []);

  const scheduleInitialSettle = useCallback(() => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = setTimeout(() => {
      if (!userHasScrolledRef.current && lastContentHeightRef.current > 0) {
        flatListRef.current?.scrollToOffset({
          offset: lastContentHeightRef.current,
          animated: false,
        });
        flatListRef.current?.scrollToEnd({ animated: false });
      }
      initialSettledRef.current = true;
      setIsAtInitialBottom(true);
    }, 120);
  }, []);

  // Follow every content-size expansion during initial open so multi-line messages never clip
  const handleContentSizeChange = useCallback(
    (_, contentHeight) => {
      if (!contentHeight || contentHeight <= 0) return;
      lastContentHeightRef.current = contentHeight;

      if (loading || messages.length === 0 || userHasScrolledRef.current) {
        return;
      }

      if (!initialSettledRef.current) {
        flatListRef.current?.scrollToOffset({
          offset: contentHeight,
          animated: false,
        });
        flatListRef.current?.scrollToEnd({ animated: false });
        scheduleInitialSettle();
      } else if (isNearBottomRef.current && !loadingOlder) {
        requestAnimationFrame(() => {
          flatListRef.current?.scrollToOffset({
            offset: lastContentHeightRef.current,
            animated: true,
          });
        });
      }
    },
    [loading, messages.length, loadingOlder, scheduleInitialSettle],
  );

  // Fallback settle timer if a short conversation triggers only a single layout pass
  useEffect(() => {
    hasMessagesRef.current = messages.length > 0;
    if (loading || messages.length === 0 || isAtInitialBottom) return;

    scheduleInitialSettle();
  }, [loading, messages.length, isAtInitialBottom, scheduleInitialSettle]);

  // Auto-scroll when a NEW message arrives at the bottom (not when older messages prepend)
  useEffect(() => {
    const previousLength = previousMessagesLengthRef.current;

    if (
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
      if (!hasMessagesRef.current) return;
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
    const success = await sendMessage();
    if (success) {
      userHasScrolledRef.current = false;
      isNearBottomRef.current = true;
      requestAnimationFrame(() => {
        scrollToAbsoluteBottom(true);
      });
    }
  };

  const handleSendAttachment = async () => {
    const success = await sendAttachment();
    if (success) {
      userHasScrolledRef.current = false;
      isNearBottomRef.current = true;
      requestAnimationFrame(() => {
        scrollToAbsoluteBottom(true);
      });
    }
  };

  const handleRetry = () => {
    setError("");
    fetchMessages();
  };

  const markMessageAsSeen = (message) => {
    if (!message?.message_id || !chatId || !currentUserId) return;
    if (String(message.sender_id) === String(currentUserId)) return;

    const socket = getSocket();
    if (!socket) return;

    socket.emit("message_seen", {
      messageId: message.message_id,
      chatId: Number(chatId),
    });
  };

  const handleMessageLongPress = useCallback(
    (message) => {
      setReplyMessage(message);
    },
    [setReplyMessage],
  );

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
      if (kind === "ASSIGNMENT") {
        router.push(`/chats/assignments/${chatId}`);
      } else {
        router.push(`/chats/notices/${chatId}`);
      }
    },
    [chatId, router],
  );

  const renderMessageItem = useCallback(
    ({ item, index }) => (
      <MessageBubble
        message={item}
        currentUserId={currentUserId}
        theme={theme}
        styles={styles}
        onLongPress={handleMessageLongPress}
        onOpenMedia={handleOpenMedia}
        onOpenAnnouncement={handleOpenAnnouncement}
        isLastMessage={index === messages.length - 1}
      />
    ),
    [
      currentUserId,
      theme,
      styles,
      handleMessageLongPress,
      handleOpenMedia,
      handleOpenAnnouncement,
      messages.length,
    ],
  );

  const activePinnedItem =
    !pinnedDismissed && pinnedItems.length > 0
      ? pinnedItems[pinnedIndex % pinnedItems.length]
      : null;

  const screenHeader = (
    <Stack.Screen
      options={{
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
          <Pressable
            onPress={() => router.push(`/chats/info/${chatId}`)}
            style={{ padding: 5 }}
          >
            <Ionicons
              name="information-circle-outline"
              size={30}
              color={theme.colors.primary}
            />
          </Pressable>
        ),
      }}
    />
  );

  if (loading) {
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
        <Ionicons
          name="alert-circle-outline"
          size={38}
          color={theme.colors.onSurfaceVariant}
        />
        <Text style={styles.errorText}>{displayError}</Text>
        <Pressable style={styles.retryButton} onPress={handleRetry}>
          <Text style={styles.retryButtonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      {screenHeader}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={headerHeight}
      >
        <View style={styles.chatBackground}>
          <Image
            source={require("../../../assets/images/pattern.png")}
            style={[
              {
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                width: "100%",
                height: "100%",
              },
              styles.backgroundImage,
            ]}
            resizeMode="repeat"
            pointerEvents="none"
          />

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
                    const isCurrent =
                      idx === pinnedIndex % pinnedItems.length;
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
                  <Ionicons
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
                    <Ionicons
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
                  <Ionicons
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
                <Ionicons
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
            data={messages}
            keyExtractor={keyExtractor}
            renderItem={renderMessageItem}
            initialNumToRender={25}
            maxToRenderPerBatch={25}
            windowSize={11}
            style={{
              opacity: messages.length === 0 || isAtInitialBottom ? 1 : 0,
            }}
            contentContainerStyle={[
              styles.messageList,
              { paddingBottom: 18 },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            maintainVisibleContentPosition={
              isAtInitialBottom ? { minIndexForVisible: 0 } : undefined
            }
            onLayout={() => {
              if (
                !loading &&
                messages.length > 0 &&
                !userHasScrolledRef.current &&
                lastContentHeightRef.current > 0
              ) {
                flatListRef.current?.scrollToOffset({
                  offset: lastContentHeightRef.current,
                  animated: false,
                });
                flatListRef.current?.scrollToEnd({ animated: false });
              }
            }}
            onContentSizeChange={handleContentSizeChange}
            onScrollBeginDrag={() => {
              userHasScrolledRef.current = true;
              initialSettledRef.current = true;
              setIsAtInitialBottom(true);
            }}
            onScroll={({ nativeEvent }) => {
              const distanceFromBottom =
                nativeEvent.contentSize.height -
                nativeEvent.layoutMeasurement.height -
                nativeEvent.contentOffset.y;

              const nearBottom = distanceFromBottom < 120;
              isNearBottomRef.current = nearBottom;

              if (distanceFromBottom < 20) {
                userHasScrolledRef.current = false;
              }

              // Load 20 older messages when user scrolls near the top
              if (
                userHasScrolledRef.current &&
                hasMore &&
                !loadingOlder &&
                nativeEvent.contentOffset.y < 140
              ) {
                loadOlderMessages();
              }
            }}
            scrollEventThrottle={16}
            ListHeaderComponent={
              loadingOlder ? (
                <View style={{ paddingVertical: 12, alignItems: "center" }}>
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.primary}
                  />
                </View>
              ) : null
            }
            ListFooterComponent={<View style={{ height: 14 }} />}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No messages yet. Say hello!</Text>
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
            selectedAttachment={selectedAttachment}
            onRemoveAttachment={() => setSelectedAttachment(null)}
            attachmentMenuVisible={attachmentMenuVisible}
            onToggleAttachmentMenu={() =>
              setAttachmentMenuVisible((previous) => !previous)
            }
            onSend={selectedAttachment ? handleSendAttachment : handleSendMessage}
            sending={sending}
            uploading={uploading}
          />
        </View>
      </KeyboardAvoidingView>

      <MediaViewerModal
        visible={viewerVisible}
        mediaUrl={activeMedia.url}
        resolvedUri={activeMedia.resolvedUri}
        mediaType={activeMedia.type}
        fileName={activeMedia.name}
        aspectRatio={activeMedia.aspectRatio}
        onClose={() => setViewerVisible(false)}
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