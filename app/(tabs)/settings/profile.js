import { useLocalSearchParams, usePathname, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  Avatar,
  Button,
  List,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import {
  ProfileLoadStatus,
  ProfileSettingsLayout,
} from "../../../components/ProfileSettingsLayout";
import {
  pickProfilePicture,
  uploadProfilePicture,
} from "../../../utils/profilePicture";
import {
  requestProfile,
  useEditableProfile,
} from "../../../utils/profileSettings";

// edit profile screen
export default function EditProfile() {
  const router = useRouter();
  const pathname = usePathname();
  const { field } = useLocalSearchParams();
  const { colors } = useTheme();
  const { profile, error: loadError, retry } = useEditableProfile();
  const [draft, setDraft] = useState({});
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!profile) {
    return (
      <ProfileSettingsLayout centered>
        <ProfileLoadStatus error={loadError} retry={retry} />
      </ProfileSettingsLayout>
    );
  }

  // use the first word for the first name and keep the remaining words together
  const [savedFirstName = "", ...savedLastName] = (profile.fullName || "")
    .trim()
    .split(/\s+/);
  const {
    firstName: firstNameEdit,
    lastName: lastNameEdit,
    ...otherEdits
  } = draft;
  const firstName = firstNameEdit ?? savedFirstName;
  const lastName = lastNameEdit ?? savedLastName.join(" ");
  const email = draft.email ?? profile.email ?? "";
  const username = draft.username ?? profile.username ?? "";
  const bio = draft.bio ?? profile.bio ?? "";
  const nextChange = profile.nextUsernameChange
    ? new Date(profile.nextUsernameChange)
    : null;
  const usernameLocked = Boolean(nextChange);
  const picture = photo?.uri || profile.profilePicture;

  // picks photo
  async function pickPhoto() {
    try {
      const asset = await pickProfilePicture();
      if (asset) {
        setPhoto({ ...asset, uploadedUrl: null });
        setError("");
      }
    } catch {
      setError("Unable to open your photo library.");
    }
  }

  async function save() {
    setError("");
    const nameEdited =
      firstNameEdit !== undefined || lastNameEdit !== undefined;
    if (nameEdited && !firstName.trim()) {
      setError("Enter your first name.");
      return;
    }
    setBusy(true);
    try {
      const changes = { ...otherEdits };
      if (nameEdited) {
        changes.fullName = [firstName.trim(), lastName.trim()]
          .filter(Boolean)
          .join(" ");
      }
      if (photo) {
        changes.profilePicture =
          photo.uploadedUrl || (await uploadProfilePicture(photo));
        setPhoto({ ...photo, uploadedUrl: changes.profilePicture });
      }
      await requestProfile("", "PUT", changes);
      if (router.canGoBack()) router.back();
      else router.replace("/profile");
    } catch (error) {
      setError(error.message);
      retry();
    } finally {
      setBusy(false);
    }
  }

  function update(field, value) {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setError("");
  }

  return (
    <ProfileSettingsLayout>
      <View style={styles.photo}>
        {picture ? (
          <Avatar.Image size={96} source={{ uri: picture }} />
        ) : (
          <Avatar.Icon size={96} icon="account" />
        )}
        <Button icon="camera-outline" disabled={busy} onPress={pickPhoto}>
          Change photo
        </Button>
      </View>
      <TextInput
        mode="outlined"
        label="First name"
        value={firstName}
        onChangeText={(value) => update("firstName", value)}
        disabled={busy}
        autoComplete="given-name"
      />
      <TextInput
        mode="outlined"
        label="Last name"
        value={lastName}
        onChangeText={(value) => update("lastName", value)}
        disabled={busy}
        autoComplete="family-name"
      />
      <TextInput
        mode="outlined"
        label="Email"
        value={email}
        onChangeText={(value) => update("email", value)}
        disabled={busy}
        autoComplete="email"
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <View style={styles.username}>
        <TextInput
          mode="outlined"
          label="Username"
          autoFocus={field === "username" && !usernameLocked}
          value={username}
          onChangeText={(value) => update("username", value)}
          editable={!busy && !usernameLocked}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>
          {usernameLocked
            ? `You can change your username again on ${nextChange.toLocaleDateString()} at ${nextChange.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`
            : "After you change your username, you can change it again in 15 days."}
        </Text>
      </View>
      <TextInput
        mode="outlined"
        label="Bio"
        autoFocus={field === "bio"}
        value={bio}
        onChangeText={(value) => update("bio", value)}
        disabled={busy}
        multiline
        maxLength={250}
      />
      <List.Item
        title="Phone number"
        description={profile.phoneNumber}
        left={(props) => <List.Icon {...props} icon="cellphone" />}
        right={(props) => <List.Icon {...props} icon="chevron-right" />}
        onPress={
          busy
            ? undefined
            : () =>
                router.push(
                  pathname.startsWith("/profile")
                    ? "/profile/change-phone"
                    : "/settings/change-phone",
                )
        }
      />
      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.error }}>
          {error}
        </Text>
      ) : null}
      <Button
        mode="contained"
        loading={busy}
        disabled={busy || (!photo && !Object.keys(draft).length)}
        onPress={save}
      >
        Save profile
      </Button>
    </ProfileSettingsLayout>
  );
}

const styles = StyleSheet.create({
  photo: { alignItems: "center", gap: 8, paddingBottom: 8 },
  username: { gap: 8 },
});
