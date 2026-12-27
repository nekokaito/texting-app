import * as Device from "expo-device";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";

import { useRef, useState } from "react";

import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import {
  CodeField,
  Cursor,
  useBlurOnFulfill,
  useClearByFocusCell,
} from "react-native-confirmation-code-field";

import { useTheme } from "react-native-paper";

import { API_URL } from "../../constants/API";
import { saveSession } from "../../utils/authSession";
import {
  clearOtpPassword,
  readOtpPassword,
  requestOtp,
} from "../../services/authService";

const CELL_COUNT = 6;

// verifies the code sent to the user’s phone
export default function OTP() {
  const { phone, purpose, fullName, username, email, profilePicture } =
    useLocalSearchParams();

  const { colors } = useTheme();

  const cleanPhoneNumber =
    typeof phone === "string" ? phone.replace(/\s/g, "") : "";

  const otpPurpose =
    purpose === "LOGIN" || purpose === "REGISTRATION" ? purpose : null;

  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);
  const password = readOtpPassword(phone, otpPurpose);

  const ref = useBlurOnFulfill({
    value: code,
    cellCount: CELL_COUNT,
  });

  const [props, getCellOnLayoutHandler] = useClearByFocusCell({
    value: code,
    setValue: setCode,
  });

  // verifies the code and continues the sign-in or registration flow
  const verifyCode = async (enteredCode) => {
    if (
      pending.current ||
      !password ||
      !cleanPhoneNumber ||
      !otpPurpose ||
      enteredCode.length !== CELL_COUNT
    ) {
      return;
    }

    pending.current = true;
    setLoading(true);

    try {
      const deviceName = [Device.modelName, Device.osName, Device.osVersion]
        .filter(Boolean)
        .join(" ");
      let response;

      if (otpPurpose === "REGISTRATION") {
        response = await fetch(`${API_URL}/api/auth/register`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            phoneNumber: cleanPhoneNumber,
            fullName,
            username,
            email,
            profilePicture: profilePicture || null,
            password,
            otp: enteredCode,
            deviceName,
          }),
        });
      } else {
        response = await fetch(`${API_URL}/api/auth/login`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            identifier: cleanPhoneNumber,
            deviceName,
            password,
            otp: enteredCode,
          }),
        });
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || data.error || "Invalid or expired verification code",
        );
      }

      await saveSession({ token: data.token, user: data.user || null });
      clearOtpPassword();
    } catch (error) {
      console.log("OTP verification error:", error);

      setCode("");

      Alert.alert(
        "Verification Failed",
        error.message || "The verification code is incorrect or expired.",
      );
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };

  // requests a fresh code for the same phone number
  const resendCode = async () => {
    if (pending.current || !cleanPhoneNumber || !otpPurpose) {
      return;
    }

    pending.current = true;
    setLoading(true);

    try {
      await requestOtp(
        cleanPhoneNumber,
        otpPurpose,
        otpPurpose === "LOGIN" ? password : undefined,
      );

      setCode("");

      Alert.alert("Code Sent", "A new verification code has been generated.");
    } catch (error) {
      console.log("Resend OTP error:", error);

      Alert.alert(
        "Error",
        error.message || "Unable to resend the verification code.",
      );
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };

  if (!password) return <Redirect href="/phone" />;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
        },
      ]}
    >
      <Stack.Screen
        options={{
          title: "Verify Phone",
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerTintColor: colors.onSurface,
        }}
      />

      <Text
        style={[
          styles.title,
          {
            color: colors.onSurface,
          },
        ]}
      >
        Verify your phone number
      </Text>

      <Text
        style={[
          styles.legal,
          {
            color: colors.onSurfaceVariant,
          },
        ]}
      >
        We have sent you an SMS with a code to the number above.
      </Text>

      <Text
        style={[
          styles.legal,
          {
            color: colors.onSurfaceVariant,
          },
        ]}
      >
        Enter the 6-digit verification code to continue.
      </Text>

      <CodeField
        ref={ref}
        {...props}
        value={code}
        onChangeText={(value) => {
          const enteredCode = value.replace(/\D/g, "");
          setCode(enteredCode);
          if (enteredCode.length === CELL_COUNT) verifyCode(enteredCode);
        }}
        cellCount={CELL_COUNT}
        rootStyle={styles.codeFieldRoot}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        editable={!loading}
        renderCell={({ index, symbol, isFocused }) => (
          <View
            key={index}
            onLayout={getCellOnLayoutHandler(index)}
            style={[
              styles.cellRoot,
              {
                borderBottomColor: colors.outlineVariant,
              },
              isFocused && {
                borderBottomColor: colors.primary,
                borderBottomWidth: 2,
              },
            ]}
          >
            <Text
              style={[
                styles.cellText,
                {
                  color: colors.onSurface,
                },
              ]}
            >
              {symbol || (isFocused ? <Cursor /> : null)}
            </Text>
          </View>
        )}
      />

      <TouchableOpacity
        style={styles.resendButton}
        onPress={resendCode}
        disabled={loading}
        activeOpacity={0.7}
      >
        {loading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Text
            style={[
              styles.resendText,
              {
                color: colors.primary,
              },
            ]}
          >
            Didn&apos;t receive a verification code? Resend
          </Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    padding: 20,
    gap: 20,
  },

  title: {
    fontSize: 24,
    fontWeight: "600",
    marginTop: 50,
  },

  legal: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 21,
  },

  codeFieldRoot: {
    marginTop: 20,
    width: 260,
    marginLeft: "auto",
    marginRight: "auto",
    gap: 4,
  },

  cellRoot: {
    width: 40,
    height: 50,
    justifyContent: "center",
    alignItems: "center",
    borderBottomWidth: 1,
  },

  cellText: {
    fontSize: 32,
    textAlign: "center",
  },

  resendButton: {
    width: "100%",
    alignItems: "center",
    marginTop: 20,
    minHeight: 24,
  },

  resendText: {
    fontSize: 17,
    textAlign: "center",
  },
});
