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
  ImageBackground,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import AttachmentMenu from "../../../components/chat/AttachmentMenu";
import ChatComposer from "../../../components/chat/ChatComposer";
import ChatHeader from "../../../components/chat/ChatHeader";
import MessageBubble from "../../../components/chat/MessageBubble";
import { API_URL } from "../../../constants/API";
import { useChatAttachments } from "../../../hooks/useChatAttachments";
import { useChatMessages } from "../../../hooks/useChatMessages";
import { useChatSession } from "../../../hooks/useChatSession";
import { getSocket } from "../../../services/socket";
import { createChatStyles } from "../../../styles/chatStyles";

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

  // Reset scroll tracking when switching chats
  useEffect(() => {
    userHasScrolledRef.current = false;
    initialSettleDeadlineRef.current = 0;
    previousMessagesLengthRef.current = 0;
    isNearBottomRef.current = true;
    hasFocusedOnceRef.current = false;
  }, [chatId]);

  // Reload fresh messages whenever returning to a previously opened chat screen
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
      }
    }, [chatId, token]),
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

    socket.on("receive_message", handleReceiveMessage);

    return () => {
      socket.off("receive_message", handleReceiveMessage);
    };
  }, [chatId, token, addIncomingMessage]);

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

        const data = await response.json();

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
        console.error("Failed to load chat header:", err);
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
    if (!chatId || !token || !chatInfo?.OTHER_USER_ID) {
      return;
    }

    const socket = getSocket();

    if (!socket) {
      console.log("[Presence] Socket is not available");
      return;
    }

    const otherUserId = Number(chatInfo.OTHER_USER_ID);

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
  }, [chatId, token, chatInfo?.OTHER_USER_ID]);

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

  const screenHeader = (
    <Stack.Screen
      options={{
        headerTitle: () => (
          <ChatHeader
            chat={chatInfo}
            loading={chatInfoLoading}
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
        <ImageBackground
          source={require("../../../assets/images/pattern.png")}
          style={styles.chatBackground}
          imageStyle={styles.backgroundImage}
        >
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
            keyExtractor={(item, index) => String(item.message_id ?? index)}
            renderItem={({ item, index }) => (
              <MessageBubble
                message={item}
                currentUserId={currentUserId}
                theme={theme}
                styles={styles}
                onLongPress={handleMessageLongPress}
                isLastMessage={index === messages.length - 1}
              />
            )}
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
        </ImageBackground>
      </KeyboardAvoidingView>
    </View>
  );
}