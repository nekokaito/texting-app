// checks whether the compared message fields match
function sameFields(a, b) {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => a[key] === b[key])
  );
}

// reads the id of a message confirmed by the server
export function confirmedMessageId(message) {
  if (message?.local_status) return null;
  const id = Number(message?.message_id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// reads the client id used to match pending and confirmed messages
function clientKey(message) {
  return message.client_message_id
    ? `${message.sender_id}:${message.client_message_id}`
    : null;
}

// replace optimistic rows regardless of whether history, HTTP, or the socket wins
export function reconcileMessages(previous, incoming) {
  if (incoming.length === 0) return previous;
  const messages = new Map(
    previous.map((message) => [String(message.message_id), message]),
  );
  const pendingIds = new Map(
    previous
      .filter((message) => message.local_status)
      .map((message) => [clientKey(message), String(message.message_id)]),
  );
  let changed = false;

  for (const message of incoming) {
    const key = String(message.message_id);
    const pendingId = pendingIds.get(clientKey(message));
    if (!message.local_status && pendingId && messages.delete(pendingId))
      changed = true;
    const existing = messages.get(key);
    const updated = { ...message };
    if (existing) {
      updated.client_message_id ??= existing.client_message_id;
      if (existing.is_deleted && !updated.is_deleted) {
        continue;
      }
      if (existing.is_edited && !updated.is_edited && !updated.is_deleted) {
        updated.is_edited = true;
        updated.content = existing.content;
      }
      if (
        existing.message_status === "SEEN" &&
        updated.message_status !== "SEEN"
      ) {
        updated.message_status = "SEEN";
      }
      if (
        existing.attachments.length === updated.attachments.length &&
        existing.attachments.every((attachment, index) =>
          sameFields(attachment, updated.attachments[index]),
        )
      ) {
        updated.attachments = existing.attachments;
      }
      if (sameFields(existing, updated)) continue;
    }
    messages.set(key, updated);
    changed = true;
  }
  if (!changed) return previous;

  return [...messages.values()].sort((a, b) => {
    const aId = confirmedMessageId(a);
    const bId = confirmedMessageId(b);
    if (aId && bId) return aId - bId;
    return Number(!aId) - Number(!bId);
  });
}
