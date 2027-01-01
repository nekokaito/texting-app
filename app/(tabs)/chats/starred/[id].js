import { fetchWithDatabaseRetry } from "../../../../utils/databaseRetry";
import AppIcon from "../../../../components/AppIcon";
import { Image as ExpoImage } from "expo-image";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button, Surface, useTheme } from "react-native-paper";

import MediaViewerModal from "../../../../components/chat/MediaViewerModal";
import { API_URL } from "../../../../constants/API";
import {
  handleSessionExpired,
  isTokenExpiredError,
} from "../../../../utils/authSession";
import {
  getProxyMediaUrl,
  openDocumentInApp,
} from "../../../../utils/mediaUtils";
import { getItem } from "../../../../utils/storage";
import { splitForwardedAnnouncement } from "../../../../utils/announcementMessage.mjs";

const PAGE_SIZE = 10;

// extracts the original url from a media link
function unwrapMediaUrl(rawUrl) {
  const str = String(rawUrl || "").trim();
  if (!str) return "";
  const match = str.match(/[?&]url=([^&]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  return str;
}

// gets video thumbnail url
function getVideoThumbnailUrl(originalUrl) {
  const cleanUrl = unwrapMediaUrl(originalUrl).split("?")[0];
  if (!cleanUrl) return originalUrl;
  const lastSlashIdx = cleanUrl.lastIndexOf("/");
  const basePath = lastSlashIdx >= 0 ? cleanUrl.slice(0, lastSlashIdx + 1) : "";
  const leaf = lastSlashIdx >= 0 ? cleanUrl.slice(lastSlashIdx + 1) : cleanUrl;
  if (!leaf) return cleanUrl;
  const jpgLeaf = /\.[a-zA-Z0-9]{2,5}$/.test(leaf)
    ? leaf.replace(/\.[a-zA-Z0-9]{2,5}$/, ".jpg")
    : `${leaf}.jpg`;
  return `${basePath}${jpgLeaf}`;
}

// formats starred timestamp
function formatStarredTimestamp(dateValue) {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return "";
  const datePart = d.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${datePart} • ${timePart}`;
}

// chat starred messages screen
export default function ChatStarredMessagesPage() {
  const { id } = useLocalSearchParams();
  return <StarredMessagesPage chatId={Array.isArray(id) ? id[0] : id} />;
}

// starred messages screen
export function StarredMessagesPage({ chatId }) {
  const router = useRouter();
  const { colors } = useTheme();

  const [items, setItems] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [unstarringId, setUnstarringId] = useState(null);

  const loadingMoreRef = useRef(false);

  const [viewerVisible, setViewerVisible] = useState(false);
  const [activeMedia, setActiveMedia] = useState({
    url: "",
    resolvedUri: "",
    type: "image",
    name: "",
    aspectRatio: 16 / 9,
  });

  // loads starred messages one page at a time
  const fetchStarredPage = useCallback(
    async ({ cursor = null, append = false } = {}) => {
      const path =
        chatId == null
          ? "/api/chats/starred"
          : `/api/chats/${encodeURIComponent(chatId)}/starred`;
      if (append && loadingMoreRef.current) return;

      try {
        if (append) {
          loadingMoreRef.current = true;
          setLoadingMore(true);
        } else {
          setLoadError("");
          setLoading(true);
        }

        const rawSession = await getItem("user_session");
        const token = rawSession ? JSON.parse(rawSession)?.token : null;
        if (!token) {
          await handleSessionExpired(router);
          return;
        }

        const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
        if (cursor) {
          query.set("beforeStarId", String(cursor));
        }

        const res = await fetchWithDatabaseRetry(
          `${API_URL}${path}?${query.toString()}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json",
            },
          },
        );

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (isTokenExpiredError(res.status, data?.error)) {
            await handleSessionExpired(router);
            return;
          }
          throw new Error(data?.error || "Failed to load starred messages.");
        }

        const incoming = Array.isArray(data.messages) ? data.messages : [];

        setItems((prev) => {
          if (!append) return incoming;
          const seen = new Set(prev.map((m) => String(m.STAR_ID)));
          const deduped = incoming.filter((m) => !seen.has(String(m.STAR_ID)));
          return [...prev, ...deduped];
        });

        setHasMore(Boolean(data.hasMore));
        setNextCursor(data.nextCursor ?? null);
      } catch (err) {
        setLoadError(err.message || "Could not load starred messages.");
      } finally {
        if (append) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        } else {
          setLoading(false);
        }
      }
    },
    [chatId, router],
  );

  useFocusEffect(
    useCallback(() => {
      fetchStarredPage({ cursor: null, append: false });
    }, [fetchStarredPage]),
  );

  // loads the next page of starred messages
  const handleLoadMore = () => {
    if (!hasMore || loading || loadingMore || !nextCursor) return;
    fetchStarredPage({ cursor: nextCursor, append: true });
  };

  const handleUnstar = async (messageId) => {
    if (!messageId || unstarringId === messageId) return;

    try {
      setUnstarringId(messageId);
      const rawSession = await getItem("user_session");
      const token = rawSession ? JSON.parse(rawSession)?.token : null;
      if (!token) {
        await handleSessionExpired(router);
        return;
      }

      const res = await fetch(`${API_URL}/api/messages/${messageId}/star`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (isTokenExpiredError(res.status, data?.error)) {
          await handleSessionExpired(router);
          return;
        }
        throw new Error(data?.error || "Could not update star status.");
      }

      if (!data.starred) {
        setItems((prev) =>
          prev.filter((m) => String(m.MESSAGE_ID) !== String(messageId)),
        );
      }
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to unstar message.");
    } finally {
      setUnstarringId(null);
    }
  };

  // renders attachment
  const renderAttachment = (att, index, msgType) => {
    const canonicalUrl = unwrapMediaUrl(att.URL) || att.URL;
    const rawType = String(att.FILE_TYPE || "").toLowerCase();
    const isVideo =
      String(msgType || "").toUpperCase() === "VIDEO" ||
      rawType.startsWith("video/") ||
      /\.(mp4|mov|m4v|webm|mkv)(\?|$)/i.test(String(canonicalUrl));
    const isImage =
      !isVideo &&
      (String(msgType || "").toUpperCase() === "IMAGE" ||
        rawType.startsWith("image/") ||
        /\.(jpg|jpeg|png|gif|webp|heic)(\?|$)/i.test(String(canonicalUrl)));

    if (isImage || isVideo) {
      const thumbSource = isVideo
        ? getVideoThumbnailUrl(canonicalUrl)
        : canonicalUrl;
      const displayUri = getProxyMediaUrl(
        thumbSource,
        att.FILE_NAME || "media",
      );
      const fullUri = getProxyMediaUrl(canonicalUrl, att.FILE_NAME || "media");

      return (
        <Pressable
          key={att.ATTACHMENT_ID ?? index}
          style={styles.mediaPreviewBox}
          onPress={() => {
            setActiveMedia({
              url: canonicalUrl,
              resolvedUri: String(fullUri),
              type: isVideo ? "video" : "image",
              name: att.FILE_NAME || (isVideo ? "Video" : "Photo"),
              aspectRatio: isVideo ? 9 / 16 : 16 / 9,
            });
            setViewerVisible(true);
          }}
        >
          <ExpoImage
            source={{ uri: String(displayUri) }}
            style={styles.mediaPreviewImg}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
          {isVideo && (
            <View style={styles.videoBadge}>
              <AppIcon name="play" size={16} color="#FFFFFF" />
            </View>
          )}
        </Pressable>
      );
    }

    return (
      <Pressable
        key={att.ATTACHMENT_ID ?? index}
        style={[styles.docChip, { backgroundColor: colors.secondaryContainer }]}
        onPress={() =>
          openDocumentInApp(canonicalUrl, att.FILE_NAME || "Document")
        }
      >
        <AppIcon
          name="document-text-outline"
          size={18}
          color={colors.onSecondaryContainer}
        />
        <Text
          numberOfLines={1}
          style={[styles.docChipText, { color: colors.onSecondaryContainer }]}
        >
          {att.FILE_NAME || "Attachment"}
        </Text>
      </Pressable>
    );
  };

  // renders starred item
  const renderStarredItem = ({ item }) => {
    const senderName = item.SENDER_FULL_NAME || item.SENDER_USERNAME || "User";
    const isForwarded = item.IS_FORWARDED === "Y";
    const { content, origin } = isForwarded
      ? splitForwardedAnnouncement(item.MESSAGE_TEXT)
      : { content: item.MESSAGE_TEXT };
    const isEdited = item.IS_EDITED === "Y";
    const attachments = Array.isArray(item.ATTACHMENTS) ? item.ATTACHMENTS : [];

    return (
      <Surface
        elevation={1}
        style={[styles.card, { backgroundColor: colors.surface }]}
      >
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.senderName, { color: colors.primary }]}>
              {senderName}
            </Text>
            <Text
              style={[styles.timestamp, { color: colors.onSurfaceVariant }]}
            >
              {formatStarredTimestamp(item.SENT_AT)}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Unstar message"
            hitSlop={10}
            onPress={() => handleUnstar(item.MESSAGE_ID)}
            style={styles.starBtn}
          >
            {unstarringId === item.MESSAGE_ID ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <AppIcon name="star" size={20} color="#F59E0B" />
            )}
          </Pressable>
        </View>

        {(isForwarded || isEdited) && (
          <View style={styles.tagRow}>
            {isForwarded && (
              <View style={styles.tagChip}>
                <AppIcon
                  name="arrow-redo-outline"
                  size={12}
                  color={colors.onSurfaceVariant}
                />
                <Text
                  style={[styles.tagText, { color: colors.onSurfaceVariant }]}
                >
                  Forwarded
                </Text>
              </View>
            )}
            {isEdited && (
              <Text
                style={[styles.tagText, { color: colors.onSurfaceVariant }]}
              >
                Edited
              </Text>
            )}
          </View>
        )}

        {attachments.map((att, idx) =>
          renderAttachment(att, idx, item.MESSAGE_TYPE),
        )}

        {!!content && (
          <Text
            selectable
            style={[styles.messageBody, { color: colors.onSurface }]}
          >
            {content}
          </Text>
        )}
        {chatId == null && (
          <Button compact onPress={() => router.push(`/chats/${item.CHAT_ID}`)}>
            Open chat
          </Button>
        )}
        {!!origin && (
          <Text style={[styles.tagText, { color: colors.onSurfaceVariant }]}>
            {origin.author} · {origin.group}
          </Text>
        )}
      </Surface>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Stack.Screen
        options={{
          title: "Starred Messages",
          headerBackTitleVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onBackground,
        }}
      />

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.emptyText, { color: colors.onSurfaceVariant }]}>
            Loading starred messages...
          </Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item, idx) =>
            String(item.STAR_ID ?? item.MESSAGE_ID ?? idx)
          }
          renderItem={renderStarredItem}
          contentContainerStyle={styles.listContent}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.35}
          ListFooterComponent={
            loadError ? (
              <View style={styles.centerBox}>
                <Text accessibilityRole="alert" style={{ color: colors.error }}>
                  {loadError}
                </Text>
                <Button onPress={() => fetchStarredPage()}>Retry</Button>
              </View>
            ) : loadingMore ? (
              <View style={{ paddingVertical: 16, alignItems: "center" }}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            loadError ? null : (
              <View style={styles.centerBox}>
                <AppIcon
                  name="star-outline"
                  size={46}
                  color={colors.onSurfaceVariant}
                />
                <Text
                  style={[styles.emptyTitle, { color: colors.onBackground }]}
                >
                  No Starred Messages
                </Text>
                <Text
                  style={[styles.emptyText, { color: colors.onSurfaceVariant }]}
                >
                  Long-press a message and tap Star to save it here.
                </Text>
              </View>
            )
          }
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        />
      )}

      <MediaViewerModal
        visible={viewerVisible}
        mediaUrl={activeMedia.url}
        resolvedUri={activeMedia.resolvedUri}
        mediaType={activeMedia.type}
        fileName={activeMedia.name}
        aspectRatio={activeMedia.aspectRatio}
        onClose={() => setViewerVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  listContent: {
    padding: 14,
    gap: 12,
    flexGrow: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    marginTop: 12,
  },
  emptyText: {
    fontSize: 14,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 20,
  },
  card: {
    borderRadius: 12,
    padding: 14,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  senderName: {
    fontSize: 14,
    fontWeight: "700",
  },
  timestamp: {
    fontSize: 11.5,
    marginTop: 1,
  },
  starBtn: {
    padding: 4,
  },
  tagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  tagChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  tagText: {
    fontSize: 11.5,
    fontStyle: "italic",
  },
  messageBody: {
    fontSize: 15,
    lineHeight: 21,
  },
  mediaPreviewBox: {
    height: 170,
    borderRadius: 10,
    overflow: "hidden",
    marginBottom: 8,
    backgroundColor: "#000000",
    position: "relative",
  },
  mediaPreviewImg: {
    width: "100%",
    height: "100%",
  },
  videoBadge: {
    position: "absolute",
    top: "50%",
    left: "50%",
    marginTop: -18,
    marginLeft: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  docChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 8,
  },
  docChipText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "600",
  },
});
