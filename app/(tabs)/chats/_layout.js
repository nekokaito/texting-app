import AppIcon from "../../../components/AppIcon";
import { Link, Stack as WebStack, useRouter } from "expo-router";
import { Stack as JSStack } from "expo-router/js-stack";
import { HeaderBackButton, useLocale } from "expo-router/react-navigation";
import { useEffect } from "react";
import { Platform, TouchableOpacity } from "react-native";
import { useTheme } from "react-native-paper";

import { connectSocket } from "../../../services/socket";

const isWeb = Platform.OS === "web";
const Stack = isWeb ? WebStack : JSStack;

// chats navigation layout
export default function ChatsLayout() {
  const { colors } = useTheme();
  const { direction } = useLocale();
  const router = useRouter();

  useEffect(() => {
    connectSocket();
  }, []);

  return (
    <Stack
      {...(!isWeb ? { detachInactiveScreens: false } : {})}
      screenOptions={{
        ...(isWeb
          ? {
              contentStyle: {
                backgroundColor: colors.background,
              },
            }
          : {
              cardStyle: {
                backgroundColor: colors.background,
              },
            }),
        headerLeft: ({ canGoBack, ...props }) =>
          canGoBack ? (
            <HeaderBackButton
              {...props}
              onPress={props.onPress ?? router.back}
              backImage={({ tintColor }) => (
                <AppIcon
                  name="arrow-back"
                  size={24}
                  color={tintColor}
                  direction={direction}
                />
              )}
            />
          ) : null,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: "Chats",
          headerTitleAlign: "left",
          headerShadowVisible: false,
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerTintColor: colors.onSurface,
          headerTitleStyle: {
            fontSize: 28,
            fontWeight: "700",
            color: colors.onSurface,
          },
          headerRight: () => (
            <Link href="/contacts" asChild>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Start a chat with a contact"
                style={{ padding: 10, marginEnd: 8 }}
              >
                <AppIcon
                  name="person-add-outline"
                  color={colors.primary}
                  size={26}
                />
              </TouchableOpacity>
            </Link>
          ),
        }}
      />

      <Stack.Screen
        name="[id]"
        options={{
          title: "",
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerTintColor: colors.onSurface,
        }}
      />

      <Stack.Screen
        name="info/[id]"
        options={{
          title: "Info",
          headerBackTitleVisible: false,
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerTintColor: colors.onSurface,
        }}
      />
    </Stack>
  );
}
