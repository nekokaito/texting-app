import AppIcon from "./AppIcon";
import { usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { connectSocket, getSocket } from "../services/socket";
import { openNotification } from "../services/notificationInbox";
import { playIncomingMessageHaptic } from "../utils/navigationHaptics";
import { isAnnouncement } from "../utils/notificationTarget.mjs";

// in app notification banner component
export default function InAppNotificationBanner({ navigation }) {
  const router = useRouter();
  const pathname = usePathname();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [banner, setBanner] = useState(null);
  const [translateY] = useState(() => new Animated.Value(-140));
  const hideTimerRef = useRef(null);
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const dismissBanner = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    Animated.timing(translateY, {
      toValue: -140,
      duration: 200,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setBanner(null);
    });
  }, [translateY]);

  // displays a temporary notification while the app is open
  const showBanner = useCallback(
    (payload) => {
      if (AppState.currentState !== "active") return;
      if (!payload?.chatId || payload.silent) return;

      // announcements still surface while the recipient is reading the chat
      const activeChatPath = `/chats/${payload.chatId}`;
      if (pathnameRef.current === activeChatPath && !isAnnouncement(payload)) {
        return;
      }

      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }

      setBanner(payload);
      translateY.setValue(-140);

      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        tension: 75,
        friction: 11,
      }).start();

      hideTimerRef.current = setTimeout(() => {
        dismissBanner();
      }, 4200);
    },
    [dismissBanner, translateY],
  );

  useEffect(() => {
    let active = true;
    let boundSocket = null;

    const handleIncomingNotif = (payload) => {
      if (!active) return;
      if (
        AppState.currentState === "active" &&
        payload?.type === "MESSAGE" &&
        !payload.silent
      ) {
        playIncomingMessageHaptic();
      }
      showBanner(payload);
    };

    const bindListener = async () => {
      const sock = getSocket() || (await connectSocket());
      if (!active || !sock) return;
      boundSocket?.off("notification:new", handleIncomingNotif);
      boundSocket = sock;
      sock.on("notification:new", handleIncomingNotif);
    };

    bindListener();
    const interval = setInterval(() => {
      if (!getSocket()?.connected) {
        bindListener();
      } else if (boundSocket !== getSocket()) {
        bindListener();
      }
    }, 3000);

    return () => {
      active = false;
      clearInterval(interval);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (boundSocket) {
        boundSocket.off("notification:new", handleIncomingNotif);
      }
    };
  }, [showBanner]);

  if (!banner) return null;

  const isReminder =
    banner.type === "ASSIGNMENT_REMINDER" || banner.type === "ASSIGNMENT";
  const isNotice = isAnnouncement(banner) && !isReminder;

  const bannerIcon =
    banner.type === "ASSIGNMENT_REMINDER"
      ? "alarm"
      : banner.type === "ASSIGNMENT"
        ? "document-text"
        : isNotice
          ? "megaphone"
          : "chatbubble-ellipses";

  const iconBgColor = isReminder
    ? theme.colors.tertiaryContainer
    : isNotice
      ? theme.colors.secondaryContainer
      : theme.colors.primaryContainer;

  const iconColor = isReminder
    ? theme.colors.onTertiaryContainer
    : isNotice
      ? theme.colors.onSecondaryContainer
      : theme.colors.onPrimaryContainer;

  const handlePress = () => {
    const targetBanner = banner;
    dismissBanner();
    openNotification(router, targetBanner, undefined, { navigation });
  };

  return (
    <Animated.View
      style={[
        styles.wrapper,
        {
          top: Math.max(insets.top + 6, 14),
          transform: [{ translateY }],
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        onPress={handlePress}
        style={[
          styles.card,
          {
            backgroundColor:
              theme.colors.elevation?.level3 || theme.colors.surface,
            borderColor: theme.colors.outlineVariant,
          },
        ]}
      >
        <View style={[styles.iconCircle, { backgroundColor: iconBgColor }]}>
          <AppIcon name={bannerIcon} size={20} color={iconColor} />
        </View>

        <View style={styles.textContainer}>
          <Text
            numberOfLines={1}
            style={[styles.title, { color: theme.colors.onSurface }]}
          >
            {banner.title || "New Notification"}
          </Text>
          <Text
            numberOfLines={2}
            style={[styles.body, { color: theme.colors.onSurfaceVariant }]}
          >
            {banner.body}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification"
          hitSlop={10}
          onPress={(event) => {
            event.stopPropagation();
            dismissBanner();
          }}
          style={styles.closeBtn}
        >
          <AppIcon
            name="close"
            size={18}
            color={theme.colors.onSurfaceVariant}
          />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 9999,
    elevation: 12,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    gap: 12,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
  },
  body: {
    fontSize: 13.5,
    marginTop: 2,
    lineHeight: 18,
  },
  closeBtn: {
    padding: 4,
  },
});
