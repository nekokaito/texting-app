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
  const initialSettleDeadlineRef = useRef(0);
  const previousMessagesLengthRef = useRef(0);
  const isNearBottomRef = useRef(true);
  const hasFocusedOnceRef = useRef(false);

  const [chatInfo, setChatInfo] = useState(null);
  const [chatInfoLoading, setChatInfoLoading] = useState(true);
  const [otherUserOnline, setOtherUserOnline] = useState(false);
  const [otherUserLastSeen, setOtherUserLastSeen] = useState(null);
  const [attachmentMenuVisible, setAttachmentMenuVisible] = useState(false);

  // WhatsApp-style Pinned Banner state (latest notices & assignments)
  const [pinnedItems, setPinnedItems] = useState([]);
  const [pinnedIndex, setPinnedIndex] = useState(0);
  const [pinnedDismissed, setPinnedDismissed] = useState(false);

  // Single shared modal instance for images/videos across the whole list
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

  // Fetch active Notices & Assignments for the pinned banner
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

  // Fallback header metadata derived from messages if GET /api/chats fails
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

  // Reset scroll & banner state when switching chats
  useEffect(() => {
    userHasScrolledRef.current = false;
    initialSettleDeadlineRef.current = 0;
    previousMessagesLengthRef.current = 0;
    isNearBottomRef.current = true;
    hasFocusedOnceRef.current = false;
    setPinnedIndex(0);
    setPinnedDismissed(false);
  }, [chatId]);

  useEffect(() => {
    loadPinnedAnnouncements();
  }, [loadPinnedAnnouncements]);

  // Reload fresh messages & pinned items whenever returning to an already-mounted chat screen
  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }

      if (chatId && token && typeof fetchMessagesRef.current === "function") {
        userHasScrolledRef.current = false;
        initialSettleDeadlineRef.current = Date.now() + 1200;
        fetchMessagesRef.current();
        loadPinnedAnnouncements();
      }
    }, [chatId, token, loadPinnedAnnouncements]),
  );

  useEffect(() => {
    if (!chatId || !token) return;

    const socket = getSocket();

    if (!socket) {
      console.log("[Chat] Socket is not available");
      return;
    }

    socket.emit("join_chat", { chatId });

    console.log("[Chat] Joined chat room:", chatId);

    return () => {
      socket.emit("leave_chat", { chatId });

      console.log("[Chat] Left chat room:", chatId);
    };
  }, [chatId, token]);

  useEffect(() => {
    if (!chatId || !token) return;

    const socket = getSocket();

    if (!socket) {
      console.log("[Chat] Socket is not available for messages");
      return;
    }

    const handleReceiveMessage = (message) => {
      console.log("[Chat] Live message received:", message);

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

      // Only mark messages from OTHER users as seen.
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

    if (!socket) {
      console.log("[Chat] Socket is not available for message status");
      return;
    }

    const handleMessageStatus = (statusUpdate) => {
      console.log("[Chat] Message status update:", statusUpdate);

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

      if (!messageId || !status) {
        return;
      }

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
  }, [chatId, token]);

  useEffect(() => {
    if (!chatId || !token) return;

    let cancelled = false;

    const loadChatInfo = async () => {
      try {
        setChatInfoLoading(true);

        const response = await fetch(`${API_URL}/api/chats`, {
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

        if (!cancelled) {
          setChatInfo(selectedChat || null);

          if (selectedChat) {
            const initialOnline =
              selectedChat.OTHER_IS_ONLINE === "Y" ||
              selectedChat.OTHER_IS_ONLINE === true;

            setOtherUserOnline(initialOnline);

            if (initialOnline) {
              setOtherUserLastSeen(null);
            }
          }
        }
      } catch (err) {
        console.warn("[Chat] Header fallback active:", err.message);
        if (!cancelled) {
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
  }, [chatId, token]);

  useEffect(() => {
    if (!chatId || !token || !resolvedChatInfo?.OTHER_USER_ID) {
      return;
    }

    const socket = getSocket();

    if (!socket) {
      console.log("[Presence] Socket is not available");
      return;
    }

    const otherUserId = Number(resolvedChatInfo.OTHER_USER_ID);

    console.log("[Presence] Watching user:", otherUserId);

    const formatLastSeen = (lastSeen) => {
      if (!lastSeen) {
        return null;
      }

      const date = new Date(lastSeen);

      if (Number.isNaN(date.getTime())) {
        return null;
      }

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
      console.log("[Presence] User status update:", statusUpdate);

      const incomingUserId =
        statusUpdate?.userId ?? statusUpdate?.USER_ID ?? statusUpdate?.user_id;

      if (!incomingUserId) {
        return;
      }

      if (String(incomingUserId) !== String(otherUserId)) {
        return;
      }

      const status = String(
        statusUpdate?.status ?? statusUpdate?.STATUS ?? "OFFLINE",
      ).toUpperCase();

      const online = status === "ONLINE";

      setOtherUserOnline(online);

      if (online) {
        setOtherUserLastSeen(null);
      } else {
        setOtherUserLastSeen(formatLastSeen(statusUpdate?.lastSeen));
      }
    };

    socket.on("user_status", handleUserStatus);

    socket.emit("get_user_status", {
      userId: otherUserId,
    });

    console.log("[Presence] Requested status for user:", otherUserId);

    return () => {
      socket.off("user_status", handleUserStatus);
    };
  }, [chatId, token, resolvedChatInfo?.OTHER_USER_ID]);

  const scrollToEnd = useCallback((animated = true) => {
    requestAnimationFrame(() => {
      flatListRef.current?.scrollToEnd({
        animated,
      });
    });
  }, []);

  useEffect(() => {
    hasMessagesRef.current = messages.length > 0;

    if (messages.length > 0 && initialSettleDeadlineRef.current === 0) {
      initialSettleDeadlineRef.current = Date.now() + 1400;
      scrollToEnd(false);
    }
  }, [messages.length, scrollToEnd]);

  // Auto-scroll only when a new message arrives AND the user hasn't scrolled up
  useEffect(() => {
    const previousLength = previousMessagesLengthRef.current;

    if (
      previousLength > 0 &&
      messages.length > previousLength &&
      (isNearBottomRef.current || !userHasScrolledRef.current)
    ) {
      scrollToEnd(true);
    }

    previousMessagesLengthRef.current = messages.length;
  }, [messages.length, scrollToEnd]);

  // Keep latest messages visible above keyboard when input bar is tapped
  useEffect(() => {
    const handleKeyboardShow = () => {
      if (!hasMessagesRef.current) return;
      if (isNearBottomRef.current || !userHasScrolledRef.current) {
        setTimeout(() => {
          scrollToEnd(true);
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
  }, [scrollToEnd]);

  const handleSendMessage = async () => {
    const success = await sendMessage();

    if (success) {
      userHasScrolledRef.current = false;
      scrollToEnd(true);
    }
  };

  const handleSendAttachment = async () => {
    const success = await sendAttachment();

    if (success) {
      userHasScrolledRef.current = false;
      initialSettleDeadlineRef.current = Date.now() + 1000;
      scrollToEnd(true);
    }
  };

  const handleRetry = () => {
    setError("");
    fetchMessages();
  };

  const markMessageAsSeen = (message) => {
    if (!message?.message_id || !chatId || !currentUserId) {
      return;
    }

    if (String(message.sender_id) === String(currentUserId)) {
      return;
    }

    const socket = getSocket();

    if (!socket) {
      console.log("[Chat] Socket is not available for seen status");
      return;
    }

    socket.emit("message_seen", {
      messageId: message.message_id,
      chatId: Number(chatId),
    });

    console.log(`[Chat] Message ${message.message_id} marked as seen`);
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

          {/* WhatsApp-style Pinned Notice / Assignment Banner */}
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
              {/* Multi-pin indicator bars on left */}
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
            contentContainerStyle={styles.messageList}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
            onScrollBeginDrag={() => {
              userHasScrolledRef.current = true;
              initialSettleDeadlineRef.current = 0;
            }}
            onScroll={({ nativeEvent }) => {
              const distanceFromBottom =
                nativeEvent.contentSize.height -
                nativeEvent.layoutMeasurement.height -
                nativeEvent.contentOffset.y;

              const nearBottom = distanceFromBottom < 80;
              isNearBottomRef.current = nearBottom;

              if (distanceFromBottom < 25) {
                userHasScrolledRef.current = false;
              }
            }}
            scrollEventThrottle={16}
            onContentSizeChange={() => {
              if (
                !userHasScrolledRef.current &&
                messages.length > 0 &&
                Date.now() <= initialSettleDeadlineRef.current
              ) {
                scrollToEnd(false);
              }
            }}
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