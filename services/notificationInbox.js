import { API_URL } from "../constants/API";
import { getNotificationTarget } from "../utils/notificationTarget.mjs";
import { getItem } from "../utils/storage";

const readListeners = new Set();

async function request(path, options) {
  const token = JSON.parse((await getItem("user_session")) || "{}").token;
  if (!token) throw new Error("Please sign in again.");
  const response = await fetch(`${API_URL}/api/notifications${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "Unable to load notifications.");
  return data;
}

export function fetchUnreadCounts(signal) {
  return request("/unread", { signal });
}

export async function fetchAnnouncements(signal) {
  const { notifications } = await request("?category=announcements", {
    signal,
  });
  if (!Array.isArray(notifications))
    throw new Error("Invalid announcements response.");
  return notifications;
}

export function subscribeToNotificationReads(listener) {
  readListeners.add(listener);
  return () => readListeners.delete(listener);
}

export function openNotification(router, notification, onReadError) {
  const target = getNotificationTarget(notification);
  if (!target) return;
  router.push(target);
  if (notification.notificationId && notification.isRead !== "Y") {
    request(`/${encodeURIComponent(notification.notificationId)}/read`, {
      method: "PATCH",
    })
      .then(() => readListeners.forEach((listener) => listener()))
      .catch(
        onReadError ||
          ((error) =>
            console.warn("Unable to mark notification read:", error.message)),
      );
  }
}
