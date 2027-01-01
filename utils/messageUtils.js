import { splitForwardedAnnouncement } from "./announcementMessage.mjs";

const mediaPreviewLabels = new Map([
  ["IMAGE", "Photo"],
  ["VIDEO", "Video"],
  ["AUDIO", "Voice message"],
  ["DOCUMENT", "Attachment"],
]);

// gets message display content
export function getMessageDisplayContent(message) {
  const content = message?.content ?? "";
  return message?.is_forwarded
    ? splitForwardedAnnouncement(content).content
    : content;
}

// selects group pins
export function selectGroupPins(items) {
  // reserve space for the latest item of each kind
  const latest = new Map();
  for (const item of items) {
    if (
      !latest.has(item.kind) ||
      latest.get(item.kind).createdAt < item.createdAt
    ) {
      latest.set(item.kind, item);
    }
  }
  return [...latest.values()].sort((a, b) => b.createdAt - a.createdAt);
}

// gets chat preview type
export function getChatPreviewType(chat) {
  const type =
    chat.LAST_MESSAGE_TYPE ??
    chat.lastMessageType ??
    chat.last_message?.message_type;
  return typeof type === "string" ? type.trim().toUpperCase() : "";
}

// formats chat preview
export function formatChatPreview(chat, currentUserId) {
  const latest = chat.last_message;
  const text = [chat.lastMessage, chat.LAST_MESSAGE_TEXT, latest?.content].find(
    (value) => typeof value === "string" && value.trim(),
  );

  const type = getChatPreviewType(chat);
  const label = mediaPreviewLabels.get(type);
  const senderId =
    chat.LAST_MESSAGE_SENDER_ID ??
    chat.lastMessageSenderId ??
    latest?.sender_id;
  const hasMessage =
    text ||
    label ||
    chat.LAST_MESSAGE_ID != null ||
    chat.LAST_MESSAGE_SENT_AT ||
    latest?.message_id != null ||
    senderId != null;
  if (!hasMessage) return "No messages yet";

  // announcement previews show the title even when a socket preview cuts off the attribution
  const isAnnouncement =
    type === "ANNOUNCEMENT" ||
    /^(?:📢\s*NOTICE|📝\s*(?:ASSIGNMENT|TASK)):/i.test(text?.trimStart() ?? "");
  const body =
    (isAnnouncement ? text?.trimStart().split(/\r?\n/, 1)[0] : text) ||
    label ||
    "Message";
  const preview = body.length > 40 ? `${body.substring(0, 40)}...` : body;
  const isMine =
    currentUserId != null &&
    senderId != null &&
    String(currentUserId) === String(senderId);
  return isMine ? `You: ${preview}` : preview;
}

// formats a chat list preview for the latest unread reaction
export function getReactionPreviewText(chat, currentUserId) {
  const emoji = chat.LAST_REACTION_EMOJI ?? chat.lastReaction?.emoji;
  if (!emoji) return "";
  const preview =
    chat.LAST_REACTION_PREVIEW ??
    chat.lastReactionPreview ??
    chat.lastReaction?.preview;
  const reactorId = chat.LAST_REACTION_USER_ID ?? chat.lastReaction?.userId;
  const reactorName =
    chat.LAST_REACTION_USER_NAME ?? chat.lastReaction?.userName ?? "Someone";
  const isMine =
    currentUserId != null &&
    reactorId != null &&
    String(reactorId) === String(currentUserId);
  if (preview) {
    return isMine ? preview.replace(reactorName, "You") : preview;
  }
  return (isMine ? "You" : reactorName) + " reacted " + emoji;
}

// converts server message fields into the shape used by the chat
export function normalizeMessage(message = {}) {
  const rawAttachments =
    message.MESSAGE_ATTACHMENTS ??
    message.ATTACHMENTS ??
    message.attachments ??
    [];

  return {
    message_id: message.MESSAGE_ID ?? message.message_id ?? null,
    client_message_id:
      message.CLIENT_MESSAGE_ID ?? message.client_message_id ?? null,
    chat_id: message.CHAT_ID ?? message.chat_id ?? null,
    sender_id: message.SENDER_ID ?? message.sender_id ?? null,
    sender_name:
      message.SENDER_FULL_NAME ??
      message.FULL_NAME ??
      message.SENDER_USERNAME ??
      message.USERNAME ??
      message.sender_name ??
      "User",
    sender_avatar:
      message.SENDER_PROFILE_PICTURE ?? message.sender_avatar ?? null,
    content: message.MESSAGE_TEXT ?? message.content ?? "",
    mention_ranges: message.MENTION_RANGES ?? message.mention_ranges ?? [],
    message_type: message.MESSAGE_TYPE ?? message.message_type ?? "TEXT",
    created_at: message.SENT_AT ?? message.created_at ?? null,
    message_status:
      message.MESSAGE_STATUS ?? message.message_status ?? message.status,
    reply_to: message.REPLY_TO ?? message.reply_to ?? null,
    is_forwarded:
      message.IS_FORWARDED === "Y" ||
      message.IS_FORWARDED === true ||
      message.is_forwarded === true ||
      message.is_forwarded === "Y",
    is_edited:
      message.IS_EDITED === "Y" ||
      message.IS_EDITED === true ||
      message.is_edited === true,
    is_starred:
      message.IS_STARRED === "Y" ||
      message.IS_STARRED === true ||
      message.is_starred === true,
    is_deleted:
      message.DELETED_FOR_ALL === "Y" ||
      message.deleted_for_all === true ||
      message.is_deleted === true,
    attachments: Array.isArray(rawAttachments) ? rawAttachments : [],
    reactions: Array.isArray(message.REACTIONS)
      ? message.REACTIONS
      : Array.isArray(message.reactions)
        ? message.reactions
        : [],
    reaction_details: Array.isArray(message.REACTION_DETAILS)
      ? message.REACTION_DETAILS
      : Array.isArray(message.reaction_details)
        ? message.reaction_details
        : [],
    submission_ref: message.SUBMISSION_REF ?? message.submission_ref ?? null,
  };
}

// formats message time
export function formatMessageTime(date) {
  if (!date) return "";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) return "";

  return parsedDate.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

// formats chat list time
export function formatChatListTime(value, now = Date.now()) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";

  return now - date.getTime() >= 24 * 60 * 60 * 1000
    ? date.toLocaleDateString("en-US")
    : date.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
}
