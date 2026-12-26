const announcementTypes = new Set([
  "NOTICE",
  "ANNOUNCEMENT",
  "ASSIGNMENT",
  "ASSIGNMENT_REMINDER",
  "GROUP_UPDATE",
]);

// converts a notification id to a string
function idString(value) {
  return (typeof value === "number" || typeof value === "string") &&
    /^[1-9]\d*$/.test(String(value))
    ? String(value)
    : null;
}

// checks whether the notification describes an announcement
export function isAnnouncement(notification) {
  return announcementTypes.has(notification?.type);
}

// gets notification target
export function getNotificationTarget(notification) {
  const id = idString(notification?.chatId);
  if (!id) return null;
  const assignmentId = idString(notification.assignmentId);
  if (
    assignmentId ||
    notification.type === "ASSIGNMENT" ||
    notification.type === "ASSIGNMENT_REMINDER"
  ) {
    return {
      pathname: "/chats/assignments/[id]",
      params: assignmentId ? { id, itemId: assignmentId } : { id },
    };
  }
  if (notification.type === "NOTICE" || notification.type === "ANNOUNCEMENT") {
    const noticeId = idString(notification.noticeId);
    return {
      pathname: "/chats/notices/[id]",
      params: noticeId ? { id, itemId: noticeId } : { id },
    };
  }
  return {
    pathname:
      notification.type === "GROUP_UPDATE" ? "/chats/info/[id]" : "/chats/[id]",
    params: { id },
  };
}
