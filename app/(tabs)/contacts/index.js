import AnchoredMenu from "../../../components/AnchoredMenu";
import { fetchWithDatabaseRetry } from "../../../utils/databaseRetry";
import * as ContactsModule from "expo-contacts";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  View,
} from "react-native";
import {
  Avatar,
  Button,
  Dialog,
  Divider,
  Icon,
  Menu,
  Portal,
  Searchbar,
  Text,
  useTheme,
} from "react-native-paper";
import { API_URL } from "../../../constants/API";
import { getItem } from "../../../utils/storage";
import { playNavigationHaptic } from "../../../utils/navigationHaptics";

const SESSION_KEY = "user_session";

const INVITE_MESSAGE =
  "Hey! I'm using Texting App to chat with friends. Join me here: https://your-app-link.com";

// Generate canonical phone variants (local 01XXXXXXXXX <-> +8801XXXXXXXXX / 8801XXXXXXXXX)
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

// Safely fetch device contacts across expo-contacts versions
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

  throw new Error("Device contacts are unavailable on this platform.");
}

// contacts screen
export default function ContactsPage() {
  const theme = useTheme();
  const router = useRouter();

  const [contacts, setContacts] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [error, setError] = useState("");

  /*
   * Get authentication token from existing session.
   */
  const getToken = async () => {
    const session = await getItem(SESSION_KEY);

    if (!session) {
      return null;
    }

    try {
      const parsed = JSON.parse(session);

      if (typeof parsed === "string") {
        return parsed;
      }

      return parsed.token || parsed.accessToken || parsed.jwt || null;
    } catch {
      return session;
    }
  };

  /*
   * Load phone contacts and registered users.
   */
  // matches phone contacts with registered users
  const loadContacts = useCallback(async () => {
    try {
      setError("");

      /*
       * Request Contacts permission.
       */
      const { status, accessPrivileges } =
        await ContactsModule.requestPermissionsAsync();

      if (status !== "granted") {
        setPermissionDenied(true);
        return;
      }

      setPermissionDenied(false);

      /*
       * Get device contacts.
       */
      const phoneContacts = await readDeviceContacts();

      /*
       * Convert device contacts into our format (preserving all phone numbers per contact).
       */
      const deviceContacts = phoneContacts
        .map((contact, idx) => {
          const rawPhones = contact.phones || contact.phoneNumbers || [];
          const numbers = rawPhones
            .map((p) => (p?.number || "").trim())
            .filter(Boolean);

          if (numbers.length === 0) return null;

          const displayName =
            contact.fullName ||
            contact.name ||
            [contact.firstName, contact.lastName].filter(Boolean).join(" ") ||
            "Unknown";

          const imageUri =
            typeof contact.image === "string"
              ? contact.image
              : contact.image?.uri || null;

          return {
            id: contact.id || `device-${idx}`,
            name: displayName,
            phone: numbers[0],
            phones: numbers,
            imageUri,
          };
        })
        .filter(Boolean);

      /*
       * Get JWT.
       */
      const token = await getToken();

      if (!token) {
        setError("Your session has expired. Please log in again.");
        return;
      }

      /*
       * Sync every phone number of each device contact with backend.
       */
      const syncPayload = [];
      deviceContacts.forEach((contact) => {
        contact.phones.forEach((num) => {
          syncPayload.push({
            phoneNumber: num,
            savedName: contact.name,
          });
        });
      });

      const completeAddressBook = accessPrivileges !== "limited";
      if (completeAddressBook || syncPayload.length > 0) {
        try {
          const syncResponse = await fetch(`${API_URL}/api/contacts/sync`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              phoneNumbers: syncPayload,
              completeAddressBook,
            }),
          });

          if (!syncResponse.ok) {
            const syncData = await syncResponse.json().catch(() => ({}));
            console.log("Contact sync failed:", syncData);
          }
        } catch (syncError) {
          console.log("Contact sync error:", syncError);
        }
      }

      /*
       * Get registered contacts from backend.
       */
      const response = await fetchWithDatabaseRetry(`${API_URL}/api/contacts`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Failed to fetch contacts");
      }

      const registeredContacts = result.contacts || [];

      /*
       * Create lookup across all canonical phone variants -> registered app user.
       */
      const registeredMap = new Map();

      registeredContacts.forEach((contact) => {
        const variants = getPhoneVariants(contact.PHONE_NUMBER);
        variants.forEach((variant) => {
          registeredMap.set(variant, contact);
        });
      });

      const matchedBackendUserIds = new Set();

      /*
       * Merge device contacts with registered users.
       */
      const mergedContacts = deviceContacts.map((deviceContact) => {
        let registeredUser = null;

        for (const num of deviceContact.phones) {
          const variants = getPhoneVariants(num);
          for (const v of variants) {
            if (registeredMap.has(v)) {
              registeredUser = registeredMap.get(v);
              break;
            }
          }
          if (registeredUser) break;
        }

        if (registeredUser) {
          const backendId = String(
            registeredUser.CONTACT_USER_ID ?? registeredUser.USER_ID ?? "",
          );
          if (backendId) {
            matchedBackendUserIds.add(backendId);
          }

          return {
            ...deviceContact,
            phone: registeredUser.PHONE_NUMBER || deviceContact.phone,
            registered: true,
            user: registeredUser,
          };
        }

        return {
          ...deviceContact,
          registered: false,
          user: null,
        };
      });

      /*
       * Ensure any already-synced registered contacts from the server that weren't
       * matched by local phone string still appear under "Contacts on Texting".
       */
      registeredContacts.forEach((contact) => {
        const backendId = String(
          contact.CONTACT_USER_ID ?? contact.USER_ID ?? "",
        );
        if (backendId && !matchedBackendUserIds.has(backendId)) {
          matchedBackendUserIds.add(backendId);
          mergedContacts.push({
            id: `synced-${backendId}`,
            name:
              contact.SAVED_NAME ||
              contact.FULL_NAME ||
              contact.USERNAME ||
              contact.PHONE_NUMBER ||
              "Unknown",
            phone: contact.PHONE_NUMBER || "",
            phones: contact.PHONE_NUMBER ? [contact.PHONE_NUMBER] : [],
            imageUri: contact.PROFILE_PICTURE || null,
            registered: true,
            user: contact,
          });
        }
      });

      setContacts(mergedContacts);
    } catch (err) {
      console.error("Contact loading error:", err);

      setError(err.message || "Failed to load contacts");
    }
  }, []);

  /*
   * Initial load.
   */
  useEffect(() => {
    const initialize = async () => {
      setLoading(true);

      try {
        await loadContacts();
      } finally {
        setLoading(false);
      }
    };

    initialize();
  }, [loadContacts]);

  /*
   * Pull to refresh.
   */
  const handleRefresh = async () => {
    setRefreshing(true);

    try {
      await loadContacts();
    } finally {
      setRefreshing(false);
    }
  };

  /*
   * Invite unregistered contact by SMS.
   */
  const inviteContact = async (contact) => {
    if (!contact.phone) {
      return;
    }

    const smsUrl =
      `sms:${contact.phone}` + `?body=${encodeURIComponent(INVITE_MESSAGE)}`;

    try {
      const supported = await Linking.canOpenURL(smsUrl);

      if (!supported) {
        console.log("SMS is not available on this device");
        return;
      }

      await Linking.openURL(smsUrl);
    } catch (err) {
      console.error("Open SMS error:", err);
    }
  };

  /*
   * Open registered user's chat.
   */
  // opens a direct chat with a registered contact
  const openRegisteredContact = async (contact) => {
    try {
      const user = contact.user;

      const recipientId =
        user?.CONTACT_USER_ID ??
        user?.USER_ID ??
        user?.userId ??
        user?.user_id ??
        user?.id;

      if (!recipientId) {
        Alert.alert("Error", "Could not find this user's ID.");
        return;
      }

      const token = await getToken();

      if (!token) {
        Alert.alert("Session expired", "Please log in again to send messages.");
        return;
      }

      const response = await fetch(`${API_URL}/api/chats`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          recipientId: Number(recipientId),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not open chat.");
      }

      const chatId = result.chatId ?? result.CHAT_ID;

      if (!chatId) {
        throw new Error("The server did not return a chat ID.");
      }

      router.push(`/chats/${chatId}`);
    } catch (err) {
      console.error("Open chat error:", err);

      Alert.alert(
        "Unable to open chat",
        err.message || "Something went wrong. Please try again.",
      );
    }
  };

  /*
   * Search contacts.
   */
  const filteredContacts = useMemo(() => {
    const searchText = search.trim().toLowerCase();

    if (!searchText) {
      return contacts;
    }

    return contacts.filter((contact) => {
      const name = contact.name?.toLowerCase() || "";

      const phone = contact.phone?.toLowerCase() || "";

      const username = contact.user?.USERNAME?.toLowerCase() || "";

      return (
        name.includes(searchText) ||
        phone.includes(searchText) ||
        username.includes(searchText)
      );
    });
  }, [contacts, search]);

  /*
   * Separate contacts into two sections.
   */
  const sections = useMemo(() => {
    const registeredContacts = filteredContacts.filter(
      (contact) => contact.registered,
    );

    const unregisteredContacts = filteredContacts.filter(
      (contact) => !contact.registered,
    );

    const result = [];

    if (registeredContacts.length > 0) {
      result.push({
        title: "Contacts on Texting",
        data: registeredContacts,
      });
    }

    if (unregisteredContacts.length > 0) {
      result.push({
        title: "Invite to Texting",
        data: unregisteredContacts,
      });
    }

    return result;
  }, [filteredContacts]);

  /*
   * Contact row.
   */
  const contactRows = useRef(new Map());
  const [contactAction, setContactAction] = useState(null);
  const [contactBusy, setContactBusy] = useState(false);
  const [eligibleGroups, setEligibleGroups] = useState([]);

  // loads groups
  async function loadGroups() {
    setEligibleGroups([]);
    setContactAction({ ...contactAction, mode: "groups", error: null });
    setContactBusy(true);
    try {
      const token = await getToken();
      if (!token) throw new Error("Please sign in again.");
      const groups = [];
      let offset = 0;
      let hasMore;
      do {
        const response = await fetch(
          `${API_URL}/api/chats?limit=50&offset=${offset}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Could not load groups.");
        groups.push(
          ...data.chats.filter(
            (chat) =>
              chat.CHAT_TYPE === "GROUP" &&
              ["ADMIN", "OWNER"].includes(chat.MY_ROLE),
          ),
        );
        offset += data.chats.length;
        hasMore = data.hasMore && data.chats.length > 0;
      } while (hasMore);
      setEligibleGroups(groups);
    } catch (error) {
      setContactAction({
        ...contactAction,
        mode: "groups",
        error: error.message,
      });
    } finally {
      setContactBusy(false);
    }
  }

  // submit through the same membership endpoint as the add-members screen
  async function addToGroup(group) {
    setContactBusy(true);
    setContactAction({ ...contactAction, error: null });
    try {
      const token = await getToken();
      if (!token) throw new Error("Please sign in again.");
      const response = await fetch(
        `${API_URL}/api/chats/${group.CHAT_ID}/members`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ memberIds: [contactAction.id] }),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Could not add this contact.");
      setContactAction({
        ...contactAction,
        mode: "added",
        groupName: group.CHAT_NAME,
        error: null,
      });
    } catch (error) {
      setContactAction({ ...contactAction, error: error.message });
    } finally {
      setContactBusy(false);
    }
  }

  // use the registered account ID rather than the address-book entry ID
  async function runContactAction(block = false) {
    const id = contactAction.id;
    setContactBusy(true);
    setContactAction({ ...contactAction, error: null });
    try {
      const token = await getToken();
      if (!token) throw new Error("Please sign in again.");
      const url = `${API_URL}/api/user/${id}${block ? "/block" : ""}`;
      const headers = { Authorization: `Bearer ${token}` };
      const response = block
        ? await fetch(url, { method: "POST", headers })
        : await fetch(url, { headers });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Could not complete the action.");
      setContactAction({
        ...contactAction,
        mode: block ? "blocked" : "profile",
        profile: data.user,
      });
    } catch (error) {
      setContactAction({
        ...contactAction,
        mode: block ? "confirm" : "error",
        error: error.message,
      });
    } finally {
      setContactBusy(false);
    }
  }

  // renders a registered contact in the list
  const renderContact = ({ item }) => {
    const registeredUser = item.user;

    // Registered user's profile picture takes priority.
    const imageUri = registeredUser?.PROFILE_PICTURE || item.imageUri || null;

    // Show the name saved in the phone book.
    const displayName = item.name || registeredUser?.USERNAME || "Unknown";

    const phone = registeredUser?.PHONE_NUMBER || item.phone || "";
    const username = registeredUser?.USERNAME;
    const accountId = Number(
      registeredUser?.CONTACT_USER_ID ??
        registeredUser?.USER_ID ??
        registeredUser?.userId,
    );
    const showActions =
      item.registered && Number.isSafeInteger(accountId) && accountId > 0
        ? (event) => {
            if (event) playNavigationHaptic("menu");
            contactRows.current
              .get(accountId)
              ?.measureInWindow((x, y, width, height) => {
                setContactAction({
                  id: accountId,
                  name: displayName,
                  mode: "menu",
                  contact: item,
                  anchor: { x, y, width, height },
                });
              });
          }
        : undefined;

    return (
      <>
        <Pressable
          ref={
            showActions
              ? (row) => {
                  if (row) contactRows.current.set(accountId, row);
                  else contactRows.current.delete(accountId);
                }
              : undefined
          }
          collapsable={false}
          style={styles.contactRow}
          onLongPress={showActions}
          delayLongPress={250}
          accessibilityActions={
            showActions
              ? [{ name: "contactOptions", label: "Contact options" }]
              : undefined
          }
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === "contactOptions") showActions?.();
          }}
          onPress={() => {
            if (item.registered) {
              openRegisteredContact(item);
            }
          }}
          disabled={!item.registered}
        >
          {imageUri ? (
            <Avatar.Image size={52} source={{ uri: imageUri }} />
          ) : (
            <Avatar.Text
              size={52}
              label={getInitials(displayName)}
              style={{
                backgroundColor: theme.colors.primaryContainer,
              }}
              color={theme.colors.onPrimaryContainer}
            />
          )}

          <View style={styles.contactInfo}>
            <Text
              variant="titleMedium"
              numberOfLines={1}
              style={styles.contactName}
            >
              {displayName}
            </Text>

            <Text
              variant="bodyMedium"
              numberOfLines={1}
              style={[
                styles.phoneNumber,
                {
                  color: theme.colors.onSurfaceVariant,
                },
              ]}
            >
              {item.registered && username ? `@${username} • ${phone}` : phone}
            </Text>
          </View>

          {item.registered ? (
            <Icon
              source="chevron-right"
              size={24}
              color={theme.colors.onSurfaceVariant}
            />
          ) : (
            <Button
              mode="outlined"
              compact
              onPress={() => inviteContact(item)}
              style={styles.inviteButton}
              contentStyle={styles.inviteButtonContent}
              labelStyle={styles.inviteButtonLabel}
            >
              Invite
            </Button>
          )}
        </Pressable>

        <Divider style={styles.divider} />
      </>
    );
  };

  /*
   * Section header.
   */
  const renderSectionHeader = ({ section }) => {
    return (
      <View
        style={[
          styles.sectionHeader,
          {
            backgroundColor: theme.colors.background,
          },
        ]}
      >
        <Text
          variant="titleMedium"
          style={[
            styles.sectionTitle,
            {
              color: theme.colors.onBackground,
            },
          ]}
        >
          {section.title}
        </Text>

        <Text
          variant="labelMedium"
          style={[
            styles.sectionCount,
            {
              color: theme.colors.onSurfaceVariant,
            },
          ]}
        >
          {section.data.length}
        </Text>
      </View>
    );
  };

  /*
   * Permission denied.
   */
  if (permissionDenied) {
    return (
      <View
        style={[
          styles.centerContainer,
          {
            backgroundColor: theme.colors.background,
          },
        ]}
      >
        <Avatar.Icon
          size={72}
          icon="account-multiple-outline"
          style={{
            backgroundColor: theme.colors.secondaryContainer,
          }}
          color={theme.colors.onSecondaryContainer}
        />

        <Text variant="headlineSmall" style={styles.permissionTitle}>
          Contacts Permission Required
        </Text>

        <Text
          variant="bodyLarge"
          style={[
            styles.permissionText,
            {
              color: theme.colors.onSurfaceVariant,
            },
          ]}
        >
          Allow the app to access your phone contacts to find friends who are
          already using the app.
        </Text>

        <Button
          mode="contained"
          icon="account-multiple"
          onPress={loadContacts}
          style={styles.permissionButton}
          contentStyle={styles.permissionButtonContent}
        >
          Allow Contacts
        </Button>
      </View>
    );
  }

  /*
   * Loading.
   */
  if (loading) {
    return (
      <View
        style={[
          styles.centerContainer,
          {
            backgroundColor: theme.colors.background,
          },
        ]}
      >
        <ActivityIndicator size="large" color={theme.colors.primary} />

        <Text
          variant="bodyLarge"
          style={[
            styles.loadingText,
            {
              color: theme.colors.onSurfaceVariant,
            },
          ]}
        >
          Loading contacts...
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.background,
        },
      ]}
    >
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
          {
            backgroundColor: theme.colors.surfaceVariant,
            borderColor: theme.colors.outlineVariant,
          },
        ]}
        inputStyle={styles.searchInput}
        iconColor={theme.colors.onSurfaceVariant}
        placeholderTextColor={theme.colors.onSurfaceVariant}
      />
      <AnchoredMenu
        visible={contactAction?.mode === "menu"}
        anchor={contactAction?.anchor ?? { x: 0, y: 0 }}
        contentStyle={[
          styles.contactMenu,
          { borderColor: theme.colors.outlineVariant },
        ]}
        onDismiss={() => {
          if (!contactBusy) setContactAction(null);
        }}
      >
        <Menu.Item
          title="Chat"
          disabled={contactBusy}
          onPress={() => {
            const contact = contactAction.contact;
            setContactAction(null);
            openRegisteredContact(contact);
          }}
        />
        <Menu.Item
          title="Add to group"
          disabled={contactBusy}
          onPress={loadGroups}
        />
        <Menu.Item
          title="Block user"
          disabled={contactBusy}
          onPress={() =>
            setContactAction({ ...contactAction, mode: "confirm" })
          }
        />
        <Menu.Item
          title="View profile"
          disabled={contactBusy}
          onPress={() => runContactAction()}
        />
      </AnchoredMenu>
      <Portal>
        <Dialog
          visible={Boolean(contactAction) && contactAction.mode !== "menu"}
          dismissable={!contactBusy}
          onDismiss={() => setContactAction(null)}
        >
          <Dialog.Title>
            {contactAction?.profile?.fullName || contactAction?.name}
          </Dialog.Title>
          <Dialog.Content>
            {contactAction?.mode === "confirm" && (
              <Text>Block direct messages between you and this contact?</Text>
            )}
            {contactAction?.mode === "blocked" && <Text>User blocked.</Text>}
            {contactAction?.mode === "added" && (
              <Text>Added to {contactAction.groupName}.</Text>
            )}
            {contactAction?.mode === "groups" && (
              <ScrollView style={{ maxHeight: 260 }}>
                {eligibleGroups.map((group) => (
                  <Button
                    key={group.CHAT_ID}
                    disabled={contactBusy}
                    onPress={() => addToGroup(group)}
                  >
                    {group.CHAT_NAME}
                  </Button>
                ))}
                {!eligibleGroups.length &&
                  !contactBusy &&
                  !contactAction.error && (
                    <Text>No groups you can add members to.</Text>
                  )}
              </ScrollView>
            )}
            {contactAction?.mode === "profile" &&
              (() => {
                const profile = contactAction.profile;
                return (
                  <View style={{ alignItems: "flex-start", gap: 8 }}>
                    {profile.profilePicture && (
                      <Avatar.Image
                        size={64}
                        source={{ uri: profile.profilePicture }}
                      />
                    )}
                    {profile.username && <Text>@{profile.username}</Text>}
                    {profile.bio && <Text>{profile.bio}</Text>}
                    {profile.phoneNumber && <Text>{profile.phoneNumber}</Text>}
                  </View>
                );
              })()}
            {contactBusy && <ActivityIndicator color={theme.colors.primary} />}
            {contactAction?.error && (
              <Text
                accessibilityRole="alert"
                style={{ color: theme.colors.error }}
              >
                {contactAction.error}
              </Text>
            )}
          </Dialog.Content>
          <Dialog.Actions>
            <Button
              disabled={contactBusy}
              onPress={() => setContactAction(null)}
            >
              {contactAction?.mode === "confirm" ? "Cancel" : "Close"}
            </Button>
            {contactAction?.mode === "confirm" && (
              <Button
                disabled={contactBusy}
                onPress={() => runContactAction(true)}
              >
                Block
              </Button>
            )}
          </Dialog.Actions>
        </Dialog>
      </Portal>

      {/*
       * Create Group Action Row
       */}
      <Pressable
        style={styles.createGroupRow}
        onPress={() => router.push("/(group)/create")}
      >
        <Avatar.Icon
          size={48}
          icon="account-group"
          style={{
            backgroundColor: theme.colors.primaryContainer,
          }}
          color={theme.colors.onPrimaryContainer}
        />

        <View style={styles.createGroupTextContainer}>
          <Text
            variant="titleMedium"
            style={{
              fontWeight: "600",
              color: theme.colors.primary,
            }}
          >
            New Group
          </Text>

          <Text
            variant="bodySmall"
            style={{
              color: theme.colors.onSurfaceVariant,
            }}
          >
            Create a work or study group
          </Text>
        </View>

        <Icon source="chevron-right" size={24} color={theme.colors.primary} />
      </Pressable>

      <Divider style={{ marginHorizontal: 16 }} />

      <View style={styles.countContainer}>
        <Text
          variant="labelLarge"
          style={{
            color: theme.colors.onSurfaceVariant,
          }}
        >
          {filteredContacts.length}{" "}
          {filteredContacts.length === 1 ? "Contact" : "Contacts"}
        </Text>
      </View>

      {error ? (
        <View style={styles.errorContainer}>
          <Text
            variant="bodyMedium"
            style={{
              color: theme.colors.error,
            }}
          >
            {error}
          </Text>

          <Button mode="text" compact onPress={loadContacts}>
            Retry
          </Button>
        </View>
      ) : null}

      <SectionList
        sections={sections}
        keyExtractor={(item, index) => `${item.id}-${index}`}
        renderItem={renderContact}
        renderSectionHeader={renderSectionHeader}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={
          filteredContacts.length === 0
            ? styles.emptyListContainer
            : styles.listContainer
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={theme.colors.primary}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Avatar.Icon
              size={64}
              icon="account-search-outline"
              style={{
                backgroundColor: theme.colors.surfaceVariant,
              }}
              color={theme.colors.onSurfaceVariant}
            />

            <Text variant="titleMedium" style={styles.emptyTitle}>
              No contacts found
            </Text>

            <Text
              variant="bodyMedium"
              style={[
                styles.emptyText,
                {
                  color: theme.colors.onSurfaceVariant,
                },
              ]}
            >
              Try searching with a different name or phone number.
            </Text>
          </View>
        }
      />
    </View>
  );
}

/*
 * Get initials for avatar.
 */
function getInitials(name) {
  if (!name) {
    return "?";
  }

  const words = name.trim().split(/\s+/);

  if (words.length === 1) {
    return words[0].substring(0, 2).toUpperCase();
  }

  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  searchBar: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    borderRadius: 24,
    borderWidth: 1,
    height: 48,
  },
  contactMenu: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },

  searchInput: {
    fontSize: 16,
    minHeight: 0,
    paddingVertical: 0,
    textAlignVertical: "center",
  },

  createGroupRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 12,
  },

  createGroupTextContainer: {
    flex: 1,
    marginLeft: 14,
  },

  countContainer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 4,
  },

  sectionHeader: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
  },

  sectionTitle: {
    fontWeight: "600",
    flex: 1,
  },

  sectionCount: {
    marginLeft: 8,
  },

  listContainer: {
    paddingBottom: 30,
  },

  contactRow: {
    minHeight: 72,
    paddingHorizontal: 20,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
  },

  contactInfo: {
    flex: 1,
    marginLeft: 14,
    marginRight: 8,
  },

  contactName: {
    fontWeight: "500",
  },

  phoneNumber: {
    marginTop: 2,
  },

  divider: {
    marginLeft: 86,
  },

  inviteButton: { borderRadius: 18, minWidth: 72, borderWidth: 1 },
  inviteButtonContent: { height: 34, paddingHorizontal: 4 },
  inviteButtonLabel: { fontSize: 13, lineHeight: 16, marginHorizontal: 4 },

  centerContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },

  permissionTitle: {
    textAlign: "center",
    marginTop: 20,
  },

  permissionText: {
    textAlign: "center",
    lineHeight: 24,
    marginTop: 10,
  },

  permissionButton: {
    marginTop: 24,
    borderRadius: 20,
  },

  permissionButtonContent: {
    height: 44,
  },

  loadingText: {
    marginTop: 14,
  },

  errorContainer: {
    marginHorizontal: 20,
    marginBottom: 8,
    alignItems: "center",
  },

  emptyListContainer: {
    flexGrow: 1,
  },

  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingBottom: 80,
  },

  emptyTitle: {
    marginTop: 16,
  },

  emptyText: {
    textAlign: "center",
    marginTop: 6,
    lineHeight: 21,
  },
});
