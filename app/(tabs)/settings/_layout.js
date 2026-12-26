import { Stack } from "expo-router";
import { useTheme } from "react-native-paper";

// settings navigation layout
export default function SettingsLayout() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.background,
        },
        headerTintColor: colors.onSurface,
        headerShadowVisible: false,
        contentStyle: {
          backgroundColor: colors.background,
        },
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: "Settings",
          headerLargeTitle: true,
          headerSearchBarOptions: {
            placeholder: "Search",
            barTintColor: colors.surface,
            tintColor: colors.primary,
            textColor: colors.onSurface,
          },
        }}
      />
      <Stack.Screen name="profile" options={{ title: "Edit profile" }} />
      <Stack.Screen name="change-phone" options={{ title: "Phone number" }} />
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
