import { Stack as WebStack, useRouter } from "expo-router";
import { Stack as JSStack } from "expo-router/js-stack";
import { HeaderBackButton, useLocale } from "expo-router/react-navigation";
import { Platform } from "react-native";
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
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.onSurface,
        headerShadowVisible: false,
        headerBackTitleVisible: false,
        ...(isWeb
          ? { contentStyle: { backgroundColor: colors.background } }
          : { cardStyle: { backgroundColor: colors.background } }),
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
        options={{ title: "Profile", headerShown: false }}
      />
      <Stack.Screen name="edit" options={{ title: "Edit info" }} />
      <Stack.Screen name="change-phone" options={{ title: "Phone number" }} />
    </Stack>
  );
}
