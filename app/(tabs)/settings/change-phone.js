import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  Avatar,
  Button,
  Dialog,
  Portal,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import {
  ProfileLoadStatus,
  ProfileSettingsLayout,
} from "../../../components/ProfileSettingsLayout";
import { normalizeProfilePhone } from "../../../utils/profilePhone.mjs";
import {
  requestProfile,
  useEditableProfile,
} from "../../../utils/profileSettings";

// change phone screen
export default function ChangePhone() {
  const router = useRouter();
  const { colors } = useTheme();
  const { profile, error: loadError, retry } = useEditableProfile();
  const [step, setStep] = useState("intro");
  const [confirm, setConfirm] = useState(false);
  const [number, setNumber] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const phoneNumber = normalizeProfilePhone(number);

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace("/profile");
  }

  async function submit(action) {
    setError("");
    setNotice("");
    if (!phoneNumber || phoneNumber === profile.phoneNumber) {
      setError("Enter a different Bangladeshi mobile number.");
      return;
    }
    setBusy(true);
    try {
      const body =
        action === "verify" ? { phoneNumber, otp: code } : { phoneNumber };
      await requestProfile(`/phone/${action}`, "POST", body);
      if (action === "verify") {
        setCode("");
        setStep("done");
      } else {
        setCode("");
        setStep("code");
        setNotice("Code sent. You can request another after one minute.");
      }
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (!profile) {
    return (
      <ProfileSettingsLayout centered>
        <ProfileLoadStatus error={loadError} retry={retry} />
      </ProfileSettingsLayout>
    );
  }

  return (
    <ProfileSettingsLayout centered>
      <View style={styles.heading}>
        <Avatar.Icon
          size={72}
          icon={step === "done" ? "check" : "cellphone-key"}
          style={{ backgroundColor: colors.primaryContainer }}
          color={colors.onPrimaryContainer}
        />
        <Text variant="headlineSmall">
          {
            {
              intro: "Change your number",
              number: "New number",
              code: "Verify your number",
              done: "Phone number updated",
            }[step]
          }
        </Text>
        <Text
          variant="bodyMedium"
          style={{ color: colors.onSurfaceVariant, textAlign: "center" }}
        >
          {
            {
              intro:
                "Your chats, media, and contacts stay with your account when you switch numbers.",
              number: "We’ll text a six-digit code to your new number.",
              code: `Enter the six-digit code sent to ${phoneNumber}.`,
              done: `${phoneNumber} is now linked to your account.`,
            }[step]
          }
        </Text>
      </View>
      {step === "intro" && (
        <>
          <Button mode="contained" onPress={() => setConfirm(true)}>
            Change number
          </Button>
          <Button onPress={leave}>Keep {profile.phoneNumber}</Button>
        </>
      )}
      {step === "number" && (
        <TextInput
          mode="outlined"
          label="New phone number"
          placeholder="01XXXXXXXXX"
          keyboardType="phone-pad"
          autoComplete="tel"
          value={number}
          onChangeText={setNumber}
          disabled={busy}
        />
      )}
      {step === "code" && (
        <TextInput
          mode="outlined"
          label="Verification code"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          value={code}
          onChangeText={(value) =>
            setCode(value.replace(/\D/g, "").slice(0, 6))
          }
          disabled={busy}
        />
      )}
      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.error }}>
          {error}
        </Text>
      ) : null}
      {notice ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.onSurfaceVariant }}
        >
          {notice}
        </Text>
      ) : null}
      {step === "number" && (
        <Button
          mode="contained"
          loading={busy}
          disabled={busy || !number.trim()}
          onPress={() => submit("send")}
        >
          Send code
        </Button>
      )}
      {step === "code" && (
        <>
          <Button
            mode="contained"
            loading={busy}
            disabled={busy || code.length !== 6}
            onPress={() => submit("verify")}
          >
            Verify and change number
          </Button>
          <Button disabled={busy} onPress={() => submit("send")}>
            Resend code
          </Button>
          <Button
            disabled={busy}
            onPress={() => {
              setStep("number");
              setCode("");
              setError("");
              setNotice("");
            }}
          >
            Edit number
          </Button>
        </>
      )}
      {step === "done" && (
        <Button mode="contained" onPress={leave}>
          Done
        </Button>
      )}
      <Portal>
        <Dialog visible={confirm} onDismiss={() => setConfirm(false)}>
          <Dialog.Title>Change number?</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodyMedium">
              People can see your new number if it’s in their synced address
              book or your phone number privacy settings allow it. You can
              change visibility in Settings under Privacy.
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirm(false)}>Cancel</Button>
            <Button
              onPress={() => {
                setConfirm(false);
                setStep("number");
              }}
            >
              Continue
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </ProfileSettingsLayout>
  );
}

const styles = StyleSheet.create({
  heading: { alignItems: "center", gap: 12, paddingBottom: 8 },
});
