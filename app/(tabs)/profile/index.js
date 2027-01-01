import AnchoredMenu from "../../../components/AnchoredMenu";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import {
  ActivityIndicator,
  Menu,
  Snackbar,
  Text,
  useTheme,
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import AppIcon from "../../../components/AppIcon";
import ProfileAvatar from "../../../components/ProfileAvatar";
import { ProfileLoadStatus } from "../../../components/ProfileSettingsLayout";
import { formatProfileBirthday } from "../../../utils/profileBirthday.mjs";
import {
  pickProfilePicture,
  uploadProfilePicture,
} from "../../../utils/profilePicture";
import {
  requestProfile,
  useEditableProfile,
} from "../../../utils/profileSettings";

// profile detail screen
function ProfileDetail({ label, value, placeholder, actions }) {
  const { colors } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const detail = (
    <>
      <View style={styles.detailText}>
        <Text variant="labelMedium" style={{ color: colors.onSurfaceVariant }}>
          {label}
        </Text>
        <Text
          variant="titleMedium"
          style={{ color: value ? colors.onSurface : colors.onSurfaceVariant }}
        >
          {value || placeholder}
        </Text>
      </View>
      {actions && (
        <AppIcon
          name="chevron-down"
          size={16}
          color={colors.onSurfaceVariant}
        />
      )}
    </>
  );

  if (!actions) return <View style={styles.detail}>{detail}</View>;

  return (
    <AnchoredMenu
      visible={menuOpen}
      onDismiss={() => setMenuOpen(false)}
      anchor={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${value || placeholder}`}
          accessibilityState={{ expanded: menuOpen }}
          onPress={() => setMenuOpen(true)}
          style={({ pressed }) => [
            styles.detail,
            pressed && { backgroundColor: colors.surfaceVariant },
          ]}
        >
          {detail}
        </Pressable>
      }
    >
      {actions.map(({ title, onPress }) => (
        <Menu.Item
          key={title}
          title={title}
          onPress={() => {
            setMenuOpen(false);
            onPress();
          }}
        />
      ))}
    </AnchoredMenu>
  );
}

// my profile screen
export default function MyProfile() {
  const router = useRouter();
  const { colors } = useTheme();
  const { profile, error, retry } = useEditableProfile();
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [notice, setNotice] = useState("");

  // save through the same picker and upload flow used by the editor
  async function setPhoto() {
    setSavingPhoto(true);
    try {
      const asset = await pickProfilePicture();
      if (!asset) return;
      const profilePicture = await uploadProfilePicture(asset);
      await requestProfile("", "PUT", { profilePicture });
      retry();
      setNotice("Profile photo updated");
    } catch (failure) {
      setNotice(failure.message || "Unable to update your profile photo.");
    } finally {
      setSavingPhoto(false);
    }
  }

  // copies the selected profile value
  async function copy(value, label) {
    try {
      const copied = await Clipboard.setStringAsync(value);
      setNotice(copied ? `${label} copied` : "Unable to copy");
    } catch {
      setNotice("Unable to copy");
    }
  }

  const edit = () => router.push("/profile/edit");
  const editField = (field) =>
    router.push({ pathname: "/profile/edit", params: { field } });
  const displayName = profile?.fullName || profile?.username || "";
  const initials = displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
  const birthday = formatProfileBirthday(profile?.birthday);
  const username = profile?.username ? `@${profile.username}` : "";

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}>
        {profile ? (
          <>
            <View style={[styles.hero, { backgroundColor: colors.surface }]}>
              <ProfileAvatar
                picture={profile.profilePicture}
                initials={initials}
                size={112}
              />
              <Text variant="headlineSmall" style={styles.name}>
                {displayName}
              </Text>
            </View>
            <View style={styles.actions}>
              {[
                {
                  label: "Set Photo",
                  icon: "camera-outline",
                  onPress: setPhoto,
                  busy: savingPhoto,
                },
                { label: "Edit Info", icon: "pencil-outline", onPress: edit },
                {
                  label: "Settings",
                  icon: "cog-outline",
                  onPress: () => router.navigate("/settings"),
                },
              ].map(({ label, icon, onPress, busy }) => (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityState={{
                    disabled: Boolean(busy),
                    busy: Boolean(busy),
                  }}
                  disabled={busy}
                  onPress={onPress}
                  style={({ pressed }) => [
                    styles.action,
                    {
                      backgroundColor: pressed
                        ? colors.surfaceVariant
                        : colors.surface,
                      borderColor: colors.outlineVariant,
                    },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator size={22} color={colors.primary} />
                  ) : (
                    <AppIcon name={icon} size={22} color={colors.primary} />
                  )}
                  <Text variant="labelMedium" style={styles.actionLabel}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View
              style={[
                styles.details,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.outlineVariant,
                },
              ]}
            >
              <ProfileDetail
                label="Mobile"
                value={profile.phoneNumber}
                placeholder="Add phone number"
                actions={[
                  ...(profile.phoneNumber
                    ? [
                        {
                          title: "Copy number",
                          onPress: () => copy(profile.phoneNumber, "Number"),
                        },
                      ]
                    : []),
                  {
                    title: "Replace number",
                    onPress: () => router.push("/profile/change-phone"),
                  },
                ]}
              />
              <ProfileDetail
                label="Bio"
                value={profile.bio}
                placeholder="Add a bio"
                actions={[
                  ...(profile.bio
                    ? [
                        {
                          title: "Copy bio",
                          onPress: () => copy(profile.bio, "Bio"),
                        },
                      ]
                    : []),
                  { title: "Edit bio", onPress: () => editField("bio") },
                ]}
              />
              <ProfileDetail
                label="Username"
                value={username}
                placeholder="Add a username"
                actions={[
                  ...(username
                    ? [
                        {
                          title: "Copy username",
                          onPress: () => copy(username, "Username"),
                        },
                      ]
                    : []),
                  {
                    title: "Edit username",
                    onPress: () => editField("username"),
                  },
                ]}
              />
              {birthday ? (
                <ProfileDetail label="Birthday" value={birthday} />
              ) : null}
            </View>
          </>
        ) : (
          <View style={styles.loading}>
            <ProfileLoadStatus error={error} retry={retry} />
          </View>
        )}
      </ScrollView>
      <Snackbar
        visible={Boolean(notice)}
        onDismiss={() => setNotice("")}
        duration={2400}
      >
        {notice}
      </Snackbar>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    flexGrow: 1,
    padding: 18,
    gap: 14,
  },
  hero: {
    alignItems: "center",
    borderRadius: 24,
    padding: 22,
    gap: 13,
  },
  name: { textAlign: "center", fontWeight: "700" },
  actions: { flexDirection: "row", gap: 8 },
  action: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 70,
    borderRadius: 16,
    borderWidth: 1,
    padding: 8,
    gap: 6,
  },
  actionLabel: { textAlign: "center" },
  details: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
    paddingVertical: 4,
  },
  detail: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    minHeight: 66,
  },
  detailText: { flex: 1, gap: 3 },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 28,
  },
});
