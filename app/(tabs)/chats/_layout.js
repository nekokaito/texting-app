import { Ionicons } from "@expo/vector-icons";
import { Link } from "expo-router";
import { Stack } from "expo-router/js-stack";
import { useEffect } from "react";
import { TouchableOpacity, View, useColorScheme } from "react-native";
import { MD3DarkTheme, MD3LightTheme, PaperProvider } from "react-native-paper";

import { connectSocket } from "../../../services/socket";

export default function ChatsLayout() {
  const colorScheme = useColorScheme();

  const isDark = colorScheme === "dark";
  const theme = isDark ? MD3DarkTheme : MD3LightTheme;
  const { colors } = theme;

  useEffect(() => {
    connectSocket();
  }, []);

  return (
    <PaperProvider theme={theme}>
      <Stack
        detachInactiveScreens={false}
        screenOptions={{
          cardStyle: {
            backgroundColor: colors.background,
          },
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
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 24,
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
            headerSearchBarOptions: {
              placeholder: "Search chats...",
              textColor: colors.onSurface,
              hintTextColor: colors.onSurfaceVariant,
              headerIconColor: colors.primary,
              barTintColor: colors.surfaceVariant,
            },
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
    </PaperProvider>
  );
}