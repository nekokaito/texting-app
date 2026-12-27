import { API_URL } from "../constants/API";
import { fetchWithDatabaseRetry } from "../utils/databaseRetry";

// parses user service responses with status attached on errors
async function parseResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || data.message || "Request failed.");
    error.status = response.status;
    throw error;
  }
  return data;
}

// blocks a user for the signed-in account
export async function blockUser(userId, token) {
  const response = await fetch(
    `${API_URL}/api/user/${encodeURIComponent(userId)}/block`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  return parseResponse(response);
}

// unblocks a user for the signed-in account
export async function unblockUser(userId, token) {
  const response = await fetch(
    `${API_URL}/api/user/${encodeURIComponent(userId)}/block`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  return parseResponse(response);
}

// lists users blocked by the signed-in account
export async function fetchBlockedUsers(token) {
  const response = await fetchWithDatabaseRetry(`${API_URL}/api/user/blocked`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });
  const data = await parseResponse(response);
  return Array.isArray(data.blockedUsers) ? data.blockedUsers : [];
}
