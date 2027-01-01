import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import {
  Button,
  HelperText,
  IconButton,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { rememberOtpPassword, requestOtp } from "../../../services/authService";
import { getPasswordError } from "../../../utils/passwordValidation.mjs";

// register password screen
const RegisterPasswordScreen = () => {
  const router = useRouter();
  const { phone, fullName, username, email, profilePicture } =
    useLocalSearchParams();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [confirmationTouched, setConfirmationTouched] = useState(false);
  const [otpError, setOtpError] = useState("");

  const passwordError = getPasswordError(password, passwordTouched);
  const mismatch = confirmationTouched && password !== confirmPassword;

  const handleBack = () => {
    router.back();
  };

  // checks the password before submitting registration
  const handleNext = async () => {
    if (loading) return;
    setPasswordTouched(true);
    setConfirmationTouched(true);
    if (getPasswordError(password, true) || password !== confirmPassword)
      return;
    setOtpError("");

    setLoading(true);

    try {
      await requestOtp(phone, "REGISTRATION");

      rememberOtpPassword(phone, "REGISTRATION", password);
      router.push({
        pathname: "/otp",
        params: {
          phone,
          fullName,
          username,
          email,
          profilePicture,
          purpose: "REGISTRATION",
        },
      });
    } catch (error) {
      setOtpError(error.message || "Unable to send verification code.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[
        styles.screen,
        {
          backgroundColor: colors.background,
        },
      ]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View
        style={[
          styles.container,
          { paddingBottom: Math.max(insets.bottom + 8, 20) },
        ]}
      >
        <View style={styles.header}>
          <IconButton
            icon="arrow-left"
            size={26}
            iconColor={colors.onSurface}
            onPress={handleBack}
            disabled={loading}
          />

          <Text
            variant="titleLarge"
            style={[
              styles.headerTitle,
              {
                color: colors.onSurface,
              },
            ]}
          >
            Create password
          </Text>

          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.content}>
          <Text
            variant="headlineSmall"
            style={[
              styles.title,
              {
                color: colors.onSurface,
              },
            ]}
          >
            Secure your account
          </Text>

          <Text
            variant="bodyMedium"
            style={[
              styles.description,
              {
                color: colors.onSurfaceVariant,
              },
            ]}
          >
            Create a password that you will use to sign in to your account.
          </Text>

          <TextInput
            mode="outlined"
            label="Password"
            placeholder="Enter your password"
            value={password}
            onChangeText={setPassword}
            onBlur={() => {
              if (password.length > 0) setPasswordTouched(true);
            }}
            error={Boolean(passwordError)}
            secureTextEntry={!passwordVisible}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            textContentType="newPassword"
            style={styles.input}
            outlineColor={colors.outline}
            activeOutlineColor={colors.primary}
            right={
              <TextInput.Icon
                icon={passwordVisible ? "eye-off" : "eye"}
                onPress={() => setPasswordVisible(!passwordVisible)}
              />
            }
          />

          <HelperText type={passwordError ? "error" : "info"} visible>
            {passwordError || "Use 8-20 characters."}
          </HelperText>

          <TextInput
            mode="outlined"
            label="Confirm password"
            placeholder="Enter your password again"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            onBlur={() => {
              if (confirmPassword.length > 0) setConfirmationTouched(true);
            }}
            secureTextEntry={!confirmPasswordVisible}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            textContentType="newPassword"
            style={styles.input}
            outlineColor={colors.outline}
            activeOutlineColor={colors.primary}
            error={mismatch}
            right={
              <TextInput.Icon
                icon={confirmPasswordVisible ? "eye-off" : "eye"}
                onPress={() =>
                  setConfirmPasswordVisible(!confirmPasswordVisible)
                }
              />
            }
          />

          <HelperText type="error" visible={mismatch}>
            Passwords do not match.
          </HelperText>
          {!!otpError && (
            <HelperText type="error" visible>
              {otpError}
            </HelperText>
          )}
        </View>

        <View style={styles.bottom}>
          <Button
            mode="contained"
            onPress={handleNext}
            disabled={loading}
            contentStyle={styles.buttonContent}
            style={styles.button}
          >
            {loading ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              "Continue"
            )}
          </Button>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },

  container: {
    flex: 1,
    padding: 20,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    marginBottom: 35,
  },

  headerTitle: {
    fontWeight: "600",
  },

  headerSpacer: {
    width: 48,
  },

  content: {
    flex: 1,
  },

  title: {
    textAlign: "center",
    fontWeight: "600",
    marginBottom: 10,
  },

  description: {
    textAlign: "center",
    lineHeight: 21,
    paddingHorizontal: 10,
    marginBottom: 30,
  },

  input: {
    backgroundColor: "transparent",
    marginBottom: 2,
  },

  bottom: {
    paddingBottom: 5,
  },

  button: {
    borderRadius: 10,
  },

  buttonContent: {
    height: 50,
  },
});

export default RegisterPasswordScreen;
