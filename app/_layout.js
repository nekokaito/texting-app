import {
  DarkTheme as NavigationDarkTheme,
  DefaultTheme as NavigationLightTheme,
  ThemeProvider,
} from "@react-navigation/native";
import * as Notifications from "expo-notifications";
import { Stack, useNavigationContainerRef, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Platform,
  useColorScheme,
} from "react-native";
import { MD3DarkTheme, MD3LightTheme, PaperProvider } from "react-native-paper";
import { paperIconSettings } from "../components/AppIcon";

import InAppNotificationBanner from "../components/InAppNotificationBanner";
import DevelopmentServerGate from "../components/DevelopmentServerGate";
import DatabaseIssueDialog from "../components/DatabaseIssueDialog";
import PdfViewerModal from "../components/PdfViewerModal";
import { darkYellowColors, lightYellowColors } from "../constants/YellowTheme";
import {
  handleNotificationResponse,
  registerForPushNotificationsAsync,
  setupNotificationCategories,
} from "../services/notificationService";
import {
  clearStoredSession,
  isJwtTokenExpired,
  onSessionChanged,
  SignedInContext,
} from "../utils/authSession";
import { hydrateMediaToken, refreshMediaToken } from "../utils/mediaUtils";
import { getItem } from "../utils/storage";
import { isDarkTheme, settingDefaults } from "../utils/appSettings.mjs";
import {
  loadAppSettings,
  SettingsContext,
  updateAppSettings,
} from "../utils/appSettingsContext";

const lightTheme = {
  ...MD3LightTheme,
  colors: { ...MD3LightTheme.colors, ...lightYellowColors },
};

const darkTheme = {
  ...MD3DarkTheme,
  colors: { ...MD3DarkTheme.colors, ...darkYellowColors },
};

// root navigation layout
export default function RootLayout() {
  return (
    <DevelopmentServerGate>
      <AppNavigation />
    </DevelopmentServerGate>
  );
}

// app navigation screen
function AppNavigation() {
  const colorScheme = useColorScheme();
  const router = useRouter();
  const navigationRef = useNavigationContainerRef();
  const [signedIn, setSignedIn] = useState(null);

  const [settings, setSettings] = useState(null);
  useEffect(() => {
    loadAppSettings()
      .then(setSettings)
      .catch((error) => {
        console.warn("Could not load settings:", error.message);
        setSettings(settingDefaults);
      });
  }, []);
  const settingsContext = useMemo(
    () => ({
      settings: settings ?? settingDefaults,
      update: (key, value) => updateAppSettings(key, value, setSettings),
    }),
    [settings],
  );

  const isDark = isDarkTheme(settingsContext.settings.theme, colorScheme);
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

  // discard the startup read if a newer login or logout has already arrived
  useEffect(() => {
    let current = true;
    const unsubscribe = onSessionChanged((value) => {
      current = false;
      setSignedIn(value);
    });

    getItem("user_session")
      .then(async (raw) => {
        if (!current) return;
        let token;
        try {
          token = JSON.parse(raw)?.token;
        } catch {
          token = null;
        }
        const valid = Boolean(token && !isJwtTokenExpired(token));
        if (raw && !valid) await clearStoredSession();
        // hydrate cached media tokens before chats mount so signed URLs work immediately
        if (valid && current) await hydrateMediaToken();
        if (current) setSignedIn(valid);
        if (valid) refreshMediaToken().catch(() => {});
      })
      .catch(() => {
        if (current) setSignedIn(false);
      });

    return () => {
      current = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (signedIn !== true) return;

    refreshMediaToken().catch(() => {});

    // refresh on foreground returns and periodically so long sessions outlive the token TTL
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") refreshMediaToken().catch(() => {});
    });
    const interval = setInterval(
      () => refreshMediaToken().catch(() => {}),
      4 * 60 * 1000,
    );

    return () => {
      subscription.remove();
      clearInterval(interval);
    };
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn || Platform.OS === "web") return;

    setupNotificationCategories().catch(() => {});

    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) {
          const navigation = navigationRef.isReady()
            ? navigationRef
            : undefined;
          handleNotificationResponse(response, router, navigation);
        }
      })
      .catch(() => {});

    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const navigation = navigationRef.isReady() ? navigationRef : undefined;
        handleNotificationResponse(response, router, navigation);
      },
    );

    return () => {
      subscription.remove();
    };
  }, [router, signedIn]);

  useEffect(() => {
    if (!signedIn || Platform.OS === "web") return;
    const registration = setTimeout(() => {
      registerForPushNotificationsAsync().catch((error) =>
        console.warn("Push registration failed:", error.message),
      );
    }, 500);
    return () => clearTimeout(registration);
  }, [signedIn]);

  return (
    <SettingsContext.Provider value={settingsContext}>
      <PaperProvider theme={theme} settings={paperIconSettings}>
        <ThemeProvider value={navigationTheme}>
          <StatusBar
            style={isDark ? "light" : "dark"}
            backgroundColor={theme.colors.background}
            translucent={false}
          />

          {signedIn && settingsContext.settings.inAppNotifications && (
            <InAppNotificationBanner navigation={navigationRef} />
          )}
          <DatabaseIssueDialog />
          <PdfViewerModal />

          {signedIn === null || !settings ? (
            <ActivityIndicator size="large" style={{ flex: 1 }} />
          ) : (
            <SignedInContext.Provider value={signedIn}>
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: {
                    backgroundColor: theme.colors.background,
                  },
                }}
              >
                {/* removing a protected group also removes its entries from back history */}
                <Stack.Screen name="index" />
                <Stack.Protected guard={signedIn === false} redirectTo="/chats">
                  <Stack.Screen name="(welcome)/welcome" />
                  <Stack.Screen name="(auth)" />
                </Stack.Protected>
                <Stack.Protected
                  guard={signedIn === true}
                  redirectTo="/welcome"
                >
                  <Stack.Screen name="(tabs)" />
                  <Stack.Screen name="(group)/create" />
                </Stack.Protected>
              </Stack>
            </SignedInContext.Provider>
          )}
        </ThemeProvider>
      </PaperProvider>
    </SettingsContext.Provider>
  );
}
