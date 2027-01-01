import {
  GroupAudienceDialog,
  RoleDot,
} from "../../../components/chat-info/GroupRolePicker";
import AnchoredMenu from "../../../components/AnchoredMenu";
import { fetchWithDatabaseRetry } from "../../../utils/databaseRetry";
import AppIcon from "../../../components/AppIcon";
import { useHeaderHeight } from "@react-navigation/elements";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
import { Chip, Menu, Portal, Snackbar, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ChatWallpaperModal from "../../../components/chat-info/ChatWallpaperModal";
import AttachmentMenu from "../../../components/chat/AttachmentMenu";
import ChatComposer from "../../../components/chat/ChatComposer";
import ChatHeader from "../../../components/chat/ChatHeader";
import MediaViewerModal from "../../../components/chat/MediaViewerModal";
import ReactionDetailsModal from "../../../components/chat/ReactionDetailsModal";
import MentionActions from "../../../components/chat/MentionActions";
import MessageActionsModal from "../../../components/chat/MessageActionsModal";
import MessageBubble from "../../../components/chat/MessageBubble";
import { API_URL } from "../../../constants/API";
import { useChatActions } from "../../../hooks/useChatActions";
import { useChatAttachments } from "../../../hooks/useChatAttachments";
import { useChatMessages } from "../../../hooks/useChatMessages";
import { useChatSession } from "../../../hooks/useChatSession";
import { useSocket } from "../../../hooks/useSocket";
import {
  getCachedChats,
  patchCachedMessages,
} from "../../../services/chatCacheService";
import {
  canMemberSendInGroup,
  fetchChats,
  requestGroupRoles,
  toggleMessageReaction,
} from "../../../services/chatService";
import { unblockUser } from "../../../services/userService";
import { stopAllMediaPlayback } from "../../../components/chat/VoiceMessagePlayer";
import { getSocket } from "../../../services/socket";
import {
  loadChatWallpaper,
  syncChatWallpaperFromServer,
} from "../../../services/wallpaperService";
import { createChatStyles } from "../../../styles/chatStyles";
import { getDefaultWallpaperColor } from "../../../constants/YellowTheme";
import { groupReactionDetails } from "../../../constants/reactions";

import { getWorkTerm } from "../../../utils/groupTerminology.mjs";
import { confirmedMessageId } from "../../../utils/messageReconciliation.mjs";
import { selectGroupPins } from "../../../utils/messageUtils";

// uses the item id as the list key
const keyExtractor = (item) =>
  item.client_message_id
    ? `client:${item.sender_id}:${item.client_message_id}`
    : String(item.message_id);

// opens the conversation identified by the route
export default function ChatPage() {
  const { id } = useLocalSearchParams();
  const chatId = Array.isArray(id) ? id[0] : id;
  return <ChatConversation key={chatId} chatId={chatId} />;
}

// shows the message timeline and composer
function ChatConversation({ chatId }) {
  const chatSocket = useSocket();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const styles = useMemo(() => createChatStyles(theme), [theme]);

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
  const [reactionTarget, setReactionTarget] = useState(null);
  const [activeMention, setActiveMention] = useState(null);

  const cachedHeaderChat = useMemo(
    () =>
      getCachedChats().find(
        (item) => String(item.CHAT_ID ?? item.chat_id) === String(chatId),
      ) || null,
    [chatId],
  );

  const [chatInfo, setChatInfo] = useState(cachedHeaderChat);
  const [chatInfoLoading, setChatInfoLoading] = useState(!cachedHeaderChat);
  const [groupRoleState, setGroupRoleState] = useState(null);
  const groupRoleRequestId = useRef(0);
  const [otherUserOnline, setOtherUserOnline] = useState(
    cachedHeaderChat?.OTHER_IS_ONLINE === "Y" ||
      cachedHeaderChat?.OTHER_IS_ONLINE === true,
  );
  const [otherUserLastSeen, setOtherUserLastSeen] = useState(null);
  const [audience, setAudience] = useState(null);
  const selectedRole = audience?.chatId === chatId ? audience.role : null;
  const roleId = selectedRole?.id ?? null;
  const [audienceDialogChatId, setAudienceDialogChatId] = useState(null);
  const [attachmentMenuVisible, setAttachmentMenuVisible] = useState(false);
  const [assignmentOpenError, setAssignmentOpenError] = useState("");
  const [unblockingPeer, setUnblockingPeer] = useState(false);
  const checkingAssignmentGroup = useRef(false);

  const [pinnedItems, setPinnedItems] = useState([]);
  const pinnedRequestId = useRef(0);
  const [dismissedPinKeys, setDismissedPinKeys] = useState([]);
  const lastFocusedChat = useRef(null);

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
    handleUnsentMessage,
    sending,
    uploading,
    mediaBusy,
    mediaError,
    setMediaError,
    canCancelUpload,
    cancelUpload,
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
    messagesRef,
    addIncomingMessage,
  } = useChatMessages({
    chatId,
    token,
    currentUserId,
  });

  const { capturePhoto, recordVideo, pickMedia, pickDocument, pickerOpen } =
    useChatAttachments({
      attachment: selectedAttachment,
      onAttachmentSelected: setSelectedAttachment,
      onError: setMediaError,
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
    const requestId = ++pinnedRequestId.current;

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
        const workTerm = getWorkTerm(
          aData.groupType || chatInfo?.GROUP_TYPE || chatInfo?.groupType,
        );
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
              a.description ||
              dueLabel ||
              `Tap to view & submit ${workTerm.lowerSingular}`,
            createdAt: a.createdAt ? new Date(a.createdAt).getTime() : 0,
          });
        }
      }

      if (pinnedRequestId.current !== requestId) return;
      setPinnedItems((previous) =>
        selectGroupPins([
          ...combined,
          ...previous.filter(({ kind }) =>
            kind === "NOTICE" ? !noticesRes?.ok : !assignmentsRes?.ok,
          ),
        ]),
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
  const isGroupChat =
    resolvedChatInfo?.CHAT_TYPE === "GROUP" || resolvedChatInfo?.isGroup;

  const refreshGroupSendPermissions = useCallback(async () => {
    if (!chatId || !token) return;
    const reqId = ++groupRoleRequestId.current;
    try {
      const data = await requestGroupRoles(chatId, token);
      if (groupRoleRequestId.current !== reqId) return;
      setGroupRoleState({
        chatId,
        restrictMessaging: Boolean(data.restrictMessaging),
        roles: Array.isArray(data.roles) ? data.roles : [],
        assignments:
          data.assignments && typeof data.assignments === "object"
            ? data.assignments
            : {},
      });
    } catch {
      // keep previous known permission state on transient failure
    }
  }, [chatId, token]);

  const myGroupRole = resolvedChatInfo?.MY_ROLE || "MEMBER";
  const isGroupRestricted =
    groupRoleState?.chatId === chatId
      ? groupRoleState.restrictMessaging
      : Boolean(
          resolvedChatInfo?.RESTRICT_MESSAGING === "Y" ||
            resolvedChatInfo?.restrictMessaging,
        );
  const canSendInGroup = useMemo(() => {
    if (!isGroupChat) return true;
    if (myGroupRole === "ADMIN") return true;
    if (groupRoleState?.chatId !== chatId) return !isGroupRestricted;
    const assignedIds =
      groupRoleState.assignments?.[currentUserId] ??
      groupRoleState.assignments?.[String(currentUserId)] ??
      [];
    const myRoles = groupRoleState.roles.filter((role) =>
      assignedIds.includes(role.id),
    );
    return canMemberSendInGroup({
      role: myGroupRole,
      restrictMessaging: isGroupRestricted,
      assignedRoles: myRoles,
    });
  }, [
    isGroupChat,
    myGroupRole,
    groupRoleState,
    chatId,
    isGroupRestricted,
    currentUserId,
  ]);
  const messagingRestricted = Boolean(isGroupChat && !canSendInGroup);
  const canChooseAudience =
    !!token && !editingMessage && isGroupChat && !messagingRestricted;

  useEffect(() => {
    if (messagingRestricted) {
      setAttachmentMenuVisible(false);
    }
  }, [messagingRestricted]);
  const blockedByMe =
    !isGroupChat &&
    Boolean(resolvedChatInfo?.BLOCKED_BY_ME || resolvedChatInfo?.blockedByMe);
  const blockedByOther =
    !isGroupChat &&
    Boolean(
      resolvedChatInfo?.BLOCKED_BY_OTHER || resolvedChatInfo?.blockedByOther,
    );
  const isChatBlocked = blockedByMe || blockedByOther;

  // unblocks the direct chat peer from the conversation banner
  const handleUnblockPeer = async () => {
    const peerId = resolvedChatInfo?.OTHER_USER_ID;
    if (!peerId || !token || unblockingPeer) return;
    setUnblockingPeer(true);
    setAssignmentOpenError("");
    try {
      await unblockUser(peerId, token);
      setChatInfo((current) =>
        current
          ? {
              ...current,
              BLOCKED_BY_ME: false,
              blockedByMe: false,
              IS_BLOCKED: Boolean(current.BLOCKED_BY_OTHER),
              isBlocked: Boolean(current.BLOCKED_BY_OTHER),
            }
          : current,
      );
    } catch (err) {
      setAssignmentOpenError(err.message || "Unable to unblock this contact.");
    } finally {
      setUnblockingPeer(false);
    }
  };
  // opens the recipient picker for a group announcement
  const openAudienceDialog = () => {
    setAttachmentMenuVisible(false);
    Keyboard.dismiss();
    setAudienceDialogChatId(chatId);
  };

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
      if (token) {
        if (lastFocusedChat.current === chatId) fetchMessages();
        lastFocusedChat.current = chatId;
      }

      return () => {
        if (outerRaf !== null) cancelAnimationFrame(outerRaf);
        if (innerRaf !== null) cancelAnimationFrame(innerRaf);
        stopAllMediaPlayback();
        prepareForNavigation();
      };
    }, [
      chatId,
      token,
      fetchMessages,
      loadPinnedAnnouncements,
      applySavedScrollOffset,
      prepareForNavigation,
    ]),
  );

  const latestMessageId = confirmedMessageId(
    messages.findLast((message) => confirmedMessageId(message)),
  );

  // only mark messages seen while this conversation is visible
  useFocusEffect(
    useCallback(() => {
      if (!chatSocket || !chatId || !latestMessageId || loading) return;

      let timer;
      const markSeen = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (chatSocket.connected && AppState.currentState === "active") {
            chatSocket.emit("chat_seen", {
              chatId,
              throughId: latestMessageId,
            });
          }
        }, 100);
      };
      markSeen();
      chatSocket.on("connect", markSeen);
      const subscription = AppState.addEventListener("change", markSeen);
      return () => {
        clearTimeout(timer);
        chatSocket.off("connect", markSeen);
        subscription.remove();
        // clear reactions that arrived while the chat stayed focused
        if (chatSocket.connected) {
          chatSocket.emit("chat_seen", {
            chatId,
            throughId: latestMessageId,
          });
        }
      };
    }, [chatSocket, chatId, latestMessageId, loading]),
  );

  useEffect(() => {
    if (!chatId || !token) return;

    const socket = chatSocket;
    if (!socket) return;

    let subscribed = true;
    const join = (reconnecting = false) => {
      const afterId = confirmedMessageId(
        messagesRef.current.findLast(
          (message) =>
            String(message.chat_id) === String(chatId) &&
            confirmedMessageId(message),
        ),
      );
      socket.timeout(3000).emit("join_chat", { chatId }, (error, result) => {
        if (subscribed && socket.connected && (error || result?.joined)) {
          if (reconnecting || afterId) fetchMessages({ afterId });
        }
      });
    };
    if (socket.connected) join();
    const rejoin = () => join(true);
    socket.on("connect", rejoin);

    return () => {
      subscribed = false;
      socket.off("connect", rejoin);
      if (socket.connected) socket.emit("leave_chat", { chatId });
    };
  }, [chatId, token, chatSocket, fetchMessages, messagesRef]);

  // patches a message's reactions in the live list
  const applyReactionState = useCallback(
    (messageId, reactions, details) => {
      setMessages((prev) =>
        prev.map((m) =>
          String(m.message_id) === String(messageId)
            ? {
                ...m,
                reactions: Array.isArray(reactions) ? reactions : [],
                reaction_details: Array.isArray(details) ? details : [],
              }
            : m,
        ),
      );
    },
    [setMessages],
  );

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
      const mentionRanges = payload?.mentionRanges ?? [];
      patchCachedMessages(chatId, new Set([String(targetId)]), {
        MESSAGE_TEXT: String(updatedText),
        MENTION_RANGES: mentionRanges,
        IS_EDITED: "Y",
      });

      setMessages((prev) =>
        prev.map((m) =>
          String(m.message_id) === String(targetId)
            ? {
                ...m,
                content: String(updatedText),
                mention_ranges: mentionRanges,
                is_edited: true,
              }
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

    const handleGroupProfileUpdated = ({
      chatId: updatedChatId,
      GROUP_PROFILE_PICTURE,
    }) => {
      if (
        String(updatedChatId) === String(chatId) &&
        GROUP_PROFILE_PICTURE !== undefined
      ) {
        setChatInfo(
          (current) => current && { ...current, GROUP_PROFILE_PICTURE },
        );
      }
    };

    const handleGroupMessagingUpdated = ({
      chatId: updatedChatId,
      restrictMessaging,
    }) => {
      if (String(updatedChatId) !== String(chatId)) return;
      const next = Boolean(restrictMessaging);
      setChatInfo(
        (current) =>
          current && {
            ...current,
            RESTRICT_MESSAGING: next ? "Y" : "N",
            restrictMessaging: next,
          },
      );
      setGroupRoleState((current) =>
        current && current.chatId === chatId
          ? { ...current, restrictMessaging: next }
          : current,
      );
      refreshGroupSendPermissions();
    };

    const handleGroupRolesUpdated = ({ chatId: updatedChatId }) => {
      if (String(updatedChatId) !== String(chatId)) return;
      refreshGroupSendPermissions();
    };

    // subscribes to live message and group updates
    const handleBlockUpdated = ({ blockerId, blockedUserId, blocked }) => {
      setChatInfo((current) => {
        if (!current || current.CHAT_TYPE === "GROUP" || current.isGroup) {
          return current;
        }
        const peerId = String(current.OTHER_USER_ID);
        if (peerId === String(blockedUserId)) {
          return {
            ...current,
            BLOCKED_BY_ME: blocked,
            blockedByMe: blocked,
            IS_BLOCKED: blocked || Boolean(current.BLOCKED_BY_OTHER),
            isBlocked: blocked || Boolean(current.BLOCKED_BY_OTHER),
          };
        }
        if (peerId === String(blockerId)) {
          return {
            ...current,
            BLOCKED_BY_OTHER: blocked,
            blockedByOther: blocked,
            IS_BLOCKED: blocked || Boolean(current.BLOCKED_BY_ME),
            isBlocked: blocked || Boolean(current.BLOCKED_BY_ME),
          };
        }
        return current;
      });
    };

    const handleReactionUpdated = (payload) => {
      const incomingChatId =
        payload?.chatId ?? payload?.CHAT_ID ?? payload?.chat_id;
      if (incomingChatId && String(incomingChatId) !== String(chatId)) return;
      const targetId = payload?.messageId ?? payload?.MESSAGE_ID;
      if (!targetId) return;
      applyReactionState(
        targetId,
        payload?.reactions || [],
        payload?.details || [],
      );
    };

    socket.on("receive_message", handleReceiveMessage);
    socket.on("message_reaction_updated", handleReactionUpdated);
    socket.on("message_edited", handleMessageEdited);
    socket.on("message_deleted", handleMessageDeleted);
    socket.on("group_pinned_update", handlePinnedUpdate);
    socket.on("chat_wallpaper_updated", handleWallpaperUpdated);
    socket.on("group_profile_updated", handleGroupProfileUpdated);
    socket.on("group_messaging_updated", handleGroupMessagingUpdated);
    socket.on("group_roles_updated", handleGroupRolesUpdated);
    socket.on("user_block_updated", handleBlockUpdated);

    return () => {
      socket.off("receive_message", handleReceiveMessage);
      socket.off("message_reaction_updated", handleReactionUpdated);
      socket.off("message_edited", handleMessageEdited);
      socket.off("message_deleted", handleMessageDeleted);
      socket.off("group_pinned_update", handlePinnedUpdate);
      socket.off("chat_wallpaper_updated", handleWallpaperUpdated);
      socket.off("group_profile_updated", handleGroupProfileUpdated);
      socket.off("group_messaging_updated", handleGroupMessagingUpdated);
      socket.off("group_roles_updated", handleGroupRolesUpdated);
      socket.off("user_block_updated", handleBlockUpdated);
    };
  }, [
    chatId,
    token,
    addIncomingMessage,
    applyDeletedMessageLocally,
    loadPinnedAnnouncements,
    refreshGroupSendPermissions,
    applyReactionState,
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
      if (
        currentUserId == null ||
        String(currentUserId) === String(statusUpdate.userId)
      )
        return;
      patchCachedMessages(
        chatId,
        ids,
        { MESSAGE_STATUS: nextStatus },
        currentUserId,
      );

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

  useFocusEffect(
    useCallback(() => {
      if (!chatId || !token) return;

      let cancelled = false;

      const loadChatInfo = async () => {
        try {
          if (!cachedHeaderChat) {
            setChatInfoLoading(true);
          }

          const response = await fetchWithDatabaseRetry(
            `${API_URL}/api/chats?chatId=${encodeURIComponent(chatId)}`,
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
            if (selectedChat.CHAT_TYPE === "GROUP" || selectedChat.isGroup) {
              void refreshGroupSendPermissions();
            }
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
    }, [chatId, token, cachedHeaderChat, refreshGroupSendPermissions]),
  );

  useFocusEffect(
    useCallback(() => {
      const onRemoved = ({ chatId: removedChatId }) => {
        if (String(removedChatId) === String(chatId)) router.replace("/chats");
      };
      chatSocket?.on("group_member_removed", onRemoved);
      return () => chatSocket?.off("group_member_removed", onRemoved);
    }, [chatId, chatSocket, router]),
  );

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
    let scrollTimer;
    const handleKeyboardShow = () => {
      if (
        !isScreenFocusedRef.current ||
        isRestoringScrollRef.current ||
        !hasMessagesRef.current
      ) {
        return;
      }
      if (isNearBottomRef.current || !userHasScrolledRef.current) {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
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
      clearTimeout(scrollTimer);
      subscriptions.forEach((sub) => sub.remove());
    };
  }, [scrollToAbsoluteBottom]);

  // sends an outgoing text message
  const handleSendMessage = async () => {
    const wasEditing = Boolean(editingMessage);
    const success = await sendMessage(roleId);
    if (success && !wasEditing) {
      setAudience(null);
      isRestoringScrollRef.current = false;
      userHasScrolledRef.current = false;
      isNearBottomRef.current = true;
      scrollOffsetRef.current = 0;
      requestAnimationFrame(() => {
        scrollToAbsoluteBottom(true);
      });
    }
  };

  // sends the selected attachment as a chat message
  const handleSendAttachment = async (attachmentOverride = null) => {
    const success = await sendAttachment(attachmentOverride, roleId);
    if (success) {
      setAudience(null);
      isRestoringScrollRef.current = false;
      userHasScrolledRef.current = false;
      isNearBottomRef.current = true;
      scrollOffsetRef.current = 0;
      requestAnimationFrame(() => {
        scrollToAbsoluteBottom(true);
      });
    }
  };

  // retries the outgoing message selected in the actions menu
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

  // opens the actions for a long-pressed message
  const handleMessageLongPress = useCallback((message, anchor) => {
    setActionMessage({ message, anchor });
  }, []);

  // optimistically toggles a reaction, rolling back on failure
  const handleToggleReaction = useCallback(
    async (message, emoji) => {
      if (!message?.message_id || currentUserId == null || !token) return;
      const targetId = message.message_id;
      const previous = messagesRef.current.find(
        (m) => String(m.message_id) === String(targetId),
      );
      const prevReactions = previous?.reactions || [];
      const prevDetails = previous?.reaction_details || [];
      const mine = prevDetails.find(
        (detail) => String(detail.userId) === String(currentUserId),
      );
      const nextDetails = prevDetails.filter(
        (detail) => String(detail.userId) !== String(currentUserId),
      );
      if (!mine || mine.emoji !== emoji) {
        nextDetails.push({
          userId: Number(currentUserId) || currentUserId,
          username: "",
          fullName: "You",
          emoji,
        });
      }
      applyReactionState(targetId, groupReactionDetails(nextDetails), nextDetails);
      try {
        const data = await toggleMessageReaction(targetId, emoji, token);
        applyReactionState(
          targetId,
          data?.reactions || [],
          data?.details || [],
        );
      } catch (error) {
        applyReactionState(targetId, prevReactions, prevDetails);
        console.warn("Reaction update failed:", error?.message || error);
      }
    },
    [applyReactionState, currentUserId, messagesRef, token],
  );

  // opens the full-screen attachment viewer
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

  // opens the notice or assignment linked from a message
  const handleOpenAnnouncement = useCallback(
    async (kind, sourceChatId, itemId) => {
      if (!chatId) return;
      if (sourceChatId) {
        if (!token || checkingAssignmentGroup.current) return;
        checkingAssignmentGroup.current = true;
        setAssignmentOpenError("");
        try {
          // check current membership before opening the source group's assignments
          const { chats } = await fetchChats(token, {
            chatId: sourceChatId,
            category: "groups",
          });
          if (!isScreenFocusedRef.current) return;
          if (
            !chats.some(
              (chat) =>
                String(chat.CHAT_ID ?? chat.chatId) === String(sourceChatId),
            )
          ) {
            setAssignmentOpenError("You are not in the original group.");
            return;
          }
          prepareForNavigation();
          router.push(`/chats/assignments/${sourceChatId}`);
        } catch {
          if (isScreenFocusedRef.current) {
            setAssignmentOpenError(
              "Could not check group membership. Try again.",
            );
          }
        } finally {
          checkingAssignmentGroup.current = false;
        }
        return;
      }
      prepareForNavigation();
      router.push({
        pathname:
          kind === "ASSIGNMENT"
            ? "/chats/assignments/[id]"
            : "/chats/notices/[id]",
        params: itemId ? { id: chatId, itemId } : { id: chatId },
      });
    },
    [chatId, token, router, prepareForNavigation],
  );

  const handleOpenSubmission = useCallback(
    (submissionRef) => {
      if (!submissionRef?.assignmentId || !chatId) return;
      prepareForNavigation();
      const groupType =
        submissionRef.groupType || chatInfo?.GROUP_TYPE || chatInfo?.groupType;
      router.push({
        pathname: `/chats/assignments/submissions/${submissionRef.assignmentId}`,
        params: {
          chatId,
          ...(groupType ? { groupType } : {}),
          ...(submissionRef.assignmentTitle
            ? { title: submissionRef.assignmentTitle }
            : {}),
          ...(submissionRef.searchQuery
            ? { q: submissionRef.searchQuery }
            : {}),
        },
      });
    },
    [
      chatId,
      chatInfo?.GROUP_TYPE,
      chatInfo?.groupType,
      prepareForNavigation,
      router,
    ],
  );

  const unsentAction = useRef(handleUnsentMessage);
  useLayoutEffect(() => {
    unsentAction.current = handleUnsentMessage;
  }, [handleUnsentMessage]);
  // opens the available actions for an unsent message
  const onUnsentMessage = useCallback(
    (message) => unsentAction.current(message),
    [],
  );

  // renders a message in the conversation timeline
  const renderMessageItem = useCallback(
    ({ item }) => {
      const isLegacyGroupProfileNotice =
        item.message_type === "TEXT" &&
        !item.is_forwarded &&
        (!item.attachments || item.attachments.length === 0) &&
        /^Updated the group (description|photo|description and photo|photo and description)\.$/i.test(
          String(item.content || "").trim(),
        );
      if (
        item.message_type === "WALLPAPER_CHANGE" ||
        item.message_type === "SYSTEM_ACTIVITY" ||
        isLegacyGroupProfileNotice
      ) {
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
          onUnsentMessage={onUnsentMessage}
          onOpenMedia={handleOpenMedia}
          onOpenAnnouncement={handleOpenAnnouncement}
          onOpenSubmission={handleOpenSubmission}
          onOpenMention={setActiveMention}
          onOpenReactions={(msg) =>
            setReactionTarget({
              messageId: msg.message_id,
              message: msg,
            })
          }
        />
      );
    },
    [
      messageByIdMap,
      currentUserId,
      theme,
      styles,
      handleMessageLongPress,
      onUnsentMessage,
      handleOpenMedia,
      handleOpenAnnouncement,
      handleOpenSubmission,
    ],
  );

  // keep the virtualized list independent of composer keystrokes
  const messageList = useMemo(
    () => (
      <FlatList
        ref={flatListRef}
        data={invertedMessages}
        inverted={invertedMessages.length > 0}
        keyExtractor={keyExtractor}
        renderItem={renderMessageItem}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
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
              <ActivityIndicator size="small" color={theme.colors.primary} />
            </View>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No messages yet. Say hello!</Text>
          </View>
        }
        showsHorizontalScrollIndicator={false}
      />
    ),
    [
      invertedMessages,
      renderMessageItem,
      styles,
      applySavedScrollOffset,
      hasMore,
      loadingOlder,
      loadOlderMessages,
      theme.colors.primary,
    ],
  );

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
          <AnchoredMenu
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
                Keyboard.dismiss();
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
          </AnchoredMenu>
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
          {pinnedItems
            .filter(({ key }) => !dismissedPinKeys.includes(key))
            .map((activePinnedItem) => (
              <View
                key={activePinnedItem.key}
                style={[
                  pinnedStyles.banner,
                  {
                    backgroundColor: theme.colors.surface,
                    borderBottomColor: theme.colors.outlineVariant,
                  },
                ]}
              >
                <Pressable
                  style={pinnedStyles.bannerMain}
                  onPress={() =>
                    handleOpenAnnouncement(
                      activePinnedItem.kind,
                      null,
                      activePinnedItem.id,
                    )
                  }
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
                          ? `Pinned ${getWorkTerm(chatInfo?.GROUP_TYPE || chatInfo?.groupType).singular}`
                          : "Pinned Notice"}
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

                <Pressable
                  hitSlop={8}
                  accessibilityLabel="Dismiss pinned item"
                  onPress={() =>
                    setDismissedPinKeys((keys) => [
                      ...keys,
                      activePinnedItem.key,
                    ])
                  }
                  style={pinnedStyles.actionIconBtn}
                >
                  <AppIcon
                    name="close"
                    size={18}
                    color={theme.colors.onSurfaceVariant}
                  />
                </Pressable>
              </View>
            ))}

          {!isChatBlocked &&
            !messagingRestricted &&
            attachmentMenuVisible &&
            !mediaBusy &&
            !pickerOpen && (
            <AttachmentMenu
              styles={styles}
              onMediaPress={pickMedia}
              onDocumentPress={pickDocument}
              onCustomSendPress={
                canChooseAudience ? openAudienceDialog : undefined
              }
            />
          )}

          {displayError ? (
            <Pressable style={styles.inlineError} onPress={handleRetry}>
              <Text style={styles.inlineErrorText}>
                {displayError} Tap to retry.
              </Text>
            </Pressable>
          ) : null}

          {messageList}

          {canChooseAudience && selectedRole && (
            <Chip
              compact
              style={{
                alignSelf: "flex-start",
                marginHorizontal: 12,
                marginBottom: 4,
              }}
              icon={() => <RoleDot color={selectedRole.color} />}
              onPress={openAudienceDialog}
              onClose={() => setAudience(null)}
              closeIconAccessibilityLabel="Clear custom audience"
            >
              Send to {selectedRole.name}
            </Chip>
          )}
          {canChooseAudience && audienceDialogChatId === chatId && (
            <GroupAudienceDialog
              chatId={chatId}
              token={token}
              selectedRole={selectedRole}
              reply={!!replyMessage}
              onClose={() => setAudienceDialogChatId(null)}
              onSelect={(role) => {
                setAudience(role ? { chatId, role } : null);
                setAudienceDialogChatId(null);
              }}
            />
          )}
          {isChatBlocked ? (
            <View
              style={[
                blockedStyles.banner,
                {
                  backgroundColor: theme.colors.surface,
                  borderTopColor: theme.colors.outlineVariant,
                },
              ]}
            >
              <AppIcon
                name="ban-outline"
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
              <Text
                style={[
                  blockedStyles.text,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {blockedByMe
                  ? "You blocked this contact."
                  : "You can't send messages to this contact."}
              </Text>
              {blockedByMe ? (
                <Pressable
                  disabled={unblockingPeer}
                  onPress={handleUnblockPeer}
                  style={blockedStyles.unblockBtn}
                >
                  <Text
                    style={[
                      blockedStyles.unblockText,
                      { color: theme.colors.primary },
                    ]}
                  >
                    {unblockingPeer ? "Unblocking..." : "Unblock"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <ChatComposer
              styles={styles}
              theme={theme}
              text={text}
              setText={setText}
              mentionChatId={
                (resolvedChatInfo?.CHAT_TYPE === "GROUP" ||
                  resolvedChatInfo?.isGroup) &&
                !editingMessage?.is_forwarded
                  ? chatId
                  : null
              }
              token={token}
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
                selectedAttachment && !editingMessage && !uploading
                  ? () => handleSendAttachment()
                  : handleSendMessage
              }
              onSendVoiceMessage={(audioAttachment) =>
                handleSendAttachment(audioAttachment)
              }
              sending={sending}
              uploading={uploading}
              mediaDisabled={mediaBusy || pickerOpen || uploading}
              mediaError={mediaError}
              onClearMediaError={() => setMediaError("")}
              canCancelUpload={canCancelUpload}
              onCancelUpload={cancelUpload}
              readOnlyMessage={
                messagingRestricted
                  ? isGroupRestricted
                    ? "Only Admins and selected roles can send messages."
                    : "Your role does not have permission to send messages."
                  : null
              }
            />
          )}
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

      {actionMessage && (
        <MessageActionsModal
          visible
          message={actionMessage?.message}
          anchor={actionMessage?.anchor}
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
            forwardMessage(
              msg,
              targetChatIds,
              chatInfo?.TITLE || chatInfo?.CHAT_NAME || chatInfo?.DISPLAY_NAME,
            )
          }
          onDelete={(msg, mode) => deleteMessage(msg, mode)}
          onReact={handleToggleReaction}
        />
      )}
      {reactionTarget && (
        <ReactionDetailsModal
          visible
          message={
            messages.find(
              (m) =>
                String(m.message_id) === String(reactionTarget.messageId),
            ) || reactionTarget.message
          }
          currentUserId={currentUserId}
          theme={theme}
          onClose={() => setReactionTarget(null)}
          onToggleReaction={handleToggleReaction}
        />
      )}
      {activeMention && (
        <MentionActions
          mention={activeMention}
          chatId={chatId}
          token={token}
          currentUserId={currentUserId}
          onClose={() => setActiveMention(null)}
        />
      )}
      <Portal>
        <Snackbar
          visible={!!assignmentOpenError}
          onDismiss={() => setAssignmentOpenError("")}
        >
          {assignmentOpenError}
        </Snackbar>
      </Portal>
    </View>
  );
}

const blockedStyles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  text: {
    fontSize: 14,
    flexShrink: 1,
  },
  unblockBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  unblockText: {
    fontSize: 14,
    fontWeight: "600",
  },
});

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
