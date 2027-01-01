import { disconnectSocket } from "../../../services/socket";
import { fetchWithDatabaseRetry } from "../../../utils/databaseRetry";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";

import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";

import {
  Button,
  Dialog,
  List,
  Portal,
  Text,
  useTheme,
} from "react-native-paper";

import ProfileAvatar from "../../../components/ProfileAvatar";
import { API_URL } from "../../../constants/API";
import { signOut } from "../../../utils/authSession";
import { getItem } from "../../../utils/storage";

// settings screen
export default function SettingsPage() {
  const router = useRouter();
  const { colors } = useTheme();

  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutVisible, setLogoutVisible] = useState(false);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profileError, setProfileError] = useState("");

  // Fetch the authenticated user's profile
  const fetchProfile = useCallback(async () => {
    try {
      setProfileError("");

      const sessionString = await getItem("user_session");

      if (!sessionString) {
        setProfileError("Please log in to view your profile.");
        return;
      }

      let session;

      try {
        session = JSON.parse(sessionString);
      } catch {
        setProfileError("Your session is invalid. Please log in again.");
        return;
      }

      const token = session?.token;

      if (!token) {
        setProfileError("Authentication token not found. Please log in again.");
        return;
      }

      const response = await fetchWithDatabaseRetry(
        `${API_URL}/api/user/profile`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 401) {
          setProfileError("Your session has expired. Please log in again.");
        } else {
          setProfileError(data.error || "Failed to load profile.");
        }

        return;
      }

      setProfile(data.user);
    } catch (error) {
      console.error("Fetch Profile Error:", error);
      setProfileError("Unable to connect to the server.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchProfile();
    }, [fetchProfile]),
  );

  // Refresh profile
  const handleRefresh = () => {
    setRefreshing(true);
    fetchProfile();
  };

  // ends the session and returns to sign-in
  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      await signOut();
      disconnectSocket();
      setLogoutVisible(false);
    } catch (error) {
      setLogoutError(error.message);
    } finally {
      setLoggingOut(false);
    }
  };

  const devices = [
    {
      name: "Starred Messages",
      route: "/settings/starred",
      icon: "star-outline",
    },
    {
      name: "Linked Devices",
      route: "/settings/linked-devices",
      icon: "devices",
    },
  ];

  const items = [
    {
      name: "Account",
      route: "/settings/account",
      icon: "account-key-outline",
    },
    {
      name: "Privacy",
      icon: "lock-outline",
      route: "/settings/privacy",
    },
    {
      name: "Notifications",
      route: "/settings/notifications",
      icon: "bell-outline",
    },
    {
      name: "Storage and Data",
      route: "/settings/storage-data",
      icon: "database-outline",
    },
    { name: "Theme", icon: "color-palette-outline", route: "/settings/theme" },
  ];

  const support = [
    {
      name: "Help",
      route: "/settings/help",
      icon: "help-circle-outline",
    },
    {
      name: "Tell a Friend",
      route: "/settings/tell-a-friend",
      icon: "heart-outline",
    },
  ];

  // Render a React Native Paper settings item
  const renderItem = (item) => (
    <List.Item
      key={item.name}
      title={item.name}
      titleStyle={{
        fontSize: 17,
        color: colors.onSurface,
      }}
      onPress={item.route ? () => router.push(item.route) : undefined}
      left={() => (
        <List.Icon
          icon={item.icon}
          color={colors.primary}
          style={styles.settingIcon}
        />
      )}
      right={() => (
        <List.Icon icon="chevron-right" color={colors.onSurfaceVariant} />
      )}
      style={styles.listItem}
    />
  );

  // Render a Paper section
  const renderSection = (data) => (
    <List.Section
      key={data[0]?.name}
      style={[
        styles.section,
        {
          backgroundColor: colors.surface,
        },
      ]}
    >
      {data.map((item, index) => (
        <View key={item.name}>
          {renderItem(item)}

          {index !== data.length - 1 && (
            <View
              style={[
                styles.separator,
                {
                  backgroundColor: colors.outlineVariant,
                },
              ]}
            />
          )}
        </View>
      ))}
    </List.Section>
  );

  return (
    <>
      <View
        style={[
          styles.container,
          {
            backgroundColor: colors.background,
          },
        ]}
      >
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        >
          {/* Profile Section */}
          <TouchableOpacity
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="View profile"
            onPress={() => router.navigate("/profile")}
            style={[
              styles.profileContainer,
              {
                backgroundColor: colors.surface,
              },
            ]}
          >
            {loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={colors.primary} />

                <Text
                  style={[
                    styles.loadingText,
                    {
                      color: colors.onSurfaceVariant,
                    },
                  ]}
                >
                  Loading profile...
                </Text>
              </View>
            ) : profile ? (
              <View style={styles.profileContent}>
                <ProfileAvatar picture={profile.profilePicture} />

                <View style={styles.profileInfo}>
                  <Text
                    variant="titleMedium"
                    numberOfLines={1}
                    style={[
                      styles.fullName,
                      {
                        color: colors.onSurface,
                      },
                    ]}
                  >
                    {profile.fullName || "Texting User"}
                  </Text>

                  <Text
                    variant="bodyMedium"
                    numberOfLines={1}
                    style={{
                      color: colors.onSurfaceVariant,
                    }}
                  >
                    @{profile.username || "username"}
                  </Text>
                </View>

                <List.Icon
                  icon="chevron-right"
                  color={colors.onSurfaceVariant}
                />
              </View>
            ) : (
              <View style={styles.errorContainer}>
                <List.Icon icon="alert-circle-outline" color={colors.error} />

                <Text
                  style={[
                    styles.errorText,
                    {
                      color: colors.onSurface,
                    },
                  ]}
                >
                  {profileError || "Unable to load profile."}
                </Text>

                <Button onPress={fetchProfile}>Retry</Button>
              </View>
            )}
          </TouchableOpacity>

          {/* Devices */}
          {renderSection(devices)}

          {/* Settings */}
          {renderSection(items)}

          {/* Support */}
          {renderSection(support)}

          {/* Media Testing Buttons
          <Button
            mode="contained"
            style={styles.mediaButton}
            onPress={() => router.push("/media-document-test")}
          >
            Upload document test
          </Button>

          <Button
            mode="contained"
            style={styles.mediaButton}
            onPress={() => router.push("/media-test")}
          >
            Upload photo/video test
          </Button> */}

          {/* Logout */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => {
              setLogoutError("");
              setLogoutVisible(true);
            }}
          >
            <Text
              style={[
                styles.logoutText,
                {
                  color: colors.primary,
                },
              ]}
            >
              Log Out
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Logout Confirmation Dialog */}
      <Portal>
        <Dialog
          visible={logoutVisible}
          onDismiss={loggingOut ? undefined : () => setLogoutVisible(false)}
        >
          <Dialog.Title>Log out?</Dialog.Title>

          <Dialog.Content>
            <Text variant="bodyMedium">
              Are you sure you want to log out of your account?
            </Text>
            {logoutError ? (
              <Text accessibilityRole="alert" style={{ color: colors.error }}>
                {logoutError}
              </Text>
            ) : null}
          </Dialog.Content>

          <Dialog.Actions>
            <Button
              disabled={loggingOut}
              onPress={() => setLogoutVisible(false)}
            >
              Cancel
            </Button>

            <Button
              loading={loggingOut}
              disabled={loggingOut}
              onPress={handleLogout}
            >
              Log Out
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  scrollContent: {
    paddingBottom: 40,
  },

  profileContainer: {
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
    borderRadius: 16,
    padding: 16,
  },

  profileContent: {
    flexDirection: "row",
    alignItems: "center",
  },

  profileInfo: {
    flex: 1,
    marginLeft: 16,
    marginRight: 8,
  },

  fullName: {
    fontWeight: "600",
    marginBottom: 4,
  },

  loadingContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 20,
  },

  loadingText: {
    marginTop: 10,
  },

  errorContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
  },

  errorText: {
    textAlign: "center",
    marginTop: 8,
  },

  section: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    borderRadius: 12,
    overflow: "hidden",
  },

  listItem: {
    paddingVertical: 6,
    paddingLeft: 8,
    paddingRight: 4,
  },

  settingIcon: {
    width: 36,
    height: 36,
    marginLeft: 8,
    alignSelf: "center",
  },

  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 68,
  },

  mediaButton: {
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 8,
  },

  logoutText: {
    fontSize: 18,
    textAlign: "center",
    paddingVertical: 14,
  },
});
