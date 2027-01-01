import { Stack as WebStack, useRouter } from "expo-router";
import { Stack as JSStack } from "expo-router/js-stack";
import { useLocale } from "expo-router/react-navigation";
import { Platform, Pressable } from "react-native";
import { useTheme } from "react-native-paper";
import AppIcon from "../../../components/AppIcon";

const isWeb = Platform.OS === "web";
const Stack = isWeb ? WebStack : JSStack;

// settings navigation layout
export default function SettingsLayout() {
  const { colors } = useTheme();
  const { direction } = useLocale();
  const router = useRouter();

  return (
    <Stack
      {...(!isWeb ? { detachInactiveScreens: false } : {})}
      screenOptions={({ navigation }) => ({
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.onSurface,
        headerShadowVisible: false,
        headerBackTitleVisible: false,
        headerBackButtonDisplayMode: "minimal",
        headerBackTitle: "",
        ...(isWeb
          ? { contentStyle: { backgroundColor: colors.background } }
          : { cardStyle: { backgroundColor: colors.background } }),
        headerLeft: ({ tintColor }) => (
          <Pressable
            onPress={() => {
              if (navigation?.canGoBack?.()) {
                navigation.goBack();
              } else {
                router.replace("/settings");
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
          title: "Settings",
          headerLargeTitle: true,
          headerLeft: () => null,
          headerBackVisible: false,
        }}
      />
      <Stack.Screen name="profile" options={{ title: "Edit profile" }} />
      <Stack.Screen name="change-phone" options={{ title: "Phone number" }} />
      <Stack.Screen
        name="change-password"
        options={{ title: "Change password" }}
      />
      <Stack.Screen name="privacy" options={{ title: "Privacy" }} />
      <Stack.Screen
        name="linked-devices"
        options={{ title: "Linked Devices" }}
      />
      <Stack.Screen name="account" options={{ title: "Account" }} />
      <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
      <Stack.Screen
        name="storage-data"
        options={{ title: "Storage and Data" }}
      />
      <Stack.Screen name="help" options={{ title: "Help" }} />
      <Stack.Screen name="tell-a-friend" options={{ title: "Tell a Friend" }} />
      <Stack.Screen name="theme" options={{ title: "Theme" }} />
      <Stack.Screen name="starred" options={{ title: "Starred Messages" }} />
    </Stack>
  );
}
