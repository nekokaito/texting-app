import { fetchWithDatabaseRetry } from "../../utils/databaseRetry";
import AppIcon from "../../components/AppIcon";
import * as ContactsModule from "expo-contacts";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import {
  ActivityIndicator,
  Button,
  Surface,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { API_URL } from "../../constants/API";
import { getItem } from "../../utils/storage";

const SESSION_KEY = "user_session";

const GROUP_TYPES = [
  {
    value: "WORK",
    label: "Work",
    subtitle: "Projects, teams & tasks",
    icon: "briefcase-outline",
  },
  {
    value: "STUDY",
    label: "Study",
    subtitle: "Courses, notes & assignments",
    icon: "school-outline",
  },
];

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

// reads device contacts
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
      [ContactField.FULL_NAME, ContactField.PHONES, ContactField.IMAGE],
      { sortOrder: ContactsSortOrder.GivenName },
    );
  }

  if (typeof getContactsAsync === "function") {
    const res = await getContactsAsync({
      fields: [Fields.Name, Fields.PhoneNumbers, Fields.Image],
      sort: SortTypes.FirstName,
    });
    return res?.data || [];
  }

  return [];
}

// create group screen
export default function CreateGroupPage() {
  const theme = useTheme();
  const { colors } = theme;
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [groupType, setGroupType] = useState("WORK");
  const [loading, setLoading] = useState(false);

  // Contacts selection state
  const [contacts, setContacts] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(true);
  const [contactSearch, setContactSearch] = useState("");
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);

  const getSessionData = async () => {
    const raw = await getItem(SESSION_KEY);
    if (!raw) return { token: null, userId: null };

    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed === "string") {
        return { token: parsed, userId: null };
      }
      return {
        token: parsed.token || parsed.accessToken || parsed.jwt || null,
        userId:
          parsed.userId ||
          parsed.USER_ID ||
          parsed.user?.userId ||
          parsed.user?.USER_ID ||
          null,
      };
    } catch {
      return { token: raw, userId: null };
    }
  };

  // finds registered users who can be added to the group
  const loadRegisteredContacts = useCallback(async () => {
    try {
      setContactsLoading(true);
      const { token, userId } = await getSessionData();
      if (!token) return;

      // Sync device contacts first if permission is granted (matching Contacts tab)
      const phoneNameMap = new Map();
      try {
        const { status } = await ContactsModule.requestPermissionsAsync();
        if (status === "granted") {
          const phoneContacts = await readDeviceContacts();
          const deviceContacts = [];

          phoneContacts.forEach((c) => {
            const rawPhones = c.phones || c.phoneNumbers || [];
            const displayName =
              c.fullName ||
              c.name ||
              [c.firstName, c.lastName].filter(Boolean).join(" ") ||
              "Unknown";

            rawPhones.forEach((p) => {
              const phone = (p?.number || "").trim();
              if (!phone) return;

              if (displayName && displayName !== "Unknown") {
                getPhoneVariants(phone).forEach((v) =>
                  phoneNameMap.set(v, displayName),
                );
              }

              deviceContacts.push({
                phoneNumber: phone,
                savedName: displayName,
              });
            });
          });

          if (deviceContacts.length > 0) {
            await fetch(`${API_URL}/api/contacts/sync`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ phoneNumbers: deviceContacts }),
            }).catch(() => {});
          }
        }
      } catch {
        // Ignore device contact errors on web or restricted devices
      }

      // Fetch registered contacts from backend
      let rawList = [];
      const contactsRes = await fetchWithDatabaseRetry(
        `${API_URL}/api/contacts`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
        },
      );

      if (contactsRes.ok) {
        const contactsData = await contactsRes.json().catch(() => ({}));
        rawList = contactsData.contacts || [];
      }

      const normalized = [];
      const seenIds = new Set();

      for (const item of rawList) {
        const id =
          item.CONTACT_USER_ID ??
          item.contactUserId ??
          item.USER_ID ??
          item.userId ??
          item.id;

        if (id == null) continue;
        const strId = String(id);
        if (userId != null && strId === String(userId)) continue;
        if (seenIds.has(strId)) continue;
        seenIds.add(strId);

        let deviceSavedName = null;
        for (const v of getPhoneVariants(
          item.PHONE_NUMBER || item.phoneNumber,
        )) {
          if (phoneNameMap.has(v)) {
            deviceSavedName = phoneNameMap.get(v);
            break;
          }
        }

        normalized.push({
          id: strId,
          name:
            deviceSavedName ||
            item.SAVED_NAME ||
            item.savedName ||
            item.FULL_NAME ||
            item.fullName ||
            item.USERNAME ||
            item.username ||
            "User",
          username: item.USERNAME || item.username || "",
          phone: item.PHONE_NUMBER || item.phoneNumber || "",
          avatar: item.PROFILE_PICTURE || item.profilePicture || null,
        });
      }

      setContacts(normalized);
    } catch (err) {
      console.warn("[CreateGroup] Failed to load contacts:", err);
    } finally {
      setContactsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRegisteredContacts();
  }, [loadRegisteredContacts]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q),
    );
  }, [contacts, contactSearch]);

  const toggleMember = (memberId) => {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId],
    );
  };

  // submits the group details and selected members
  const handleCreateGroup = async () => {
    if (!title.trim()) {
      Alert.alert("Validation Error", "Group title is required.");
      return;
    }

    setLoading(true);

    try {
      const { token } = await getSessionData();

      if (!token) {
        Alert.alert("Session Expired", "Please log in again.");
        return;
      }

      const response = await fetch(`${API_URL}/api/groups`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          groupType,
          memberIds: selectedMemberIds,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Failed to create group");
      }

      if (result.chatId) {
        router.replace(`/chats/${result.chatId}`);
      } else {
        router.back();
      }
    } catch (err) {
      console.error("Create group error:", err);
      Alert.alert("Error", err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* Safe Top Bar */}
      <View
        style={[
          styles.topHeader,
          {
            paddingTop: Math.max(insets.top, 20) + 12,
            borderBottomColor: colors.outlineVariant,
            backgroundColor: colors.background,
          },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          style={[
            styles.backButton,
            { backgroundColor: colors.surfaceVariant },
          ]}
        >
          <AppIcon name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <Text
          variant="titleLarge"
          style={[styles.headerTitle, { color: colors.onBackground }]}
        >
          Create New Group
        </Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 24) + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <TextInput
          label="Group Title *"
          value={title}
          onChangeText={setTitle}
          mode="outlined"
          placeholder="e.g. Project Alpha"
          style={styles.input}
        />

        <TextInput
          label="Description (Optional)"
          value={description}
          onChangeText={setDescription}
          mode="outlined"
          multiline
          numberOfLines={3}
          placeholder="What is this group for?"
          style={styles.input}
        />

        <Text
          variant="titleMedium"
          style={[styles.sectionTitle, { color: colors.onBackground }]}
        >
          Group Type
        </Text>

        <View style={styles.typeRow}>
          {GROUP_TYPES.map((option) => {
            const active = groupType === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => setGroupType(option.value)}
                style={[
                  styles.typeCard,
                  {
                    backgroundColor: active
                      ? colors.secondaryContainer
                      : colors.surface,
                    borderColor: active
                      ? colors.primary
                      : colors.outlineVariant,
                  },
                ]}
              >
                <View style={styles.typeCardTop}>
                  <AppIcon
                    name={option.icon}
                    size={22}
                    color={active ? colors.primary : colors.onSurfaceVariant}
                  />
                  <AppIcon
                    name={active ? "checkmark-circle" : "ellipse-outline"}
                    size={22}
                    color={active ? colors.primary : colors.outline}
                  />
                </View>

                <Text
                  style={[
                    styles.typeLabel,
                    {
                      color: active
                        ? colors.onSecondaryContainer
                        : colors.onSurface,
                    },
                  ]}
                >
                  {option.label}
                </Text>
                <Text
                  style={[
                    styles.typeSubtitle,
                    {
                      color: active
                        ? colors.onSecondaryContainer
                        : colors.onSurfaceVariant,
                    },
                  ]}
                >
                  {option.subtitle}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Button
          mode="contained"
          onPress={handleCreateGroup}
          disabled={loading}
          style={styles.button}
          contentStyle={styles.buttonContent}
        >
          {loading ? (
            <ActivityIndicator color={colors.onPrimary} size="small" />
          ) : selectedMemberIds.length > 0 ? (
            `Create Group (${selectedMemberIds.length} member${
              selectedMemberIds.length > 1 ? "s" : ""
            })`
          ) : (
            "Create Group"
          )}
        </Button>

        <Button
          mode="text"
          onPress={() => router.back()}
          disabled={loading}
          style={styles.cancelButton}
        >
          Cancel
        </Button>

        {/* Contacts List Underneath Cancel */}
        <View style={styles.contactsSection}>
          <View style={styles.contactsHeaderRow}>
            <Text
              variant="titleMedium"
              style={[styles.contactsTitle, { color: colors.onBackground }]}
            >
              Add Members from Contacts
            </Text>
            <View
              style={[
                styles.countBadge,
                { backgroundColor: colors.secondaryContainer },
              ]}
            >
              <Text
                style={[
                  styles.countBadgeText,
                  { color: colors.onSecondaryContainer },
                ]}
              >
                {selectedMemberIds.length} selected
              </Text>
            </View>
          </View>

          <TextInput
            value={contactSearch}
            onChangeText={setContactSearch}
            mode="outlined"
            dense
            placeholder="Search contacts..."
            left={<TextInput.Icon icon="magnify" />}
            right={
              contactSearch ? (
                <TextInput.Icon
                  icon="close"
                  onPress={() => setContactSearch("")}
                />
              ) : null
            }
            style={styles.searchInput}
          />

          <Surface
            elevation={1}
            style={[styles.contactsCard, { backgroundColor: colors.surface }]}
          >
            {contactsLoading ? (
              <View style={styles.contactsEmpty}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text
                  style={{
                    color: colors.onSurfaceVariant,
                    marginTop: 8,
                    fontSize: 13,
                  }}
                >
                  Syncing contacts...
                </Text>
              </View>
            ) : filteredContacts.length === 0 ? (
              <View style={styles.contactsEmpty}>
                <AppIcon
                  name="people-outline"
                  size={28}
                  color={colors.onSurfaceVariant}
                />
                <Text
                  style={{
                    color: colors.onSurfaceVariant,
                    marginTop: 6,
                    fontSize: 14,
                  }}
                >
                  {contactSearch.trim()
                    ? "No matching contacts found."
                    : "No registered contacts found."}
                </Text>
              </View>
            ) : (
              filteredContacts.map((contact, idx) => {
                const isSelected = selectedMemberIds.includes(contact.id);
                return (
                  <View key={contact.id}>
                    {idx > 0 && (
                      <View
                        style={[
                          styles.separator,
                          { backgroundColor: colors.outlineVariant },
                        ]}
                      />
                    )}
                    <Pressable
                      onPress={() => toggleMember(contact.id)}
                      style={[
                        styles.contactRow,
                        isSelected && {
                          backgroundColor: colors.secondaryContainer + "40",
                        },
                      ]}
                    >
                      {contact.avatar ? (
                        <Image
                          source={{ uri: contact.avatar }}
                          style={styles.avatar}
                        />
                      ) : (
                        <View
                          style={[
                            styles.avatarPlaceholder,
                            { backgroundColor: colors.primaryContainer },
                          ]}
                        >
                          <Text
                            style={[
                              styles.avatarInitial,
                              { color: colors.onPrimaryContainer },
                            ]}
                          >
                            {contact.name.charAt(0).toUpperCase()}
                          </Text>
                        </View>
                      )}

                      <View style={styles.contactInfo}>
                        <Text
                          style={[
                            styles.contactName,
                            { color: colors.onSurface },
                          ]}
                          numberOfLines={1}
                        >
                          {contact.name}
                        </Text>
                        <Text
                          style={[
                            styles.contactUsername,
                            { color: colors.onSurfaceVariant },
                          ]}
                          numberOfLines={1}
                        >
                          {contact.username
                            ? `@${contact.username}${
                                contact.phone ? ` • ${contact.phone}` : ""
                              }`
                            : contact.phone}
                        </Text>
                      </View>

                      <AppIcon
                        name={
                          isSelected ? "checkmark-circle" : "ellipse-outline"
                        }
                        size={24}
                        color={isSelected ? colors.primary : colors.outline}
                      />
                    </Pressable>
                  </View>
                );
              })
            )}
          </Surface>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontWeight: "700",
  },
  scrollContent: {
    padding: 20,
  },
  input: {
    marginBottom: 14,
  },
  sectionTitle: {
    marginTop: 6,
    marginBottom: 10,
    fontWeight: "600",
  },
  typeRow: {
    flexDirection: "row",
    gap: 12,
  },
  typeCard: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 14,
  },
  typeCardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  typeLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
  typeSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  button: {
    marginTop: 22,
    borderRadius: 10,
  },
  buttonContent: {
    height: 48,
  },
  cancelButton: {
    marginTop: 6,
  },
  contactsSection: {
    marginTop: 18,
  },
  contactsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  contactsTitle: {
    fontWeight: "700",
  },
  countBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: "600",
  },
  searchInput: {
    marginBottom: 12,
  },
  contactsCard: {
    borderRadius: 12,
    overflow: "hidden",
  },
  contactsEmpty: {
    paddingVertical: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  avatarPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    fontSize: 16,
    fontWeight: "700",
  },
  contactInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  contactName: {
    fontSize: 15,
    fontWeight: "600",
  },
  contactUsername: {
    fontSize: 13,
    marginTop: 2,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 70,
  },
});
