import { useEffect } from "react";
import { AppState } from "react-native";
import { subscribeToNotificationReads } from "../services/notificationInbox";
import { isAnnouncement } from "../utils/notificationTarget.mjs";
import { useSocket } from "./useSocket";

// refreshes data after notification updates
export function useNotificationRefresh(
  load,
  { enabled = true, includeChats = false, refreshKey = 0 } = {},
) {
  const socket = useSocket();

  useEffect(() => {
    if (!enabled) return;
    let timer;
    let request;
    const refresh = () => {
      request?.abort();
      request = new AbortController();
      load(request.signal);
    };
    // coalesce chat and notification events from the same post
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 150);
    };
    const onNew = (notification) => {
      if (isAnnouncement(notification)) schedule();
    };
    const unsubscribe = subscribeToNotificationReads(schedule);
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") schedule();
    });
    socket?.on("connect", schedule);
    socket?.on("notification:new", onNew);
    socket?.on("notification:read", schedule);
    socket?.on("group_member_removed", schedule);
    if (includeChats) socket?.on("chat_list_changed", schedule);
    refresh();
    return () => {
      clearTimeout(timer);
      request?.abort();
      unsubscribe();
      appState.remove();
      socket?.off("connect", schedule);
      socket?.off("notification:new", onNew);
      socket?.off("notification:read", schedule);
      socket?.off("group_member_removed", schedule);
      if (includeChats) socket?.off("chat_list_changed", schedule);
    };
  }, [enabled, includeChats, load, refreshKey, socket]);
}
