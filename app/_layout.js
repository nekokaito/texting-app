import * as Notifications from "expo-notifications";
import { Stack, usePathname, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform, useColorScheme } from "react-native";
import { MD3DarkTheme, MD3LightTheme, PaperProvider } from "react-native-paper";

import InAppNotificationBanner from "../components/InAppNotificationBanner";
import {
  handleNotificationResponse,
  registerForPushNotificationsAsync,
  setupNotificationCategories,
} from "../services/notificationService";

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const router = useRouter();
  const pathname = usePathname();

  const isDark = colorScheme === "dark";
  const theme = isDark ? MD3DarkTheme : MD3LightTheme;

  useEffect(() => {
    if (Platform.OS === "web") return;

    setupNotificationCategories();

    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) {
        handleNotificationResponse(response, router);
      }
    });

    const subscription =
      Notifications.addNotificationResponseReceivedListener((response) => {
        handleNotificationResponse(response, router);
      });

    return () => {
      subscription.remove();
    };
  }, [router]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    registerForPushNotificationsAsync();
  }, [pathname]);

  return (
    <PaperProvider theme={theme}>
      <StatusBar
        style={isDark ? "light" : "dark"}
        backgroundColor={theme.colors.background}
        translucent={false}
      />

      <InAppNotificationBanner />

      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: {
            backgroundColor: theme.colors.background,
          },
        }}
      />
    </PaperProvider>
  );
}