// updates chat preview
export function patchChatPreview(chats, event, viewerId) {
  const index = chats.findIndex(
    (chat) => Number(chat.CHAT_ID ?? chat.chat_id) === event.chatId,
  );
  if (index < 0) return null;
  const chat = chats[index];
  const lastId = Number(chat.LAST_MESSAGE_ID || 0);
  if (event.messageId === lastId) return chats;
  if (event.messageId < lastId) return null;

  const preview = {
    ...chat,
    LAST_MESSAGE_ID: event.messageId,
    LAST_MESSAGE_TEXT: event.text,
    LAST_MESSAGE_TYPE: event.messageType,
    LAST_MESSAGE_SENT_AT: event.sentAt,
    LAST_MESSAGE_SENDER_ID: event.senderId,
    LAST_MESSAGE_SEEN: 0,
    UNREAD_COUNT:
      (Number(chat.UNREAD_COUNT) || 0) +
      Number(Number(viewerId) !== event.senderId),
    lastMessage: event.text,
    lastMessageTime: event.sentAt,
  };
  return [preview, ...chats.slice(0, index), ...chats.slice(index + 1)];
}
