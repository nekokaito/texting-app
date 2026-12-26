import { Stack } from "expo-router";
import { useTheme } from "react-native-paper";

// profile navigation layout
export default function ProfileLayout() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.onSurface,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="edit" options={{ title: "Edit info" }} />
      <Stack.Screen name="change-phone" options={{ title: "Phone number" }} />
    </Stack>
  );
}
