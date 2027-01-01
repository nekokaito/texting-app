import { useRouter } from "expo-router";
import { Text } from "react-native-paper";
import { SettingsLink } from "../../../components/AppSettingsControls";
import {
  ProfileLoadStatus,
  ProfileSettingsLayout,
} from "../../../components/ProfileSettingsLayout";
import { useEditableProfile } from "../../../utils/profileSettings";

// account settings screen
export default function AccountSettings() {
  const router = useRouter();
  const { profile, error, retry } = useEditableProfile();
  return (
    <ProfileSettingsLayout>
      {profile ? (
        <>
          <Text variant="titleLarge">{profile.fullName}</Text>
          <Text>@{profile.username}</Text>
          {profile.email ? <Text>{profile.email}</Text> : null}
        </>
      ) : (
        <ProfileLoadStatus error={error} retry={retry} />
      )}
      <SettingsLink
        title="Edit profile"
        onPress={() => router.push("/settings/profile")}
      />
      <SettingsLink
        title="Change phone number"
        description={profile?.phoneNumber}
        onPress={() => router.push("/settings/change-phone")}
      />
      <SettingsLink
        title="Change password"
        onPress={() => router.push("/settings/change-password")}
      />
      <SettingsLink
        title="Privacy"
        onPress={() => router.push("/settings/privacy")}
      />
    </ProfileSettingsLayout>
  );
}
