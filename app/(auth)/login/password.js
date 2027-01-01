import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import {
  Button,
  IconButton,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { rememberOtpPassword, requestOtp } from "../../../services/authService";
import { getPasswordError } from "../../../utils/passwordValidation.mjs";

// password screen
const PasswordScreen = () => {
  const router = useRouter();
  const { phone } = useLocalSearchParams();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [error, setError] = useState("");

  const passwordError = getPasswordError(password, passwordTouched);

  const handleBack = () => {
    router.back();
  };

  // signs in with the entered password and saves the session
  const handleNext = async () => {
    if (loading) return;
    setPasswordTouched(true);
    if (getPasswordError(password, true)) return;

    setError("");
    setLoading(true);

    try {
      await requestOtp(phone, "LOGIN", password);

      rememberOtpPassword(phone, "LOGIN", password);
      router.push({
        pathname: "/otp",
        params: {
          phone,
          purpose: "LOGIN",
        },
      });
    } catch (error) {
      setError(error.message || "Unable to send verification code.");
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
            Password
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
            Enter your password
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
            Enter your password to continue signing in.
          </Text>

          <TextInput
            mode="outlined"
            label="Password"
            placeholder="Enter your password"
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              if (error) {
                setError("");
              }
            }}
            secureTextEntry
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            textContentType="password"
            style={styles.input}
            outlineColor={colors.outline}
            activeOutlineColor={colors.primary}
            onBlur={() => {
              if (password.length > 0) setPasswordTouched(true);
            }}
            onSubmitEditing={handleNext}
            error={Boolean(passwordError || error)}
          />

          {passwordError || error ? (
            <Text
              variant="bodySmall"
              style={[
                styles.error,
                {
                  color: colors.error,
                },
              ]}
            >
              {passwordError || error}
            </Text>
          ) : null}
        </View>

        <View style={styles.bottom}>
          <Button
            mode="contained"
            onPress={handleNext}
            disabled={loading}
            loading={loading}
            contentStyle={styles.buttonContent}
            style={styles.button}
          >
            Continue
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
    fontSize: 16,
  },
  error: {
    marginTop: 8,
    paddingHorizontal: 4,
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

export default PasswordScreen;
