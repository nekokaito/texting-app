import { fetchWithDatabaseRetry } from "../../utils/databaseRetry";
import AppIcon from "../../components/AppIcon";
import * as ContactsModule from "expo-contacts";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Keyboard,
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
  Checkbox,
  Surface,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { API_URL } from "../../constants/API";
import {
  getNoCustomRoleBorderColor,
  getNoCustomRoleColor,
  RoleColorSwatchPicker,
  ROLE_COLOR_SWATCHES,
} from "../../components/chat-info/RoleColorPalette";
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

const ROLE_PERMISSION_FIELDS = [
  { key: "canSendMessages", label: "Send messages", defaultValue: true },
  {
    key: "canViewSubmissions",
    label: "View submissions",
    defaultValue: false,
  },
  {
    key: "canManageTasks",
    label: "Manage tasks & assignments",
    defaultValue: false,
  },
  { key: "canManageRoles", label: "Manage roles", defaultValue: false },
  { key: "canManageMembers", label: "Manage members", defaultValue: false },
];

const DEFAULT_ROLE_PERMISSIONS = Object.fromEntries(
  ROLE_PERMISSION_FIELDS.map(({ key, defaultValue }) => [key, defaultValue]),
);

function summarizeRolePermissions(role) {
  const perms = role?.permissions || {};
  const enabled = ROLE_PERMISSION_FIELDS.filter(({ key }) =>
    Boolean(perms[key]),
  ).map(({ label }) => label);
  if (role?.allowRestrictedSend) {
    enabled.push("Send when restricted");
  }
  return enabled.length ? enabled.join(" · ") : "No permissions";
}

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
  const { colors, dark } = theme;
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [creatorTitle, setCreatorTitle] = useState("");
  const [groupType, setGroupType] = useState("WORK");
  const [loading, setLoading] = useState(false);

  // Draft custom roles state
  const [draftRoles, setDraftRoles] = useState([]);
  const [roleFormOpen, setRoleFormOpen] = useState(false);
  const [editingRoleKey, setEditingRoleKey] = useState(null);
  const [roleName, setRoleName] = useState("");
  const [roleColor, setRoleColor] = useState(ROLE_COLOR_SWATCHES[0]);
  const [rolePermissions, setRolePermissions] = useState({
    ...DEFAULT_ROLE_PERMISSIONS,
  });
  const [roleAllowRestrictedSend, setRoleAllowRestrictedSend] = useState(false);
  const [roleFormError, setRoleFormError] = useState("");
  const [memberRoleAssignments, setMemberRoleAssignments] = useState({});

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
    setSelectedMemberIds((prev) => {
      const removing = prev.includes(memberId);
      if (removing) {
        setMemberRoleAssignments((assignments) => {
          if (!(memberId in assignments)) return assignments;
          const next = { ...assignments };
          delete next[memberId];
          return next;
        });
        return prev.filter((id) => id !== memberId);
      }
      return [...prev, memberId];
    });
  };

  const resetRoleForm = () => {
    setRoleFormOpen(false);
    setEditingRoleKey(null);
    setRoleName("");
    setRoleColor(ROLE_COLOR_SWATCHES[0]);
    setRolePermissions({ ...DEFAULT_ROLE_PERMISSIONS });
    setRoleAllowRestrictedSend(false);
    setRoleFormError("");
  };

  const openEditDraftRole = (role) => {
    setEditingRoleKey(role.tempKey);
    setRoleName(role.name);
    setRoleColor(role.color);
    setRolePermissions({ ...DEFAULT_ROLE_PERMISSIONS, ...role.permissions });
    setRoleAllowRestrictedSend(Boolean(role.allowRestrictedSend));
    setRoleFormError("");
    setRoleFormOpen(true);
  };

  const saveDraftRole = () => {
    const trimmed = roleName.trim();
    if (!trimmed) {
      setRoleFormError("Enter a role name.");
      return;
    }
    const duplicate = draftRoles.some(
      (r) =>
        r.tempKey !== editingRoleKey &&
        r.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      setRoleFormError("A role with that name already exists.");
      return;
    }
    const nextRole = {
      tempKey:
        editingRoleKey ||
        `role_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      color: roleColor,
      permissions: { ...rolePermissions },
      allowRestrictedSend: roleAllowRestrictedSend,
    };
    setDraftRoles((prev) =>
      editingRoleKey
        ? prev.map((r) => (r.tempKey === editingRoleKey ? nextRole : r))
        : [...prev, nextRole],
    );
    resetRoleForm();
  };

  const removeDraftRole = (tempKey) => {
    setDraftRoles((prev) => prev.filter((r) => r.tempKey !== tempKey));
    setMemberRoleAssignments((prev) => {
      const next = {};
      for (const [uid, keys] of Object.entries(prev)) {
        const filtered = keys.filter((k) => k !== tempKey);
        if (filtered.length > 0) next[uid] = filtered;
      }
      return next;
    });
    if (editingRoleKey === tempKey) resetRoleForm();
  };

  const toggleMemberRole = (memberId, tempKey) => {
    setMemberRoleAssignments((prev) => {
      const existing = prev[memberId] || [];
      const nextKeys = existing.includes(tempKey)
        ? existing.filter((k) => k !== tempKey)
        : [...existing, tempKey];
      const next = { ...prev };
      if (nextKeys.length > 0) next[memberId] = nextKeys;
      else delete next[memberId];
      return next;
    });
  };

  // submits the group details, optional creator title, roles, and member assignments
  const handleCreateGroup = async () => {
    if (!title.trim()) {
      Alert.alert("Validation Error", "Group title is required.");
      return;
    }
    if (Array.from(creatorTitle.trim()).length > 40) {
      Alert.alert(
        "Validation Error",
        "Your display title must be 40 characters or fewer.",
      );
      return;
    }

    setLoading(true);

    try {
      const { token } = await getSessionData();

      if (!token) {
        Alert.alert("Session Expired", "Please log in again.");
        return;
      }

      const selectedSet = new Set(selectedMemberIds);
      const validAssignments = {};
      for (const [uid, keys] of Object.entries(memberRoleAssignments)) {
        if (selectedSet.has(uid) && keys.length > 0) {
          validAssignments[uid] = keys;
        }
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
          creatorTitle: creatorTitle.trim() || undefined,
          groupType,
          memberIds: selectedMemberIds,
          ...(draftRoles.length > 0 ? { roles: draftRoles } : {}),
          ...(Object.keys(validAssignments).length > 0
            ? { memberRoleAssignments: validAssignments }
            : {}),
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
        showsHorizontalScrollIndicator={false}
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

        <TextInput
          label="Your Display Title (Optional)"
          value={creatorTitle}
          onChangeText={setCreatorTitle}
          mode="outlined"
          maxLength={40}
          placeholder="e.g. HOD, Team Lead"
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
                onPress={() => {
                  Keyboard.dismiss();
                  setGroupType(option.value);
                }}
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

        {/* Custom Roles Section */}
        <View style={styles.rolesSection}>
          <View style={styles.contactsHeaderRow}>
            <Text
              variant="titleMedium"
              style={[styles.contactsTitle, { color: colors.onBackground }]}
            >
              Custom Roles (Optional)
            </Text>
            {!roleFormOpen && (
              <Button
                mode="contained-tonal"
                compact
                icon="plus"
                onPress={() => {
                  Keyboard.dismiss();
                  resetRoleForm();
                  setRoleFormOpen(true);
                }}
              >
                Add role
              </Button>
            )}
          </View>

          {draftRoles.length > 0 && (
            <View style={styles.draftRoleList}>
              {draftRoles.map((role) => (
                <Surface
                  key={role.tempKey}
                  elevation={1}
                  style={[
                    styles.draftRoleCard,
                    { backgroundColor: colors.surface },
                  ]}
                >
                  <View style={styles.draftRoleInfo}>
                    <View style={styles.draftRoleNameRow}>
                      <View
                        style={[
                          styles.roleColorDot,
                          { backgroundColor: role.color },
                        ]}
                      />
                      <Text
                        style={[
                          styles.contactName,
                          { color: colors.onSurface },
                        ]}
                        numberOfLines={1}
                      >
                        {role.name}
                      </Text>
                    </View>
                    <Text
                      style={{
                        fontSize: 12,
                        color: colors.onSurfaceVariant,
                        marginTop: 2,
                      }}
                      numberOfLines={2}
                    >
                      {summarizeRolePermissions(role)}
                    </Text>
                  </View>
                  <View style={styles.draftRoleActions}>
                    <Pressable
                      hitSlop={8}
                      accessibilityLabel={`Edit ${role.name}`}
                      onPress={() => {
                        Keyboard.dismiss();
                        openEditDraftRole(role);
                      }}
                    >
                      <AppIcon
                        name="create-outline"
                        size={20}
                        color={colors.primary}
                      />
                    </Pressable>
                    <Pressable
                      hitSlop={8}
                      accessibilityLabel={`Remove ${role.name}`}
                      onPress={() => {
                        Keyboard.dismiss();
                        removeDraftRole(role.tempKey);
                      }}
                    >
                      <AppIcon
                        name="trash-outline"
                        size={20}
                        color={colors.error}
                      />
                    </Pressable>
                  </View>
                </Surface>
              ))}
            </View>
          )}

          {roleFormOpen && (
            <Surface
              elevation={1}
              style={[styles.roleFormCard, { backgroundColor: colors.surface }]}
            >
              <TextInput
                label="Role name"
                mode="outlined"
                dense
                value={roleName}
                maxLength={40}
                onChangeText={(val) => {
                  setRoleFormError("");
                  setRoleName(val);
                }}
                placeholder="e.g. Moderator, CR"
              />
              <RoleColorSwatchPicker
                value={roleColor}
                onChange={setRoleColor}
                onDismissKeyboard={() => Keyboard.dismiss()}
              />
              <View>
                {ROLE_PERMISSION_FIELDS.map(({ key, label }) => (
                  <Checkbox.Item
                    key={key}
                    label={label}
                    status={rolePermissions[key] ? "checked" : "unchecked"}
                    onPress={() => {
                      Keyboard.dismiss();
                      setRolePermissions((prev) => ({
                        ...prev,
                        [key]: !prev[key],
                      }));
                    }}
                    style={styles.roleCheckbox}
                  />
                ))}
                <Checkbox.Item
                  label="Allow sending when restricted"
                  status={roleAllowRestrictedSend ? "checked" : "unchecked"}
                  onPress={() => {
                    Keyboard.dismiss();
                    setRoleAllowRestrictedSend((prev) => !prev);
                  }}
                  style={styles.roleCheckbox}
                />
              </View>
              {!!roleFormError && (
                <Text
                  accessibilityRole="alert"
                  style={{ color: colors.error, fontSize: 13 }}
                >
                  {roleFormError}
                </Text>
              )}
              <View style={styles.roleFormButtons}>
                <Button mode="text" compact onPress={resetRoleForm}>
                  Cancel
                </Button>
                <Button mode="contained" compact onPress={saveDraftRole}>
                  {editingRoleKey ? "Update role" : "Save role"}
                </Button>
              </View>
            </Surface>
          )}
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
                      onPress={() => {
                        Keyboard.dismiss();
                        toggleMember(contact.id);
                      }}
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
                    {isSelected && draftRoles.length > 0 && (
                      <View
                        style={[
                          styles.memberRoleChips,
                          {
                            backgroundColor: colors.secondaryContainer + "25",
                          },
                        ]}
                      >
                        {(memberRoleAssignments[contact.id] || []).length ===
                          0 && (
                          <View style={styles.noCustomRoleRow}>
                            <View
                              style={[
                                styles.roleColorDot,
                                {
                                  backgroundColor: getNoCustomRoleColor(dark),
                                  borderWidth: dark ? 1.5 : 0,
                                  borderColor: getNoCustomRoleBorderColor(dark),
                                },
                              ]}
                            />
                            <Text
                              style={{
                                fontSize: 12,
                                color: colors.onSurfaceVariant,
                              }}
                            >
                              No custom role
                            </Text>
                          </View>
                        )}
                        {draftRoles.map((role) => {
                          const assigned = (
                            memberRoleAssignments[contact.id] || []
                          ).includes(role.tempKey);
                          return (
                            <Pressable
                              key={role.tempKey}
                              onPress={() => {
                                Keyboard.dismiss();
                                toggleMemberRole(contact.id, role.tempKey);
                              }}
                              accessibilityRole="checkbox"
                              accessibilityState={{ checked: assigned }}
                              style={[
                                styles.memberRoleOption,
                                {
                                  borderColor: assigned
                                    ? role.color
                                    : colors.outlineVariant,
                                  backgroundColor: assigned
                                    ? `${role.color}22`
                                    : colors.surface,
                                },
                              ]}
                            >
                              <View
                                style={[
                                  styles.memberRoleRadio,
                                  {
                                    borderColor: assigned
                                      ? role.color
                                      : colors.outline,
                                  },
                                ]}
                              >
                                {assigned && (
                                  <View
                                    style={[
                                      styles.memberRoleRadioDot,
                                      { backgroundColor: role.color },
                                    ]}
                                  />
                                )}
                              </View>
                              <View
                                style={[
                                  styles.roleColorDot,
                                  { backgroundColor: role.color },
                                ]}
                              />
                              <Text
                                style={{
                                  fontSize: 12,
                                  fontWeight: assigned ? "700" : "500",
                                  color: assigned
                                    ? colors.onSurface
                                    : colors.onSurfaceVariant,
                                }}
                              >
                                {role.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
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
  rolesSection: {
    marginTop: 20,
    gap: 10,
  },
  draftRoleList: {
    gap: 8,
  },
  draftRoleCard: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  draftRoleInfo: {
    flex: 1,
  },
  draftRoleNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  roleColorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  draftRoleActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  roleFormCard: {
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  roleCheckbox: {
    paddingHorizontal: 0,
    minHeight: 38,
  },
  roleFormButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  memberRoleChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  noCustomRoleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  memberRoleOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  memberRoleRadio: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  memberRoleRadioDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
