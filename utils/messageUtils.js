const mediaPreviewLabels = new Map([
  ["IMAGE", "Photo"],
  ["VIDEO", "Video"],
  ["AUDIO", "Voice message"],
  ["DOCUMENT", "Attachment"],
]);

export function getChatPreviewType(chat) {
  const type =
    chat.LAST_MESSAGE_TYPE ??
    chat.lastMessageType ??
    chat.last_message?.message_type;
  return typeof type === "string" ? type.trim().toUpperCase() : "";
}

export function formatChatPreview(chat, currentUserId) {
  const latest = chat.last_message;
  const text = [chat.lastMessage, chat.LAST_MESSAGE_TEXT, latest?.content].find(
    (value) => typeof value === "string" && value.trim(),
  );

  const label = mediaPreviewLabels.get(getChatPreviewType(chat));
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

  const body = text || label || "Message";
  const preview = body.length > 40 ? `${body.substring(0, 40)}...` : body;
  const isMine =
    currentUserId != null &&
    senderId != null &&
    String(currentUserId) === String(senderId);
  return isMine ? `You: ${preview}` : preview;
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
    chat_id: message.CHAT_ID ?? message.chat_id ?? null,
    sender_id: message.SENDER_ID ?? message.sender_id ?? null,
    sender_name:
      message.SENDER_FULL_NAME ??
      message.FULL_NAME ??
      message.SENDER_USERNAME ??
      message.USERNAME ??
      message.sender_name ??
      "User",
    content: message.MESSAGE_TEXT ?? message.content ?? "",
    message_type: message.MESSAGE_TYPE ?? message.message_type ?? "TEXT",
    created_at: message.SENT_AT ?? message.created_at ?? null,
    reply_to: message.REPLY_TO ?? message.reply_to ?? null,
    is_forwarded:
      message.IS_FORWARDED === "Y" ||
      message.IS_FORWARDED === true ||
      message.is_forwarded === true,
    is_edited:
      message.IS_EDITED === "Y" ||
      message.IS_EDITED === true ||
      message.is_edited === true,
    is_starred:
      message.IS_STARRED === "Y" ||
      message.IS_STARRED === true ||
      message.is_starred === true,
    attachments: Array.isArray(rawAttachments) ? rawAttachments : [],
  };
}

export function formatMessageTime(date) {
  if (!date) return "";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) return "";

  return parsedDate.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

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
