const announcementTypes = new Set([
  "NOTICE",
  "ANNOUNCEMENT",
  "ASSIGNMENT",
  "ASSIGNMENT_REMINDER",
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
export function getNotificationTarget(notification, options = {}) {
  const { showAll = false } = options || {};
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
      params: assignmentId && !showAll ? { id, itemId: assignmentId } : { id },
    };
  }
  if (notification.type === "NOTICE" || notification.type === "ANNOUNCEMENT") {
    const noticeId = idString(notification.noticeId);
    return {
      pathname: "/chats/notices/[id]",
      params: noticeId && !showAll ? { id, itemId: noticeId } : { id },
    };
  }
  return {
    pathname: "/chats/[id]",
    params: { id },
  };
}

// builds the strict logical back-stack routes inside the chats stack
export function getNotificationRouteStack(target) {
  const id = idString(target?.params?.id);
  if (!id) return null;
  const leafName =
    target.pathname === "/chats/assignments/[id]"
      ? "assignments/[id]"
      : target.pathname === "/chats/notices/[id]"
        ? "notices/[id]"
        : target.pathname === "/chats/[id]"
          ? "[id]"
          : null;
  if (!leafName) return null;
  const itemId = idString(target?.params?.itemId);
  const leafParams = itemId ? { id, itemId } : { id };
  if (leafName === "[id]") {
    return [{ name: "index" }, { name: "[id]", params: leafParams }];
  }
  return [
    { name: "index" },
    { name: "[id]", params: { id } },
    { name: "info/[id]", params: { id } },
    { name: leafName, params: leafParams },
  ];
}
