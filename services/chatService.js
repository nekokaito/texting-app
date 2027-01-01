import { fetchWithDatabaseRetry } from "../utils/databaseRetry";
import { API_URL } from "../constants/API";

// parses response
async function parseResponse(response) {
  const data = await response.json();

  if (!response.ok) {
    const error = new Error(data.message || data.error || "Request failed.");
    error.status = response.status;
    if (data.code) error.code = data.code;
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

// updates group member role, admin title, or removes a member
export async function updateGroupMember(chatId, userId, token, action, payload) {
  let request;
  if (action === "remove") {
    request = { method: "DELETE" };
  } else if (action === "demote") {
    request = { method: "PATCH", body: { role: "MEMBER" } };
  } else if (action === "title") {
    request = { method: "PATCH", body: { adminTitle: payload } };
  } else {
    request = { method: "PATCH", body: { role: "ADMIN" } };
  }
  return sendChatRequest(
    `/api/chats/${encodeURIComponent(chatId)}/members/${encodeURIComponent(userId)}`,
    token,
    request,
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

// replaces a member's custom roles with optional silent toggle
export function updateMemberRoles(
  chatId,
  userId,
  token,
  roleIds,
  silent = false,
) {
  return requestGroupRoles(
    chatId,
    token,
    `/members/${encodeURIComponent(userId)}`,
    "PATCH",
    { roleIds, silent: Boolean(silent) },
  );
}

// deletes a group role with optional silent toggle
export function deleteGroupRole(chatId, roleId, token, silent = false) {
  const query = silent ? "?silent=1" : "";
  return requestGroupRoles(
    chatId,
    token,
    `/${encodeURIComponent(roleId)}${query}`,
    "DELETE",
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

const isFlagYes = (value) => value === true || value === "Y";

// mirrors the server group send-permission rule
export function canMemberSendInGroup({
  role,
  restrictMessaging,
  assignedRoles = [],
}) {
  if (role === "ADMIN") return true;
  if (isFlagYes(restrictMessaging)) {
    return assignedRoles.some(
      (r) =>
        isFlagYes(r?.allowRestrictedSend ?? r?.ALLOW_RESTRICTED_SEND) &&
        isFlagYes(
          r?.permissions?.canSendMessages ??
            r?.CAN_SEND_MESSAGES ??
            r?.canSendMessages,
        ),
    );
  }
  if (assignedRoles.length === 0) return true;
  return assignedRoles.some((r) =>
    isFlagYes(
      r?.permissions?.canSendMessages ??
        r?.CAN_SEND_MESSAGES ??
        r?.canSendMessages,
    ),
  );
}

// toggles or changes a reaction on a message
export async function toggleMessageReaction(messageId, reaction, token) {
  const response = await fetch(
    `${API_URL}/api/messages/${encodeURIComponent(messageId)}/reactions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ reaction }),
    },
  );
  return parseResponse(response);
}

// creates a new assignment/task
export async function createAssignment(chatId, token, payload) {
  const {
    title,
    description,
    dueDate,
    roleId,
    attachments,
    allowLate,
    requireId,
    requireSection,
    requireDepartment,
    submissionVisibility,
    viewerRoleIds,
  } = payload || {};
  return sendChatRequest(
    `/api/chats/${encodeURIComponent(chatId)}/assignments`,
    token,
    {
      method: "POST",
      body: {
        title,
        ...(description !== undefined ? { description } : {}),
        ...(dueDate !== undefined ? { dueDate } : {}),
        ...(roleId !== undefined ? { roleId } : {}),
        ...(attachments !== undefined ? { attachments } : {}),
        ...(allowLate !== undefined ? { allowLate } : {}),
        ...(requireId !== undefined ? { requireId } : {}),
        ...(requireSection !== undefined ? { requireSection } : {}),
        ...(requireDepartment !== undefined ? { requireDepartment } : {}),
        ...(submissionVisibility !== undefined ? { submissionVisibility } : {}),
        ...(viewerRoleIds !== undefined ? { viewerRoleIds } : {}),
        ...payload,
      },
    },
  );
}

// updates an existing assignment/task
export async function updateAssignment(assignmentId, token, payload) {
  return sendChatRequest(
    `/api/assignments/${encodeURIComponent(assignmentId)}`,
    token,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

// deletes an assignment/task
export async function deleteAssignment(assignmentId, token) {
  return sendChatRequest(
    `/api/assignments/${encodeURIComponent(assignmentId)}`,
    token,
    {
      method: "DELETE",
    },
  );
}

// submits a completed assignment/task
export async function submitAssignment(assignmentId, token, payload) {
  const {
    fileUrl,
    fileName,
    fileType,
    fileSize,
    note,
    submittedIdentifier,
    submittedSection,
    submittedDepartment,
  } = payload || {};
  return sendChatRequest(
    `/api/assignments/${encodeURIComponent(assignmentId)}/submit`,
    token,
    {
      method: "POST",
      body: {
        ...(fileUrl !== undefined ? { fileUrl } : {}),
        ...(fileName !== undefined ? { fileName } : {}),
        ...(fileType !== undefined ? { fileType } : {}),
        ...(fileSize !== undefined ? { fileSize } : {}),
        ...(note !== undefined ? { note } : {}),
        ...(submittedIdentifier !== undefined ? { submittedIdentifier } : {}),
        ...(submittedSection !== undefined ? { submittedSection } : {}),
        ...(submittedDepartment !== undefined ? { submittedDepartment } : {}),
        ...payload,
      },
    },
  );
}

// fetches all submissions for an assignment/task (F5)
export async function getAssignmentSubmissions(
  assignmentId,
  token,
  { q, sort, limit, offset, signal } = {},
) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (sort) params.set("sort", sort);
  if (limit !== undefined && limit !== null) params.set("limit", String(limit));
  if (offset !== undefined && offset !== null) {
    params.set("offset", String(offset));
  }
  const query = params.size ? `?${params}` : "";
  const response = await fetchWithDatabaseRetry(
    `${API_URL}/api/assignments/${encodeURIComponent(assignmentId)}/submissions${query}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      ...(signal ? { signal } : {}),
    },
  );
  return parseResponse(response);
}

// rejects an assignment submission with optional note and mode (F5)
export async function rejectAssignmentSubmission(
  assignmentId,
  submissionId,
  token,
  { mode, rejectionNote } = {},
) {
  return sendChatRequest(
    `/api/assignments/${encodeURIComponent(assignmentId)}/submissions/${encodeURIComponent(submissionId)}/reject`,
    token,
    {
      method: "POST",
      body: { mode, rejectionNote },
    },
  );
}

