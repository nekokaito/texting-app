import { fetchWithDatabaseRetry } from "../../../utils/databaseRetry";
import AppIcon from "../../../components/AppIcon";
import * as ContactsModule from "expo-contacts";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  ActivityIndicator,
  Button,
  Searchbar,
  Surface,
  useTheme,
} from "react-native-paper";

import { API_URL } from "../../../constants/API";
import { getItem } from "../../../utils/storage";

// prepares alternate phone formats for contact matching
function getPhoneVariants(phone) {
  if (!phone) return [];

  let cleaned = String(phone)
    .trim()
    .replace(/[^\d+]/g, "");

  if (!cleaned) return [];
  cleaned = cleaned.replace(/^00/, "+");

  const variants = new Set([cleaned]);
  const digitsOnly = cleaned.replace(/\D/g, "");

  if (digitsOnly) {
    variants.add(digitsOnly);
    variants.add(`+${digitsOnly}`);
  }

  if (/^01\d{9}$/.test(digitsOnly)) {
    variants.add(`+88${digitsOnly}`);
    variants.add(`88${digitsOnly}`);
  } else if (/^8801\d{9}$/.test(digitsOnly)) {
    variants.add(`+${digitsOnly}`);
    variants.add(`0${digitsOnly.slice(3)}`);
  }

  return Array.from(variants);
}

// reads contacts from the phone for member selection
async function readDeviceContacts() {
  const {
    Contact,
    ContactField,
    ContactsSortOrder,
    getContactsAsync,
    Fields,
    SortTypes,
  } = ContactsModule;

  if (Contact && typeof Contact.getAllDetails === "function") {
    return await Contact.getAllDetails(
      [ContactField.FULL_NAME, ContactField.PHONES],
      { sortOrder: ContactsSortOrder.GivenName },
    );
  }

  if (typeof getContactsAsync === "function") {
    const res = await getContactsAsync({
      fields: [Fields.Name, Fields.PhoneNumbers],
      sort: SortTypes.FirstName,
    });
    return res?.data || [];
  }

  return [];
}

// add members screen
export default function AddMembersScreen() {
  const { chatId } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const { colors } = theme;

  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchRegisteredContacts();
  }, [chatId]);

  // fetches registered contacts
  async function fetchRegisteredContacts() {
    try {
      setLoading(true);
      setError(null);

      const storedSession = await getItem("user_session");
      if (!storedSession) {
        setError("Session expired. Please sign in again.");
        setLoading(false);
        return;
      }

      const session = JSON.parse(storedSession);
      const token = session.token || session.accessToken || session.jwt;
      const currentUserId =
        session.user?.USER_ID ||
        session.user?.userId ||
        session.userId ||
        session.USER_ID;

      // 1. Sync device contacts first if permission is granted
      const phoneNameMap = new Map();
      try {
        const { status } = await ContactsModule.requestPermissionsAsync();
        if (status === "granted") {
          const phoneContacts = await readDeviceContacts();
          const syncPayload = [];

          phoneContacts.forEach((c) => {
            const rawPhones = c.phones || c.phoneNumbers || [];
            const displayName =
              c.fullName ||
              c.name ||
              [c.firstName, c.lastName].filter(Boolean).join(" ") ||
              "Unknown";

            rawPhones.forEach((p) => {
              const num = (p?.number || "").trim();
              if (!num) return;

              if (displayName && displayName !== "Unknown") {
                getPhoneVariants(num).forEach((v) =>
                  phoneNameMap.set(v, displayName),
                );
              }

              syncPayload.push({
                phoneNumber: num,
                savedName: displayName,
              });
            });
          });

          if (syncPayload.length > 0) {
            await fetch(`${API_URL}/api/contacts/sync`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ phoneNumbers: syncPayload }),
            }).catch(() => {});
          }
        }
      } catch {
        // Ignore device contact errors on restricted platforms
      }

      // 2. Fetch existing group members to exclude them
      let existingMemberIds = new Set();
      if (chatId) {
        try {
          const membersRes = await fetchWithDatabaseRetry(
            `${API_URL}/api/chats/${chatId}/members`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
            },
          );
          const membersData = await membersRes.json();
          if (membersRes.ok) {
            const memberList = membersData?.members || membersData || [];
            memberList.forEach((m) => {
              const id = m.USER_ID || m.userId || m.id;
              if (id) existingMemberIds.add(String(id));
            });
          }
        } catch (e) {
          console.warn("Could not fetch existing group members:", e);
        }
      }

      // 3. Fetch ONLY the user's registered contacts (never all registered users)
      const response = await fetchWithDatabaseRetry(`${API_URL}/api/contacts`, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.error || "Failed to fetch contacts.");
      }

      const rawContacts = data?.contacts || [];
      const seenIds = new Set();
      const availableContacts = [];

      for (const item of rawContacts) {
        const uId = String(
          item.CONTACT_USER_ID ?? item.USER_ID ?? item.userId ?? item.id ?? "",
        );
        if (!uId) continue;

        const isSelf = currentUserId && String(currentUserId) === uId;
        const isAlreadyMember = existingMemberIds.has(uId);
        if (isSelf || isAlreadyMember || seenIds.has(uId)) continue;

        seenIds.add(uId);

        let deviceSavedName = null;
        for (const v of getPhoneVariants(
          item.PHONE_NUMBER || item.phoneNumber,
        )) {
          if (phoneNameMap.has(v)) {
            deviceSavedName = phoneNameMap.get(v);
            break;
          }
        }

        availableContacts.push({
          ...item,
          resolvedUserId: uId,
          displayName:
            deviceSavedName ||
            item.SAVED_NAME ||
            item.savedName ||
            item.FULL_NAME ||
            item.fullName ||
            item.USERNAME ||
            item.username ||
            "User",
        });
      }

      setUsers(availableContacts);
    } catch (err) {
      console.error("Fetch Contacts Error:", err);
      setError(err.message || "Failed to load contacts.");
    } finally {
      setLoading(false);
    }
  }

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const name = (u.displayName || "").toLowerCase();
      const username = (u.USERNAME || u.username || "").toLowerCase();
      const phone = (u.PHONE_NUMBER || u.phoneNumber || "").toLowerCase();
      return name.includes(q) || username.includes(q) || phone.includes(q);
    });
  }, [users, search]);

  // toggles user selection
  function toggleUserSelection(userId) {
    const normalizedId = String(userId);
    if (selectedUserIds.includes(normalizedId)) {
      setSelectedUserIds(selectedUserIds.filter((id) => id !== normalizedId));
    } else {
      setSelectedUserIds([...selectedUserIds, normalizedId]);
    }
  }

  // adds members
  async function handleAddMembers() {
    if (selectedUserIds.length === 0) {
      Alert.alert("Notice", "Please select at least one contact to add.");
      return;
    }

    try {
      setSubmitting(true);

      const storedSession = await getItem("user_session");
      const session = JSON.parse(storedSession || "{}");
      const token = session.token || session.accessToken || session.jwt;

      const response = await fetch(`${API_URL}/api/chats/${chatId}/members`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          memberIds: selectedUserIds,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.error || "Failed to add members.");
      }

      Alert.alert("Success", "Members added successfully!", [
        {
          text: "OK",
          onPress: () => router.back(),
        },
      ]);
    } catch (err) {
      console.error("Add Members Error:", err);
      Alert.alert("Error", err.message || "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <>
        <Stack.Screen
          options={{
            title: "Add Members",
            headerBackTitleVisible: false,
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.onBackground,
          }}
        />
        <View style={[styles.center, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: "Add Members",
          headerBackTitleVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onBackground,
        }}
      />

      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {error ? (
          <View style={styles.center}>
            <AppIcon
              name="alert-circle-outline"
              size={48}
              color={colors.error}
            />
            <Text style={[styles.errorText, { color: colors.error }]}>
              {error}
            </Text>
            <Button
              mode="contained"
              onPress={fetchRegisteredContacts}
              style={{ marginTop: 16 }}
            >
              Retry
            </Button>
          </View>
        ) : users.length === 0 ? (
          <View style={styles.center}>
            <AppIcon
              name="people-outline"
              size={48}
              color={colors.onSurfaceVariant}
            />
            <Text
              style={[styles.emptyText, { color: colors.onSurfaceVariant }]}
            >
              No saved contacts available to add.
            </Text>
          </View>
        ) : (
          <>
            <Searchbar
              icon="magnify"
              clearIcon="close"
              value={search}
              onChangeText={setSearch}
              placeholder="Search contacts"
              mode="bar"
              elevation={0}
              style={[
                styles.searchBar,
                { backgroundColor: colors.surfaceVariant },
              ]}
              inputStyle={styles.searchInput}
              iconColor={colors.onSurfaceVariant}
              placeholderTextColor={colors.onSurfaceVariant}
            />

            <FlatList
              data={filteredUsers}
              keyExtractor={(item) => item.resolvedUserId}
              ListEmptyComponent={
                <View style={styles.emptySearchContainer}>
                  <Text
                    style={[
                      styles.emptyText,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    No matching contacts found.
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const userId = item.resolvedUserId;
                const isSelected = selectedUserIds.includes(userId);
                const fullName = item.displayName;
                const username = item.USERNAME || item.username;
                const phone = item.PHONE_NUMBER || item.phoneNumber;
                const profilePic = item.PROFILE_PICTURE || item.profilePicture;

                return (
                  <Pressable
                    style={[
                      styles.userRow,
                      { borderBottomColor: colors.outlineVariant },
                    ]}
                    onPress={() => toggleUserSelection(userId)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                  >
                    {profilePic ? (
                      <Image
                        source={{ uri: profilePic }}
                        style={styles.avatarImage}
                      />
                    ) : (
                      <View
                        style={[
                          styles.avatarPlaceholder,
                          { backgroundColor: colors.surfaceVariant },
                        ]}
                      >
                        <AppIcon
                          name="person"
                          size={22}
                          color={colors.onSurfaceVariant}
                        />
                      </View>
                    )}

                    <View style={styles.userInfo}>
                      <Text
                        style={[styles.userName, { color: colors.onSurface }]}
                      >
                        {fullName}
                      </Text>
                      {(username || phone) && (
                        <Text
                          style={{
                            color: colors.onSurfaceVariant,
                            fontSize: 13,
                          }}
                        >
                          {username
                            ? `@${username}${phone ? ` • ${phone}` : ""}`
                            : phone}
                        </Text>
                      )}
                    </View>

                    <View style={{ width: 44, alignItems: "center" }}>
                      <AppIcon
                        name={
                          isSelected
                            ? "checkbox-marked"
                            : "checkbox-blank-outline"
                        }
                        size={24}
                        color={
                          isSelected ? colors.primary : colors.onSurfaceVariant
                        }
                      />
                    </View>
                  </Pressable>
                );
              }}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
            />

            <Surface
              elevation={2}
              style={[styles.bottomBar, { backgroundColor: colors.surface }]}
            >
              <Button
                mode="contained"
                onPress={handleAddMembers}
                loading={submitting}
                disabled={submitting || selectedUserIds.length === 0}
                style={styles.addButton}
              >
                Add{" "}
                {selectedUserIds.length > 0
                  ? `(${selectedUserIds.length})`
                  : ""}
              </Button>
            </Surface>
          </>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchBar: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    borderRadius: 12,
    height: 48,
  },
  searchInput: {
    fontSize: 15,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  emptySearchContainer: {
    paddingVertical: 40,
    alignItems: "center",
  },
  errorText: {
    fontSize: 15,
    textAlign: "center",
    marginTop: 10,
  },
  emptyText: {
    fontSize: 15,
    textAlign: "center",
    marginTop: 10,
  },
  listContent: {
    paddingBottom: 90,
  },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatarImage: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  avatarPlaceholder: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  userInfo: {
    flex: 1,
    marginLeft: 12,
  },
  userName: {
    fontSize: 16,
    fontWeight: "500",
  },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
  },
  addButton: {
    borderRadius: 8,
  },
});
