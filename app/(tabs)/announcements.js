import {
  useIsFocused,
  useNavigationContainerRef,
  useRouter,
} from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import {
  ActivityIndicator,
  Button,
  Snackbar,
  Text,
  useTheme,
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import AppIcon from "../../components/AppIcon";
import { useNotificationRefresh } from "../../hooks/useNotificationRefresh";
import {
  fetchAnnouncements,
  openNotification,
} from "../../services/notificationInbox";

const kinds = {
  NOTICE: { label: "Notice", icon: "megaphone-outline" },
  ANNOUNCEMENT: { label: "Announcement", icon: "megaphone-outline" },
  ASSIGNMENT: { label: "Assignment", icon: "document-text-outline" },
  ASSIGNMENT_REMINDER: { label: "Assignment reminder", icon: "alarm" },
};

// announcements screen
export default function AnnouncementsPage() {
  const { colors } = useTheme();
  const router = useRouter();
  const navigation = useNavigationContainerRef();
  const focused = useIsFocused();
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [revision, setRevision] = useState(0);

  // loads announcements for the selected view
  const load = useCallback(async (signal) => {
    try {
      const notifications = await fetchAnnouncements(signal);
      if (signal.aborted) return;
      setItems(notifications);
      setError("");
    } catch (failure) {
      if (!signal.aborted)
        setError(failure.message || "Unable to load announcements.");
    } finally {
      if (!signal.aborted) setRefreshing(false);
    }
  }, []);
  useNotificationRefresh(load, { enabled: focused, refreshKey: revision });

  // reloads the announcements list
  const refresh = () => {
    setRefreshing(true);
    setRevision((value) => value + 1);
  };

  // opens the dedicated page showing all items, then marks the row read
  const openItem = (item) =>
    openNotification(
      router,
      item,
      (failure) => {
        setReadError(failure?.message || "Unable to mark notification read.");
      },
      { showAll: true, navigation },
    );

  return (
    <SafeAreaView style={styles.screen} edges={["left", "right"]}>
      <View style={styles.content}>
        {error ? (
          <View style={styles.empty}>
            <Text accessibilityRole="alert">{error}</Text>
            <Button onPress={refresh}>Retry</Button>
          </View>
        ) : items === null ? (
          <ActivityIndicator style={styles.empty} />
        ) : (
          <FlatList
            data={items}
            refreshing={refreshing}
            onRefresh={refresh}
            keyExtractor={(item) => String(item.notificationId)}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
                No notifications
              </Text>
            }
            renderItem={({ item }) => {
              const kind = kinds[item.type] || kinds.ANNOUNCEMENT;
              const unread = item.isRead !== "Y";
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${unread ? "Unread " : ""}${kind.label}, ${item.title}, ${item.body}`}
                  onPress={() => openItem(item)}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      backgroundColor: pressed
                        ? colors.surfaceVariant
                        : colors.surface,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.icon,
                      { backgroundColor: colors.secondaryContainer },
                    ]}
                  >
                    <AppIcon
                      name={kind.icon}
                      size={22}
                      color={colors.onSecondaryContainer}
                    />
                  </View>
                  <View style={styles.details}>
                    <Text
                      variant="labelMedium"
                      style={{ color: colors.primary }}
                    >
                      {kind.label}
                    </Text>
                    <Text variant="titleMedium" numberOfLines={1}>
                      {item.title}
                    </Text>
                    {!!item.body && (
                      <Text
                        variant="bodyMedium"
                        numberOfLines={3}
                        style={{ color: colors.onSurfaceVariant }}
                      >
                        {item.body}
                      </Text>
                    )}
                  </View>
                  {unread && (
                    <View
                      style={[styles.dot, { backgroundColor: colors.primary }]}
                    />
                  )}
                </Pressable>
              );
            }}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
          />
        )}
      </View>
      <Snackbar visible={!!readError} onDismiss={() => setReadError("")}>
        {readError}
      </Snackbar>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flex: 1,
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
    paddingHorizontal: 16,
  },
  empty: { marginTop: 36, alignItems: "center", textAlign: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    padding: 12,
    gap: 12,
    marginBottom: 8,
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  details: { flex: 1, gap: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});