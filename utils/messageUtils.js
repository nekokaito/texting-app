const mediaPreviewLabels = new Map([
  ["IMAGE", "Photo"],
  ["VIDEO", "Video"],
  ["AUDIO", "Voice message"],
  ["DOCUMENT", "Attachment"],
]);

export function formatChatPreview(chat) {
  const latest = chat.last_message;
  const text = [chat.lastMessage, chat.LAST_MESSAGE_TEXT, latest?.content].find(
    (value) => typeof value === "string" && value.trim(),
  );

  if (text) {
    return text.length > 40 ? `${text.substring(0, 40)}...` : text;
  }

  const type = chat.LAST_MESSAGE_TYPE ?? chat.lastMessageType ?? latest?.message_type;
  const label = mediaPreviewLabels.get(
    typeof type === "string" ? type.trim().toUpperCase() : type,
  );
  if (label) return label;

  return chat.LAST_MESSAGE_ID != null || chat.LAST_MESSAGE_SENT_AT || latest?.message_id != null
    ? "Message"
    : "No messages yet";
}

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
