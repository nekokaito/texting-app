import { HeaderHeightContext } from "@react-navigation/elements";
import { useContext } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
} from "react-native";
import { ActivityIndicator, Button, Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// profile settings layout component
export function ProfileSettingsLayout({ children, centered = false }) {
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const insets = useSafeAreaInsets();
  // headerHeight already includes the top safe area inset on iOS
  const keyboardVerticalOffset =
    Platform.OS === "ios" ? headerHeight || insets.top : 0;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 24 + insets.bottom },
          centered && styles.centered,
        ]}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// profile load status component
export function ProfileLoadStatus({ error, retry }) {
  const { colors } = useTheme();
  if (!error) return <ActivityIndicator accessibilityLabel="Loading profile" />;
  return (
    <>
      <Text style={{ color: colors.error }} accessibilityRole="alert">
        {error}
      </Text>
      <Button onPress={retry}>Retry</Button>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    padding: 24,
    gap: 16,
  },
  centered: { justifyContent: "center" },
});
