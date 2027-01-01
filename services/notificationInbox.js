import { CommonActions } from "@react-navigation/native";
import { Animated, Easing, Platform } from "react-native";
import { API_URL } from "../constants/API";
import {
  getNotificationRouteStack,
  getNotificationTarget,
} from "../utils/notificationTarget.mjs";
import { getItem } from "../utils/storage";

const readListeners = new Set();

// drives the slide from another tab straight into a chat
export const chatSlide = new Animated.Value(0); // 1 = not started, 0 = done
const tabHolds = {};
let slideRunning = false;
let slideTimer = null;

// 1 = this tab ignores the normal fade and shift while the chat slides in
export function getTabHold(name) {
  tabHolds[name] ??= new Animated.Value(0);
  return tabHolds[name];
}

// checks whether a notification slide is in progress
export function isNotificationSliding() {
  return slideRunning;
}

// returns every tab to its normal fade and shift; only call this off the chats
// tab, as releasing while it is on screen can make it twitch
export function releaseTabHolds() {
  Object.values(tabHolds).forEach((hold) => hold.setValue(0));
}

// slides the chats tab in from the right, over the tab being left
function slideInChat(fromTab) {
  if (slideTimer) clearTimeout(slideTimer);
  releaseTabHolds();
  slideRunning = true;
  chatSlide.setValue(1); // set before the holds, so the current tab doesn't jump
  getTabHold("chats").setValue(1);
  getTabHold(fromTab).setValue(1);
  Animated.timing(chatSlide, {
    toValue: 0,
    duration: 320,
    delay: 100, // lets the chat screen mount before it starts moving
    easing: Easing.out(Easing.cubic),
    useNativeDriver: Platform.OS !== "web",
  }).start(() => {
    // later tab switches use the normal timing again; nothing moves on screen
    slideTimer = setTimeout(() => {
      slideRunning = false;
    }, 500);
  });
}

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

// checks whether a route matches the target name, id, and itemId
function sameRouteTarget(route, target) {
  if (!route || !target) return false;
  return (
    route.name === target.name &&
    String(route.params?.id ?? "") === String(target.params?.id ?? "") &&
    String(route.params?.itemId ?? "") === String(target.params?.itemId ?? "")
  );
}

// checks whether the chats stack already matches the exact logical route list
function hasLogicalStack(chatsState, logicalRoutes) {
  if (!chatsState || !Array.isArray(chatsState.routes)) return false;
  if (chatsState.routes.length !== logicalRoutes.length) return false;
  if (chatsState.index !== logicalRoutes.length - 1) return false;
  return logicalRoutes.every((expected, idx) =>
    sameRouteTarget(chatsState.routes[idx], expected),
  );
}

// resets the chats stack to the notification's logical parent hierarchy
function openWithLogicalStack(navigation, router, target) {
  const logicalRoutes = getNotificationRouteStack(target);
  if (!logicalRoutes) return false;

  const isReady =
    typeof navigation?.isReady === "function" ? navigation.isReady() : true;
  const containerState = isReady ? navigation?.getRootState?.() : null;
  // expo router nests the app's root stack inside an internal "__root" route
  const rootState =
    containerState?.routes?.find((r) => r.name === "__root")?.state ??
    containerState;
  const tabsRoute = rootState?.routes?.find((r) => r.name === "(tabs)");
  const tabsState = tabsRoute?.state;
  const chatsRoute = tabsState?.routes?.find((r) => r.name === "chats");
  const chatsState = chatsRoute?.state;

  if (
    typeof navigation?.dispatch === "function" &&
    chatsState?.key &&
    tabsState?.key
  ) {
    const activeRootRoute = rootState.routes[rootState.index]?.name;
    const activeTabRoute = tabsState.routes[tabsState.index]?.name;
    const onTabs = activeRootRoute === "(tabs)";
    const switchingContext = !onTabs || activeTabRoute !== "chats";

    // prepare the chats stack first, so it is already in place when it appears
    if (!hasLogicalStack(chatsState, logicalRoutes)) {
      const lastIndex = logicalRoutes.length - 1;
      const nextRoutes = logicalRoutes.map((route, idx) => {
        // keep routes that are already mounted so they don't reload
        const current = chatsState.routes[idx];
        if (sameRouteTarget(current, route)) return current;
        if (idx !== lastIndex) return route;
        // from another tab the tab itself slides, otherwise the stack does
        const flag = switchingContext ? "skipOpenAnimation" : "slideOpen";
        return { ...route, params: { ...route.params, [flag]: true } };
      });
      // expo router only accepts a complete state in a reset
      navigation.dispatch({
        ...CommonActions.reset({
          ...chatsState,
          index: lastIndex,
          routes: nextRoutes,
        }),
        target: chatsState.key,
      });
    }

    if (activeTabRoute !== "chats") {
      if (onTabs) slideInChat(activeTabRoute);
      navigation.dispatch({
        type: "JUMP_TO",
        payload: { name: "chats" },
        target: tabsState.key,
      });
    }

    // close any screen covering the tabs, such as group creation
    if (!onTabs) {
      navigation.dispatch({
        type: "POP_TO",
        payload: { name: "(tabs)" },
        target: rootState.key,
      });
    }
    return true;
  }

  // fallback when chats stack is not yet mounted (e.g., cold start)
  if (typeof router?.navigate === "function") {
    router.navigate(target);
  } else {
    router.push(target);
  }
  return true;
}

// opens notification with a strict logical parent back stack
export function openNotification(
  router,
  notification,
  onReadError,
  options = {},
) {
  const { showAll = false, navigation } = options || {};
  const target = getNotificationTarget(notification, { showAll });
  if (!target) return;
  openWithLogicalStack(navigation, router, target);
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