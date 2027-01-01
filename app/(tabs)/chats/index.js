import { getAppSettings } from "../../../utils/appSettingsContext";
import { fetchWithDatabaseRetry } from "../../../utils/databaseRetry";
import { useFocusEffect, useRouter } from "expo-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Searchbar, useTheme } from "react-native-paper";

import ChatRow from "../../../components/ChatRow";
import { API_URL } from "../../../constants/API";
import { defaultStyles } from "../../../constants/Styles";
import { useSocket } from "../../../hooks/useSocket";
import {
  getCachedChats,
  restoreWebChatCache,
  setCachedChats,
  warmRecentChats,
} from "../../../services/chatCacheService";
import {
  handleSessionExpired,
  isJwtTokenExpired,
  isTokenExpiredError,
} from "../../../utils/authSession";
import { patchChatPreview } from "../../../utils/chatPreview.mjs";
import { getItem } from "../../../utils/storage";

const SESSION_KEY = "user_session";
const PAGE_SIZE = 20;
const CHAT_CATEGORIES = [
  { value: "all", label: "All", empty: "No conversations yet." },
  { value: "unread", label: "Unread", empty: "No unread chats." },
  { value: "groups", label: "Groups", empty: "No group chats yet." },
];

// shows the chat list and category filters
export default function ChatIndex() {
  const { colors } = useTheme();
  const router = useRouter();
  const socket = useSocket();

  const initialCached = getCachedChats();
  const [chats, setChats] = useState(initialCached);
  const visibleChats = useRef(chats);
  useLayoutEffect(() => {
    visibleChats.current = chats;
  }, [chats]);
  const viewerId = useRef(null);
  const [loading, setLoading] = useState(initialCached.length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [category, setCategory] = useState(CHAT_CATEGORIES[0]);
  const [error, setError] = useState("");
  const [currentUserId, setCurrentUserId] = useState(null);
  const [presence, setPresence] = useState({});

  const offsetRef = useRef(initialCached.length);
  const isFetchingRef = useRef(false);
  const activeRequest = useRef(null);
  const warmupTimer = useRef(null);
  const warmedToken = useRef(null);
  const listEvents = useRef(null);

  // loads a page of conversations for the chat list
  const fetchChatsPage = useCallback(
    async ({ reset = false, query = "" } = {}) => {
      if (isFetchingRef.current && !reset) return;
      activeRequest.current?.abort();
      const controller = new AbortController();
      activeRequest.current = controller;
      isFetchingRef.current = true;

      try {
        setError("");

        if (!API_URL) {
          throw new Error("API URL is not configured.");
        }

        const sessionData = await getItem(SESSION_KEY);
        if (!sessionData) {
          await handleSessionExpired(router);
          return;
        }

        let session;
        try {
          session = JSON.parse(sessionData);
        } catch {
          await handleSessionExpired(router);
          return;
        }

        if (!session?.token || isJwtTokenExpired(session.token)) {
          await handleSessionExpired(router);
          return;
        }

        const user = session.user;
        viewerId.current =
          user?.userId ?? user?.USER_ID ?? user?.user_id ?? user?.id ?? null;
        setCurrentUserId(viewerId.current);
        restoreWebChatCache(viewerId.current);
        if (
          reset &&
          !query.trim() &&
          category.value === "all" &&
          !visibleChats.current.length
        ) {
          const cached = getCachedChats();
          if (cached.length) {
            setChats(cached);
            offsetRef.current = cached.length;
            setLoading(false);
          }
        }

        const currentOffset = reset ? 0 : offsetRef.current;
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(currentOffset),
        });
        if (query.trim()) {
          params.set("search", query.trim());
        }
        if (category.value !== "all") {
          params.set("category", category.value);
        }

        const response = await fetchWithDatabaseRetry(
          `${API_URL}/api/chats?${params.toString()}`,
          {
            method: "GET",
            signal: controller.signal,
            headers: {
              Authorization: `Bearer ${session.token}`,
              "Content-Type": "application/json",
            },
          },
        );

        const responseText = await response.text();
        let data = {};
        try {
          data = responseText ? JSON.parse(responseText) : {};
        } catch {}

        const apiErrorMessage = data.error || data.message || "";

        if (!response.ok) {
          if (isTokenExpiredError(response.status, apiErrorMessage)) {
            await handleSessionExpired(router);
            return;
          }
          throw new Error(
            apiErrorMessage ||
              `Failed to fetch conversations. HTTP ${response.status}`,
          );
        }

        if (!Array.isArray(data.chats)) {
          throw new Error(
            "The server returned an invalid conversations response.",
          );
        }

        if (controller.signal.aborted) return;
        const incoming = data.chats;
        setHasMore(
          data.hasMore !== undefined
            ? Boolean(data.hasMore)
            : incoming.length >= PAGE_SIZE,
        );

        if (reset) {
          offsetRef.current = incoming.length;
          setChats(incoming);
          if (!query.trim() && category.value === "all") {
            setCachedChats(incoming);
            if (
              getAppSettings().preloadChats &&
              warmedToken.current !== session.token
            ) {
              clearTimeout(warmupTimer.current);
              warmupTimer.current = setTimeout(() => {
                if (!getAppSettings().preloadChats) return;
                warmedToken.current = session.token;
                void warmRecentChats(incoming, session.token);
              }, 500);
            }
          }
        } else {
          setChats((prev) => {
            const seen = new Set(
              prev.map((c) => String(c.CHAT_ID ?? c.chat_id)),
            );
            const uniqueNew = incoming.filter(
              (c) => !seen.has(String(c.CHAT_ID ?? c.chat_id)),
            );
            const combined = [...prev, ...uniqueNew];
            return combined;
          });
          offsetRef.current = currentOffset + incoming.length;
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (isTokenExpiredError(null, err?.message)) {
          await handleSessionExpired(router);
          return;
        }
        console.warn("Fetch chats warning:", err.message);
        setError(err.message || "Something went wrong.");
      } finally {
        if (activeRequest.current === controller) {
          isFetchingRef.current = false;
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [category, router],
  );

  useFocusEffect(
    useCallback(() => {
      let timer;
      let running = false;
      let refreshQueued = false;
      let focused = true;

      // coalesce socket updates and apply the server's latest ordering
      const refresh = async () => {
        if (running) {
          refreshQueued = true;
          return;
        }
        running = true;
        do {
          refreshQueued = false;
          await fetchChatsPage({ reset: true, query: searchQuery });
        } while (focused && refreshQueued);
        running = false;
      };
      const scheduleRefresh = () => {
        clearTimeout(timer);
        timer = setTimeout(refresh, 150);
      };
      const onChatChanged = (event) => {
        if (
          !event?.messageId ||
          !viewerId.current ||
          searchQuery.trim() ||
          category.value !== "all" ||
          isFetchingRef.current
        ) {
          scheduleRefresh();
          return;
        }
        const patched = patchChatPreview(
          visibleChats.current,
          event,
          viewerId.current,
        );
        if (!patched) {
          scheduleRefresh();
          return;
        }
        visibleChats.current = patched;
        setChats(patched);
        setCachedChats(patched);
      };
      scheduleRefresh();
      listEvents.current = { onChatChanged, scheduleRefresh };
      return () => {
        focused = false;
        listEvents.current = null;
        clearTimeout(timer);
        clearTimeout(warmupTimer.current);
        activeRequest.current?.abort();
      };
    }, [category.value, fetchChatsPage, searchQuery]),
  );

  useEffect(() => {
    if (!socket) return;
    const onStatus = ({ userId, status }) => {
      if (userId != null) {
        setPresence((previous) => ({
          ...previous,
          [userId]: status === "ONLINE",
        }));
      }
    };
    let reconnect = false;
    const resetPresence = () => {
      reconnect = true;
      setPresence({});
    };
    const onConnect = () => {
      if (reconnect) listEvents.current?.scheduleRefresh();
      reconnect = false;
    };
    const onChatChanged = (event) => listEvents.current?.onChatChanged(event);
    socket.on("user_status", onStatus);
    socket.on("disconnect", resetPresence);
    socket.on("connect", onConnect);
    socket.on("chat_list_changed", onChatChanged);
    return () => {
      socket.off("user_status", onStatus);
      socket.off("disconnect", resetPresence);
      socket.off("connect", onConnect);
      socket.off("chat_list_changed", onChatChanged);
    };
  }, [socket]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchChatsPage({ reset: true, query: searchQuery });
  }, [fetchChatsPage, searchQuery]);

  const onLoadMore = useCallback(() => {
    if (loading || refreshing || loadingMore || !hasMore) return;
    setLoadingMore(true);
    fetchChatsPage({ reset: false, query: searchQuery });
  }, [loading, refreshing, loadingMore, hasMore, fetchChatsPage, searchQuery]);

  // selects category
  function selectCategory(nextCategory) {
    if (category === nextCategory) return;
    // prevent the previous category or cached page from filling the new list
    activeRequest.current?.abort();
    activeRequest.current = null;
    setChats([]);
    setLoading(true);
    setCategory(nextCategory);
  }

  const renderItem = ({ item }) => (
    <ChatRow
      chat={item}
      currentUserId={currentUserId}
      online={presence[item.otherUser?.userId ?? item.OTHER_USER_ID]}
    />
  );

  const renderEmpty = () => {
    if (loading) return null;

    if (error) {
      return (
        <View style={styles.messageContainer}>
          <Text style={{ color: colors.error, textAlign: "center" }}>
            {error}
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.messageContainer}>
        <Text style={{ color: colors.onSurfaceVariant }}>
          {searchQuery.trim() ? "No matching conversations." : category.empty}
        </Text>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Searchbar
        icon="magnify"
        clearIcon="close"
        value={searchQuery}
        onChangeText={setSearchQuery}
        accessibilityLabel="Search chats"
        placeholder="Search chats"
        mode="bar"
        elevation={0}
        style={[
          styles.searchBar,
          {
            backgroundColor: colors.surface,
            borderColor: colors.outlineVariant,
          },
        ]}
        inputStyle={styles.searchInput}
        iconColor={colors.onSurfaceVariant}
        placeholderTextColor={colors.onSurfaceVariant}
      />
      <View style={styles.categories} accessibilityRole="tablist">
        {CHAT_CATEGORIES.map((item) => {
          const selected = category === item;
          return (
            <Pressable
              key={item.value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => selectCategory(item)}
              style={({ pressed }) => [
                styles.category,
                {
                  backgroundColor: selected
                    ? colors.primaryContainer
                    : pressed
                      ? colors.surfaceVariant
                      : colors.surface,
                  borderColor: selected
                    ? colors.primary
                    : colors.outlineVariant,
                },
              ]}
            >
              <Text
                style={[
                  styles.categoryLabel,
                  {
                    color: selected
                      ? colors.onPrimaryContainer
                      : colors.onSurfaceVariant,
                  },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading && chats.length === 0 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={chats}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          renderItem={renderItem}
          keyExtractor={(item, index) =>
            item.CHAT_ID != null ? String(item.CHAT_ID) : String(index)
          }
          ItemSeparatorComponent={() => (
            <View
              style={[
                defaultStyles.separator,
                { marginLeft: 90, backgroundColor: colors.border },
              ]}
            />
          )}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 40 }}
          onEndReached={onLoadMore}
          onEndReachedThreshold={0.3}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator
                size="small"
                color={colors.primary}
                style={{ paddingVertical: 16 }}
              />
            ) : null
          }
          ListEmptyComponent={renderEmpty}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  categories: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 4,
  },
  category: {
    borderWidth: 1,
    borderRadius: 24,
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 15,
    paddingVertical: 6,
  },
  categoryLabel: { fontSize: 14, fontWeight: "600" },
  container: {
    flex: 1,
  },
  searchBar: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 8,
    borderRadius: 24,
    borderWidth: 1,
    height: 48,
  },
  searchInput: {
    fontSize: 15,
    minHeight: 0,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  messageContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
});
