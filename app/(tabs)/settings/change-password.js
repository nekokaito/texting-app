import { HeaderHeightContext } from "@react-navigation/elements";
import { useContext, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import {
  Avatar,
  Button,
  HelperText,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getPasswordError } from "../../../utils/passwordValidation.mjs";
import { requestProfile } from "../../../utils/profileSettings";

// change password screen
export default function ChangePasswordScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const keyboardVerticalOffset =
    Platform.OS === "ios" ? headerHeight || insets.top : 0;

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [currentVisible, setCurrentVisible] = useState(false);
  const [newVisible, setNewVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);

  const [currentTouched, setCurrentTouched] = useState(false);
  const [newTouched, setNewTouched] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const currentError =
    currentTouched && !currentPassword ? "Enter your current password." : "";
  const lengthError = getPasswordError(newPassword, newTouched);
  const reuseError =
    newTouched &&
    !lengthError &&
    currentPassword &&
    newPassword === currentPassword
      ? "New password must be different from your current password."
      : "";
  const newPasswordError = lengthError || reuseError;
  const confirmError =
    confirmTouched && newPassword !== confirmPassword
      ? "Passwords do not match."
      : "";

  async function handleSubmit() {
    if (busy) return;
    setCurrentTouched(true);
    setNewTouched(true);
    setConfirmTouched(true);
    setError("");
    setNotice("");

    if (
      !currentPassword ||
      getPasswordError(newPassword, true) ||
      newPassword === currentPassword ||
      newPassword !== confirmPassword
    ) {
      return;
    }

    setBusy(true);
    try {
      await requestProfile("/password", "POST", {
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setCurrentTouched(false);
      setNewTouched(false);
      setConfirmTouched(false);
      setNotice("Password updated successfully.");
    } catch (err) {
      setError(err?.message || "Unable to change your password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      <View
        style={[
          styles.container,
          { paddingBottom: Math.max(insets.bottom + 8, 20) },
        ]}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        >
          <View style={styles.heading}>
            <Avatar.Icon
              size={72}
              icon="lock-reset"
              style={{ backgroundColor: colors.primaryContainer }}
              color={colors.onPrimaryContainer}
            />
            <Text variant="headlineSmall">Change your password</Text>
            <Text
              variant="bodyMedium"
              style={{ color: colors.onSurfaceVariant, textAlign: "center" }}
            >
              Enter your current password and choose a new 8–20 character
              password.
            </Text>
          </View>

          <TextInput
            mode="outlined"
            label="Current password"
            placeholder="Enter your current password"
            value={currentPassword}
            onChangeText={(value) => {
              setCurrentPassword(value);
              if (error) setError("");
              if (notice) setNotice("");
            }}
            onBlur={() => setCurrentTouched(true)}
            error={Boolean(currentError)}
            secureTextEntry={!currentVisible}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            textContentType="password"
            disabled={busy}
            style={styles.input}
            outlineColor={colors.outline}
            activeOutlineColor={colors.primary}
            right={
              <TextInput.Icon
                icon={currentVisible ? "eye-off" : "eye"}
                onPress={() => setCurrentVisible((prev) => !prev)}
                disabled={busy}
              />
            }
          />
          <HelperText type="error" visible={Boolean(currentError)}>
            {currentError}
          </HelperText>

          <TextInput
            mode="outlined"
            label="New password"
            placeholder="Enter your new password"
            value={newPassword}
            onChangeText={(value) => {
              setNewPassword(value);
              if (error) setError("");
              if (notice) setNotice("");
            }}
            onBlur={() => {
              if (newPassword.length > 0) setNewTouched(true);
            }}
            error={Boolean(newPasswordError)}
            secureTextEntry={!newVisible}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            textContentType="newPassword"
            disabled={busy}
            style={styles.input}
            outlineColor={colors.outline}
            activeOutlineColor={colors.primary}
            right={
              <TextInput.Icon
                icon={newVisible ? "eye-off" : "eye"}
                onPress={() => setNewVisible((prev) => !prev)}
                disabled={busy}
              />
            }
          />
          <HelperText type={newPasswordError ? "error" : "info"} visible>
            {newPasswordError || "Use 8-20 characters."}
          </HelperText>

          <TextInput
            mode="outlined"
            label="Confirm new password"
            placeholder="Enter your new password again"
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              if (error) setError("");
              if (notice) setNotice("");
            }}
            onBlur={() => {
              if (confirmPassword.length > 0) setConfirmTouched(true);
            }}
            error={Boolean(confirmError)}
            secureTextEntry={!confirmVisible}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            textContentType="newPassword"
            disabled={busy}
            style={styles.input}
            outlineColor={colors.outline}
            activeOutlineColor={colors.primary}
            right={
              <TextInput.Icon
                icon={confirmVisible ? "eye-off" : "eye"}
                onPress={() => setConfirmVisible((prev) => !prev)}
                disabled={busy}
              />
            }
          />
          <HelperText type="error" visible={Boolean(confirmError)}>
            {confirmError}
          </HelperText>

          {error ? (
            <Text
              accessibilityRole="alert"
              style={[styles.feedback, { color: colors.error }]}
            >
              {error}
            </Text>
          ) : null}

          {notice ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.feedback, { color: colors.primary }]}
            >
              {notice}
            </Text>
          ) : null}
        </ScrollView>

        <View style={styles.bottom}>
          <Button
            mode="contained"
            loading={busy}
            disabled={busy}
            onPress={handleSubmit}
            contentStyle={styles.buttonContent}
            style={styles.button}
          >
            Change password
          </Button>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: {
    flex: 1,
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 16,
  },
  heading: {
    alignItems: "center",
    gap: 10,
    paddingBottom: 20,
  },
  input: {
    backgroundColor: "transparent",
    marginBottom: 2,
  },
  feedback: {
    marginTop: 4,
    textAlign: "center",
  },
  bottom: {
    paddingTop: 8,
  },
  button: {
    borderRadius: 10,
  },
  buttonContent: {
    height: 50,
  },
});
