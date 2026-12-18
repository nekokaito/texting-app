import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";

import { API_URL } from "../constants/API";
import { getItem } from "../utils/storage";

export const MESSAGE_CATEGORY_ID = "CHAT_MESSAGE";
export const ACTION_REPLY = "REPLY";
export const ACTION_MUTE = "MUTE";

let lastRegisteredKey = null;

// Only configure native notification handler on iOS and Android
if (Platform.OS !== "web") {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => {
        const isForeground = AppState.currentState === "active";
        if (isForeground) {
          return {
            shouldShowAlert: false,
            shouldShowBanner: false,
            shouldShowList: false,
            shouldPlaySound: false,
            shouldSetBadge: false,
          };
        }

        return {
          shouldShowAlert: true,
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
        };
      },
    });
  } catch (err) {
    console.warn("[Notifications] Handler setup skipped:", err?.message);
  }
}

export async function setupNotificationCategories() {
  if (Platform.OS === "web") return;

  if (Platform.OS === "android") {
    try {
      await Notifications.setNotificationChannelAsync("messages", {
        name: "Messages & Reminders",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 200, 150, 200],
        lightColor: "#0084FF",
        sound: "default",
      });
    } catch (channelErr) {
      console.warn(
        "[Notifications] Android channel setup skipped:",
        channelErr?.message,
      );
    }
  }

  try {
    await Notifications.setNotificationCategoryAsync(MESSAGE_CATEGORY_ID, [
      {
        identifier: ACTION_REPLY,
        buttonTitle: "Reply",
        textInput: {
          submitButtonTitle: "Send",
          placeholder: "Type a reply...",
        },
        options: {
          opensAppToForeground: false,
        },
      },
      {
        identifier: ACTION_MUTE,
        buttonTitle: "Mute",
        options: {
          opensAppToForeground: false,
        },
      },
    ]);
  } catch (catErr) {
    console.warn("[Notifications] Category setup skipped:", catErr?.message);
  }
}

// registers this device to receive push notifications
export async function registerForPushNotificationsAsync() {
  try {
    if (Platform.OS === "web" || !Device.isDevice) {
      return null;
    }

    // Remote FCM push tokens on Android require a development/EAS build, not Expo Go
    if (Platform.OS === "android" && Constants.appOwnership === "expo") {
      return null;
    }

    const storedSession = await getItem("user_session");
    const authToken = storedSession ? JSON.parse(storedSession)?.token : null;
    if (!authToken) {
      lastRegisteredKey = null;
      return null;
    }

    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== "granted") {
      console.warn("[Notifications] Permission not granted:", finalStatus);
      return null;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    let tokenResponse;
    try {
      tokenResponse = projectId
        ? await Notifications.getExpoPushTokenAsync({ projectId })
        : await Notifications.getExpoPushTokenAsync();
    } catch {
      tokenResponse = await Notifications.getExpoPushTokenAsync();
    }

    const pushToken = tokenResponse?.data;
    if (!pushToken) return null;

    const registrationKey = `${authToken.slice(-12)}:${pushToken}`;
    if (lastRegisteredKey === registrationKey) {
      return pushToken;
    }

    const res = await fetch(`${API_URL}/api/notifications/register-token`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${authToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        pushToken,
        deviceName: Device.modelName || Device.deviceName || "Mobile",
        deviceType: Platform.OS,
      }),
    });

    if (res.ok) {
      lastRegisteredKey = registrationKey;
      console.log("[Notifications] Registered push token:", pushToken);
    } else {
      console.warn("[Notifications] Failed to save token:", res.status);
    }

    return pushToken;
  } catch (err) {
    console.warn("[Notifications] Push registration skipped:", err?.message);
    return null;
  }
}

// handles opening a chat, replying, or muting from a notification
export async function handleNotificationResponse(response, router) {
  if (Platform.OS === "web") return;

  try {
    const actionId = response?.actionIdentifier;
    const data = response?.notification?.request?.content?.data || {};
    const chatId = data?.chatId;
    const assignmentId = data?.assignmentId;
    const notificationIdentifier =
      response?.notification?.request?.identifier;

    const storedSession = await getItem("user_session");
    const token = storedSession ? JSON.parse(storedSession)?.token : null;

    if (actionId === ACTION_REPLY && chatId && token) {
      const replyText = (response?.userText || "").trim();
      if (replyText) {
        await fetch(`${API_URL}/api/messages`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            chatId: Number(chatId),
            messageText: replyText,
            messageType: "TEXT",
          }),
        });
      }
      if (notificationIdentifier) {
        await Notifications.dismissNotificationAsync(notificationIdentifier);
      }
      return;
    }

    if (actionId === ACTION_MUTE && chatId && token) {
      await fetch(`${API_URL}/api/notifications/mute`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          chatId: Number(chatId),
          muteOption: "1h",
        }),
      });
      if (notificationIdentifier) {
        await Notifications.dismissNotificationAsync(notificationIdentifier);
      }
      return;
    }

    if (actionId === Notifications.DEFAULT_ACTION_IDENTIFIER && chatId) {
      if (assignmentId) {
        router.push(`/chats/assignments/${chatId}`);
      } else {
        router.push(`/chats/${chatId}`);
      }
    }
  } catch (err) {
    console.warn("[Notifications] Action handler error:", err?.message);
  }
}