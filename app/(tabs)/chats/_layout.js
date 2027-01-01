import AppIcon from "../../../components/AppIcon";
import { Link, Stack as WebStack, useRouter } from "expo-router";
import { Stack as JSStack } from "expo-router/js-stack";
import { useLocale } from "expo-router/react-navigation";
import { useEffect } from "react";
import { Platform, Pressable, TouchableOpacity } from "react-native";
import { useTheme } from "react-native-paper";

import { connectSocket } from "../../../services/socket";

const isWeb = Platform.OS === "web";
const Stack = isWeb ? WebStack : JSStack;

// normalize a route param to a non-empty string
function firstParam(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "undefined" || trimmed === "null") return null;
  return trimmed;
}

// determine the logical parent route for back navigation fallback
function getBackTarget(routeName, params) {
  switch (routeName) {
    case "[id]":
      return "/chats";
    case "info/[id]": {
      const id = firstParam(params?.id);
      return id ? { pathname: "/chats/[id]", params: { id } } : "/chats";
    }
    case "notices/[id]":
    case "assignments/[id]": {
      const id = firstParam(params?.id);
      return id ? { pathname: "/chats/info/[id]", params: { id } } : "/chats";
    }
    case "assignments/submissions/[assignmentId]": {
      const groupId =
        firstParam(params?.groupId) ||
        firstParam(params?.chatId) ||
        firstParam(params?.id);
      return groupId
        ? { pathname: "/chats/assignments/[id]", params: { id: groupId } }
        : "/chats";
    }
    default:
      return "/chats";
  }
}

// clears the one-off notification flags once the screen has finished opening
function clearOpenFlags({ navigation, route }) {
  return {
    transitionEnd: (event) => {
      if (event?.data?.closing) return;
      if (route.params?.skipOpenAnimation || route.params?.slideOpen) {
        navigation.setParams({
          skipOpenAnimation: undefined,
          slideOpen: undefined,
        });
      }
    },
  };
}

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
      screenOptions={({ navigation, route }) => ({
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
        headerBackTitleVisible: false,
        headerBackButtonDisplayMode: "minimal",
        headerLeft: ({ tintColor }) => (
          <Pressable
            onPress={() => {
              if (navigation?.canGoBack?.()) {
                navigation.goBack();
              } else {
                router.replace(getBackTarget(route.name, route.params));
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={8}
            style={{
              width: 40,
              height: 40,
              alignItems: "center",
              justifyContent: "center",
              marginStart: 4,
            }}
          >
            <AppIcon
              name="arrow-back"
              size={24}
              color={tintColor}
              direction={direction}
            />
          </Pressable>
        ),
      })}
    >
      <Stack.Screen
        name="index"
        options={{
          title: "Chats",
          headerTitleAlign: "left",
          headerShadowVisible: false,
          headerLeft: () => null,
          headerBackVisible: false,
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
        options={({ route }) => ({
          title: "",
          ...(route.params?.slideOpen ? { animation: "slide_from_right" } : {}),
          ...(route.params?.skipOpenAnimation ? { animation: "none" } : {}),
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerTintColor: colors.onSurface,
        })}
        listeners={clearOpenFlags}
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

      <Stack.Screen
        name="notices/[id]"
        options={({ route }) => ({
          title: "Notices",
          headerBackTitleVisible: false,
          animation: route.params?.slideOpen ? "slide_from_right" : "none",
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerTintColor: colors.onSurface,
        })}
        listeners={clearOpenFlags}
      />

      <Stack.Screen
        name="assignments/[id]"
        options={({ route }) => ({
          title: "Assignments",
          headerBackTitleVisible: false,
          animation: route.params?.slideOpen ? "slide_from_right" : "none",
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerTintColor: colors.onSurface,
        })}
        listeners={clearOpenFlags}
      />
    </Stack>
  );
}