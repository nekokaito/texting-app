import { Ionicons } from "@expo/vector-icons";
import { Link, Stack as WebStack } from "expo-router";
import { Stack as JSStack } from "expo-router/js-stack";
import { useEffect } from "react";
import { Platform, TouchableOpacity, View } from "react-native";
import { useTheme } from "react-native-paper";

import { connectSocket } from "../../../services/socket";

const isWeb = Platform.OS === "web";
const Stack = isWeb ? WebStack : JSStack;

export default function ChatsLayout() {
  const { colors } = useTheme();

  useEffect(() => {
    connectSocket();
  }, []);

  return (
    <Stack
      {...(!isWeb ? { detachInactiveScreens: false } : {})}
      screenOptions={
        isWeb
          ? {
              contentStyle: {
                backgroundColor: colors.background,
              },
            }
          : {
              cardStyle: {
                backgroundColor: colors.background,
              },
            }
      }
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
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 24,
                marginRight: isWeb ? 16 : 0,
              }}
            >
              <TouchableOpacity>
                <Ionicons
                  name="camera-outline"
                  color={colors.primary}
                  size={28}
                />
              </TouchableOpacity>

              <Link href="/contacts" asChild>
                <TouchableOpacity>
                  <Ionicons
                    name="add-circle"
                    color={colors.primary}
                    size={28}
                  />
                </TouchableOpacity>
              </Link>
            </View>
          ),
          ...(!isWeb
            ? {
                headerSearchBarOptions: {
                  placeholder: "Search chats...",
                  textColor: colors.onSurface,
                  hintTextColor: colors.onSurfaceVariant,
                  headerIconColor: colors.primary,
                  barTintColor: colors.surfaceVariant,
                },
              }
            : {}),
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