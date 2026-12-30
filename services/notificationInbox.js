import { API_URL } from "../constants/API";
import { getNotificationTarget } from "../utils/notificationTarget.mjs";
import { getItem } from "../utils/storage";

const readListeners = new Set();

// sends an authenticated notification request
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

// fetches unread counts
export function fetchUnreadCounts(signal) {
  return request("/unread", { signal });
}

// fetches announcements
export async function fetchAnnouncements(signal) {
  const { notifications } = await request("?category=announcements", {
    signal,
  });
  if (!Array.isArray(notifications))
    throw new Error("Invalid announcements response.");
  return notifications;
}

// subscribes to notification reads
export function subscribeToNotificationReads(listener) {
  readListeners.add(listener);
  return () => readListeners.delete(listener);
}

// opens notification directly via expo router
export function openNotification(
  router,
  notification,
  onReadError,
  options = {},
) {
  const { showAll = false } = options || {};
  const target = getNotificationTarget(notification, { showAll });
  if (!target) return;
  if (typeof router?.navigate === "function") {
    router.navigate(target);
  } else {
    router.push(target);
  }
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
