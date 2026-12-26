import { fetchWithDatabaseRetry } from "../utils/databaseRetry";
import { API_URL } from "../constants/API";

// parses response
async function parseResponse(response) {
  const data = await response.json();

  if (!response.ok) {
    const error = new Error(data.message || data.error || "Request failed.");
    error.status = response.status;
    throw error;
  }

  return data;
}

// fetches chat messages
export async function fetchChatMessages(chatId, token) {
  const response = await fetchWithDatabaseRetry(
    `${API_URL}/api/messages/${encodeURIComponent(chatId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    },
  );

  return parseResponse(response);
}

// fetches chats
export async function fetchChats(token, { chatId, category } = {}) {
  const params = new URLSearchParams();
  if (chatId != null) params.set("chatId", String(chatId));
  if (category) params.set("category", category);
  const query = params.size ? `?${params}` : "";
  const response = await fetchWithDatabaseRetry(
    `${API_URL}/api/chats${query}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    },
  );

  return parseResponse(response);
}

// fetches chat members
export async function fetchChatMembers(chatId, token, signal) {
  const response = await fetchWithDatabaseRetry(
    `${API_URL}/api/chats/${encodeURIComponent(chatId)}/members`,
    { headers: { Authorization: `Bearer ${token}` }, signal },
  );
  const { members } = await parseResponse(response);
  if (!Array.isArray(members)) throw new Error("Invalid group members.");
  return members;
}

// fetches user profile
export async function fetchUserProfile(userId, token, signal) {
  const response = await fetchWithDatabaseRetry(
    `${API_URL}/api/user/${encodeURIComponent(userId)}`,
    { headers: { Authorization: `Bearer ${token}` }, signal },
  );
  const { user } = await parseResponse(response);
  if (!user) throw new Error("Profile unavailable.");
  return user;
}

// opens direct chat
export async function openDirectChat(userId, token, signal) {
  const { chatId, CHAT_ID } = await sendChatRequest("/api/chats", token, {
    method: "POST",
    body: { recipientId: Number(userId) },
    signal,
  });
  const id = chatId ?? CHAT_ID;
  if (!id) throw new Error("Unable to open chat.");
  return id;
}

// updates group profile
export async function updateGroupProfile(chatId, token, changes) {
  return sendChatRequest(
    `/api/chats/${encodeURIComponent(chatId)}/group`,
    token,
    {
      method: "PATCH",
      body: changes,
    },
  );
}

// updates group member
export async function updateGroupMember(chatId, userId, token, action) {
  return sendChatRequest(
    `/api/chats/${encodeURIComponent(chatId)}/members/${encodeURIComponent(userId)}`,
    token,
    action === "remove"
      ? { method: "DELETE" }
      : { method: "PATCH", body: { role: "ADMIN" } },
  );
}

// requests group roles
export function requestGroupRoles(
  chatId,
  token,
  path = "",
  method = "GET",
  body,
) {
  return sendChatRequest(
    `/api/chats/${encodeURIComponent(chatId)}/roles${path}`,
    token,
    { method, body },
  );
}

// sends chat request
async function sendChatRequest(path, token, { method, body, signal }) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  return parseResponse(response);
}

const messageRequests = new Map();
export const MESSAGE_PAGE_SIZE = 25;

// a warmup and an open chat can share the same recent-page request
export async function fetchMessagePage(
  chatId,
  token,
  {
    signal,
    background = false,
    limit = MESSAGE_PAGE_SIZE,
    beforeId,
    afterId,
  } = {},
) {
  if (signal?.aborted) throw new Error("Message request cancelled.");
  const params = new URLSearchParams({ limit: String(limit), clientIds: "1" });
  if (beforeId) params.set("beforeId", String(beforeId));
  if (afterId) {
    params.set("afterId", String(afterId));
    params.set("sync", "1");
  }
  const url = `${API_URL}/api/messages/${encodeURIComponent(chatId)}?${params}`;
  const key = `${token}:${url}`;
  let entry = messageRequests.get(key);
  if (!entry) {
    const controller = new AbortController();
    const request = background ? fetch : fetchWithDatabaseRetry;
    const promise = request(url, {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    })
      .then(parseResponse)
      .finally(() => {
        if (messageRequests.get(key)?.controller === controller)
          messageRequests.delete(key);
      });
    entry = { controller, promise, consumers: 0 };
    messageRequests.set(key, entry);
  }

  entry.consumers++;
  let abort;
  try {
    return await new Promise((resolve, reject) => {
      abort = () => reject(new Error("Message request cancelled."));
      signal?.addEventListener("abort", abort, { once: true });
      entry.promise.then(resolve, reject);
    });
  } finally {
    signal?.removeEventListener("abort", abort);
    if (--entry.consumers === 0 && messageRequests.get(key) === entry) {
      messageRequests.delete(key);
      entry.controller.abort();
    }
  }
}

// sends text or attachment details to the message endpoint
export async function createMessage({
  token,
  chatId,
  messageText,
  messageType,
  replyTo,
  attachments,
  isForwarded = false,
  clientMessageId,
  roleId,
  signal,
}) {
  const response = await fetch(`${API_URL}/api/messages`, {
    method: "POST",
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      chatId: Number(chatId),
      messageText,
      messageType,
      replyTo,
      isForwarded,
      ...(roleId == null ? {} : { roleId }),
      ...(clientMessageId ? { clientMessageId } : {}),
      ...(attachments ? { attachments } : {}),
    }),
  });

  return parseResponse(response);
}
