import { fetchWithDatabaseRetry } from "../../../utils/databaseRetry";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Searchbar, useTheme } from "react-native-paper";

import ChatRow from "../../../components/ChatRow";
import { API_URL } from "../../../constants/API";
import { defaultStyles } from "../../../constants/Styles";
import {
  getCachedChats,
  hydrateChatCache,
  setCachedChats,
} from "../../../services/chatCacheService";
import {
  handleSessionExpired,
  isJwtTokenExpired,
  isTokenExpiredError,
} from "../../../utils/authSession";
import { getItem } from "../../../utils/storage";

const SESSION_KEY = "user_session";
const PAGE_SIZE = 20;
const isWeb = Platform.OS === "web";

export default function ChatIndex() {
  const { colors } = useTheme();
  const router = useRouter();

  const initialCached = getCachedChats();
  const [chats, setChats] = useState(initialCached);
  const [loading, setLoading] = useState(initialCached.length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState("");
  const [currentUserId, setCurrentUserId] = useState(null);

  const offsetRef = useRef(initialCached.length);
  const isFetchingRef = useRef(false);
  const isFirstSearchMountRef = useRef(true);

  // loads a page of conversations for the chat list
  const fetchChatsPage = useCallback(
    async ({ reset = false, query = "" } = {}) => {
      if (isFetchingRef.current && !reset) return;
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
        setCurrentUserId(
          user?.userId ?? user?.USER_ID ?? user?.user_id ?? user?.id ?? null,
        );

        const currentOffset = reset ? 0 : offsetRef.current;
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(currentOffset),
        });
        if (query.trim()) {
          params.set("search", query.trim());
        }

        const response = await fetchWithDatabaseRetry(
          `${API_URL}/api/chats?${params.toString()}`,
          {
            method: "GET",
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

        const incoming = data.chats;
        setHasMore(
          data.hasMore !== undefined
            ? Boolean(data.hasMore)
            : incoming.length >= PAGE_SIZE,
        );

        if (reset) {
          offsetRef.current = incoming.length;
          setChats(incoming);
          if (!query.trim()) {
            setCachedChats(incoming);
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
            offsetRef.current = combined.length;
            return combined;
          });
        }
      } catch (err) {
        if (isTokenExpiredError(null, err?.message)) {
          await handleSessionExpired(router);
          return;
        }
        console.warn("Fetch chats warning:", err.message);
        setError(err.message || "Something went wrong.");
      } finally {
        isFetchingRef.current = false;
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [router],
  );

  useEffect(() => {
    if (getCachedChats().length === 0) {
      hydrateChatCache().then(() => {
        const hydrated = getCachedChats();
        if (hydrated.length > 0) {
          setChats(hydrated);
          offsetRef.current = hydrated.length;
          setLoading(false);
        }
      });
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (getCachedChats().length === 0 && chats.length === 0) {
        setLoading(true);
      }
      fetchChatsPage({ reset: true, query: searchQuery });
    }, [fetchChatsPage, searchQuery]),
  );

  useEffect(() => {
    if (isFirstSearchMountRef.current) {
      isFirstSearchMountRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      setLoading(true);
      fetchChatsPage({ reset: true, query: searchQuery });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, fetchChatsPage]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchChatsPage({ reset: true, query: searchQuery });
  }, [fetchChatsPage, searchQuery]);

  const onLoadMore = useCallback(() => {
    if (loading || refreshing || loadingMore || !hasMore) return;
    setLoadingMore(true);
    fetchChatsPage({ reset: false, query: searchQuery });
  }, [loading, refreshing, loadingMore, hasMore, fetchChatsPage, searchQuery]);

  const headerSearchBarOptions = useMemo(
    () => ({
      placeholder: "Search chats...",
      textColor: colors.onSurface,
      hintTextColor: colors.onSurfaceVariant,
      headerIconColor: colors.primary,
      barTintColor: colors.surfaceVariant,
      onChangeText: (event) => {
        const nextQuery =
          typeof event === "string" ? event : (event?.nativeEvent?.text ?? "");
        setSearchQuery(nextQuery);
      },
      onCancelButtonPress: () => setSearchQuery(""),
      onClose: () => setSearchQuery(""),
    }),
    [colors],
  );

  const renderItem = ({ item }) => (
    <ChatRow chat={item} currentUserId={currentUserId} />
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
          {searchQuery.trim()
            ? "No matching conversations."
            : "No conversations yet."}
        </Text>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Stack.Screen
        options={{
          title: "Chats",
          headerTitleAlign: "left",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onSurface,
          headerTitleStyle: {
            fontSize: 28,
            fontWeight: "700",
            color: colors.onSurface,
          },
          ...(!isWeb ? { headerSearchBarOptions } : {}),
        }}
      />

      {isWeb ? (
        <Searchbar
          icon="magnify"
          clearIcon="close"
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search chats..."
          mode="bar"
          elevation={0}
          style={[
            styles.webSearchBar,
            { backgroundColor: colors.surfaceVariant },
          ]}
          inputStyle={styles.webSearchInput}
          iconColor={colors.onSurfaceVariant}
          placeholderTextColor={colors.onSurfaceVariant}
        />
      ) : null}

      {loading && chats.length === 0 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={chats}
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
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webSearchBar: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 8,
    borderRadius: 12,
    height: 46,
  },
  webSearchInput: {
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
