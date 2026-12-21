import {
  DarkTheme as NavigationDarkTheme,
  DefaultTheme as NavigationLightTheme,
  ThemeProvider,
} from "@react-navigation/native";
import * as Notifications from "expo-notifications";
import { Stack, usePathname, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo } from "react";
import { Platform, useColorScheme } from "react-native";
import { MD3DarkTheme, MD3LightTheme, PaperProvider } from "react-native-paper";
import { paperIconSettings } from "../components/AppIcon";

import InAppNotificationBanner from "../components/InAppNotificationBanner";
import DevelopmentServerGate from "../components/DevelopmentServerGate";
import DatabaseIssueDialog from "../components/DatabaseIssueDialog";
import { darkYellowColors, lightYellowColors } from "../constants/YellowTheme";
import { preloadTopChatsAndMedia } from "../services/chatCacheService";
import {
  handleNotificationResponse,
  registerForPushNotificationsAsync,
  setupNotificationCategories,
} from "../services/notificationService";
import {
  clearStoredSession,
  isJwtTokenExpired,
  onSessionExpired,
} from "../utils/authSession";
import { getItem } from "../utils/storage";

const PROTECTED_PREFIXES = [
  "/chats",
  "/contacts",
  "/calls",
  "/settings",
  "/profile",
  "/(tabs)",
];

const lightTheme = {
  ...MD3LightTheme,
  colors: { ...MD3LightTheme.colors, ...lightYellowColors },
};

const darkTheme = {
  ...MD3DarkTheme,
  colors: { ...MD3DarkTheme.colors, ...darkYellowColors },
};

// identifies routes that require a signed-in session
function isProtectedPath(pathname) {
  if (!pathname) return false;
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export default function RootLayout() {
  return (
    <DevelopmentServerGate>
      <AppNavigation />
    </DevelopmentServerGate>
  );
}

function AppNavigation() {
  const colorScheme = useColorScheme();
  const router = useRouter();
  const pathname = usePathname();

  const isDark = colorScheme === "dark";
  const theme = isDark ? darkTheme : lightTheme;

  const navigationTheme = useMemo(() => {
    const base = isDark ? NavigationDarkTheme : NavigationLightTheme;
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        primary: theme.colors.primary,
        background: theme.colors.background,
        card: theme.colors.surface,
        text: theme.colors.onSurface,
        border: theme.colors.outlineVariant,
        notification: theme.colors.error,
      },
    };
  }, [isDark, theme]);

  useEffect(() => {
    return onSessionExpired(() => {
      router.replace("/welcome");
    });
  }, [router]);

  useEffect(() => {
    if (Platform.OS === "web") return;

    setupNotificationCategories().catch(() => {});

    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) {
          handleNotificationResponse(response, router);
        }
      })
      .catch(() => {});

    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        handleNotificationResponse(response, router);
      },
    );

    return () => {
      subscription.remove();
    };
  }, [router]);

  useEffect(() => {
    let active = true;

    const verifySessionAndPreload = async () => {
      const rawSession = await getItem("user_session").catch(() => null);
      let token = null;
      try {
        token = rawSession ? JSON.parse(rawSession)?.token : null;
      } catch {
        token = null;
      }

      if (!token || isJwtTokenExpired(token)) {
        if (rawSession) {
          await clearStoredSession();
        }
        if (active && isProtectedPath(pathname)) {
          router.replace("/welcome");
        }
        return;
      }

      preloadTopChatsAndMedia();

      if (Platform.OS !== "web") {
        registerForPushNotificationsAsync().catch(() => {});
      }
    };

    verifySessionAndPreload();

    return () => {
      active = false;
    };
  }, [pathname, router]);

  return (
    <PaperProvider theme={theme} settings={paperIconSettings}>
      <ThemeProvider value={navigationTheme}>
        <StatusBar
          style={isDark ? "light" : "dark"}
          backgroundColor={theme.colors.background}
          translucent={false}
        />

        <InAppNotificationBanner />
        <DatabaseIssueDialog />

        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: {
              backgroundColor: theme.colors.background,
            },
          }}
        />
      </ThemeProvider>
    </PaperProvider>
  );
}
