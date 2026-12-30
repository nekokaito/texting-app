import { Stack as WebStack, useRouter } from "expo-router";
import { Stack as JSStack } from "expo-router/js-stack";
import { useLocale } from "expo-router/react-navigation";
import { Platform, Pressable } from "react-native";
import { useTheme } from "react-native-paper";
import AppIcon from "../../../components/AppIcon";

const isWeb = Platform.OS === "web";
const Stack = isWeb ? WebStack : JSStack;

// profile navigation layout
export default function ProfileLayout() {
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
                router.replace("/profile");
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
          title: "Profile",
          headerShown: false,
          headerLeft: () => null,
          headerBackVisible: false,
        }}
      />
      <Stack.Screen name="edit" options={{ title: "Edit info" }} />
      <Stack.Screen name="change-phone" options={{ title: "Phone number" }} />
    </Stack>
  );
}
