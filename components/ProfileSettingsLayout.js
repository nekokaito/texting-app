import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
} from "react-native";
import { ActivityIndicator, Button, Text, useTheme } from "react-native-paper";

// profile settings layout component
export function ProfileSettingsLayout({ children, centered = false }) {
  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, centered && styles.centered]}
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
