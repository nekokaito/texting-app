import { fetchWithDatabaseRetry } from "../../../../utils/databaseRetry";
import AppIcon from "../../../../components/AppIcon";
import { Image as ExpoImage } from "expo-image";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image as RNImage,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";

import MediaViewerModal from "../../../../components/chat/MediaViewerModal";
import { API_URL } from "../../../../constants/API";
import {
  getCachedAspectRatio,
  setCachedAspectRatio,
} from "../../../../services/chatCacheService";
import {
  handleSessionExpired,
  isTokenExpiredError,
} from "../../../../utils/authSession";
import {
  getProxyMediaUrl,
  openDocumentInApp,
} from "../../../../utils/mediaUtils";
import { getItem } from "../../../../utils/storage";

const SCREEN_WIDTH = Dimensions.get("window").width;
const GRID_GAP = 3;
const TILE_SIZE = Math.floor((SCREEN_WIDTH - GRID_GAP * 2) / 3);

const TABS = [
  { key: "media", label: "Media", icon: "images-outline" },
  { key: "links", label: "Links", icon: "link-outline" },
  { key: "docs", label: "Docs", icon: "document-text-outline" },
];

const VIDEO_EXT_REGEX =
  /\.(mp4|mov|m4v|webm|mkv|avi|3gp|3g2|wmv|flv|mpeg|mpg|ts|hevc)(\?|$)/i;
const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|gif|webp|heic|heif|bmp|svg)(\?|$)/i;
const DOC_EXT_REGEX =
  /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|rtf|odt|ods|odp|zip|rar|7z)(\?|$)/i;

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

// prepares an image url for display
function toDisplayableImageUrl(rawUrl, fileName = "") {
  const clean = unwrapMediaUrl(rawUrl) || String(rawUrl || "").trim();
  if (!clean) return clean;

  const isHeic = /\.(heic|heif)(\?|$)/i.test(`${clean} ${fileName}`);
  if (
    /res\.cloudinary\.com\/[^/]+\/image\/upload\//i.test(clean) &&
    (Platform.OS === "web" || isHeic)
  ) {
    let transformed = clean;
    if (!/\/image\/upload\/[^/]*f_(jpg|auto|png|webp)/i.test(transformed)) {
      transformed = transformed.replace(
        /\/image\/upload\//i,
        "/image/upload/f_jpg,q_auto/",
      );
    }
    transformed = transformed.replace(/\.(heic|heif)(\?|$)/i, ".jpg$2");
    return transformed;
  }

  return clean;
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

// classifies media attachment
function classifyMediaAttachment(item) {
  const canonicalUrl = unwrapMediaUrl(item?.URL) || String(item?.URL || "");
  const fileName = String(item?.FILE_NAME || "");
  const rawType = String(item?.FILE_TYPE || "").toLowerCase();
  const msgType = String(item?.MESSAGE_TYPE || "").toUpperCase();

  // Explicitly exclude PDFs and documents from the Media tab
  if (
    msgType === "DOCUMENT" ||
    rawType === "application/pdf" ||
    rawType.startsWith("application/") ||
    rawType.startsWith("text/") ||
    DOC_EXT_REGEX.test(canonicalUrl) ||
    DOC_EXT_REGEX.test(fileName)
  ) {
    return { isGenuineMedia: false, isVideo: false };
  }

  const isVideo =
    msgType === "VIDEO" ||
    rawType.startsWith("video/") ||
    /\/video\/upload\//i.test(canonicalUrl) ||
    VIDEO_EXT_REGEX.test(canonicalUrl) ||
    VIDEO_EXT_REGEX.test(fileName);

  const isImage =
    !isVideo &&
    (msgType === "IMAGE" ||
      rawType.startsWith("image/") ||
      IMAGE_EXT_REGEX.test(canonicalUrl) ||
      IMAGE_EXT_REGEX.test(fileName));

  return {
    isGenuineMedia: Boolean(canonicalUrl) && (isVideo || isImage),
    isVideo,
  };
}

// formats file size for display
function formatBytes(bytes) {
  const num = Number(bytes);
  if (!num || num <= 0) return "";
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

// formats short date
function formatShortDate(dateValue) {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// chat shared resources screen
export default function ChatSharedResourcesPage() {
  const { id, tab } = useLocalSearchParams();
  const chatId = Array.isArray(id) ? id[0] : id;
  const initialTab = Array.isArray(tab) ? tab[0] : tab;

  const router = useRouter();
  const { colors } = useTheme();

  const [activeTab, setActiveTab] = useState(
    TABS.some((t) => t.key === initialTab) ? initialTab : "media",
  );
  const [loading, setLoading] = useState(true);
  const [media, setMedia] = useState([]);
  const [links, setLinks] = useState([]);
  const [docs, setDocs] = useState([]);
  const [openingDocId, setOpeningDocId] = useState(null);

  const [viewerVisible, setViewerVisible] = useState(false);
  const [activeMedia, setActiveMedia] = useState({
    url: "",
    resolvedUri: "",
    type: "image",
    name: "",
    aspectRatio: 9 / 16,
  });

  // loads the media, documents, and links shared in the chat
  const loadSharedResources = useCallback(async () => {
    if (!chatId) return;

    try {
      setLoading(true);
      const rawSession = await getItem("user_session");
      const token = rawSession ? JSON.parse(rawSession)?.token : null;
      if (!token) {
        await handleSessionExpired(router);
        return;
      }

      const res = await fetchWithDatabaseRetry(
        `${API_URL}/api/chats/${chatId}/shared-resources`,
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
        throw new Error(data?.error || "Failed to load shared resources.");
      }

      const rawMedia = Array.isArray(data.media) ? data.media : [];
      const genuineMedia = rawMedia
        .filter((item) => classifyMediaAttachment(item).isGenuineMedia)
        .slice(0, 10);

      setMedia(genuineMedia);
      setLinks(Array.isArray(data.links) ? data.links.slice(0, 15) : []);
      setDocs(Array.isArray(data.docs) ? data.docs.slice(0, 10) : []);
    } catch (err) {
      Alert.alert(
        "Error",
        err.message || "Unable to load media, links & docs.",
      );
    } finally {
      setLoading(false);
    }
  }, [chatId, router]);

  useEffect(() => {
    loadSharedResources();
  }, [loadSharedResources]);

  // opens link
  const handleOpenLink = async (url) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert("Invalid Link", "Cannot open this URL on your device.");
      }
    } catch {
      Alert.alert("Error", "Unable to open the link.");
    }
  };

  // opens the selected shared document
  const handleOpenDoc = async (docItem) => {
    const key = docItem.ATTACHMENT_ID ?? docItem.MESSAGE_ID;
    if (openingDocId === key) return;
    try {
      setOpeningDocId(key);
      await openDocumentInApp(docItem.URL, docItem.FILE_NAME || "Document");
    } finally {
      setOpeningDocId(null);
    }
  };

  // opens media tile
  const handleOpenMediaTile = (item, canonicalUrl, fullUri, isVideo) => {
    const fileName = item.FILE_NAME || (isVideo ? "Video" : "Photo");

    if (isVideo) {
      setActiveMedia({
        url: canonicalUrl,
        resolvedUri: String(fullUri),
        type: "video",
        name: fileName,
        aspectRatio: 9 / 16,
      });
      setViewerVisible(true);
      return;
    }

    const cachedRatio = getCachedAspectRatio(canonicalUrl);
    if (cachedRatio) {
      setActiveMedia({
        url: canonicalUrl,
        resolvedUri: String(fullUri),
        type: "image",
        name: fileName,
        aspectRatio: cachedRatio,
      });
      setViewerVisible(true);
      return;
    }

    RNImage.getSize(
      String(fullUri),
      (w, h) => {
        const ratio = w && h ? w / h : 9 / 16;
        setCachedAspectRatio(canonicalUrl, ratio);
        setActiveMedia({
          url: canonicalUrl,
          resolvedUri: String(fullUri),
          type: "image",
          name: fileName,
          aspectRatio: ratio,
        });
        setViewerVisible(true);
      },
      () => {
        setActiveMedia({
          url: canonicalUrl,
          resolvedUri: String(fullUri),
          type: "image",
          name: fileName,
          aspectRatio: 9 / 16,
        });
        setViewerVisible(true);
      },
    );
  };

  // renders media item
  const renderMediaItem = ({ item }) => {
    const { isVideo } = classifyMediaAttachment(item);
    const rawCanonical = unwrapMediaUrl(item.URL) || item.URL;
    const canonicalUrl = isVideo
      ? rawCanonical
      : toDisplayableImageUrl(rawCanonical, item.FILE_NAME || "");

    const thumbSource = isVideo
      ? getVideoThumbnailUrl(canonicalUrl)
      : canonicalUrl;
    const displayUri = getProxyMediaUrl(thumbSource, item.FILE_NAME || "media");
    const fullUri = getProxyMediaUrl(canonicalUrl, item.FILE_NAME || "media");

    return (
      <Pressable
        style={styles.mediaTile}
        onPress={() =>
          handleOpenMediaTile(item, canonicalUrl, fullUri, isVideo)
        }
      >
        <ExpoImage
          source={{ uri: String(displayUri) }}
          style={styles.mediaImage}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={(e) => {
            const w = e?.source?.width;
            const h = e?.source?.height;
            if (!isVideo && w && h) {
              setCachedAspectRatio(canonicalUrl, w / h);
            }
          }}
        />
        {isVideo && (
          <View style={styles.videoOverlay}>
            <View style={styles.videoPlayBadge}>
              <AppIcon name="play" size={16} color="#FFFFFF" />
            </View>
          </View>
        )}
      </Pressable>
    );
  };

  // renders link item
  const renderLinkItem = ({ item }) => (
    <Pressable
      style={[
        styles.listCard,
        {
          backgroundColor: colors.surface,
          borderBottomColor: colors.outlineVariant,
        },
      ]}
      onPress={() => handleOpenLink(item.url)}
    >
      <View
        style={[styles.iconBox, { backgroundColor: colors.primaryContainer }]}
      >
        <AppIcon name="link" size={20} color={colors.onPrimaryContainer} />
      </View>

      <View style={styles.listContent}>
        <Text
          numberOfLines={1}
          style={[styles.linkTitle, { color: colors.primary }]}
        >
          {item.displayUrl || item.url}
        </Text>
        {!!item.contextText && item.contextText !== item.displayUrl && (
          <Text
            numberOfLines={2}
            style={[styles.snippetText, { color: colors.onSurfaceVariant }]}
          >
            {item.contextText}
          </Text>
        )}
        <Text style={[styles.metaText, { color: colors.onSurfaceVariant }]}>
          {item.senderName} • {formatShortDate(item.sentAt)}
        </Text>
      </View>

      <AppIcon name="open-outline" size={18} color={colors.onSurfaceVariant} />
    </Pressable>
  );

  // renders doc item
  const renderDocItem = ({ item }) => {
    const key = item.ATTACHMENT_ID ?? item.MESSAGE_ID;
    const isPdf = /\.pdf(\?|$)/i.test(`${item.FILE_NAME} ${item.URL}`);
    const sizeStr = formatBytes(item.FILE_SIZE);
    const sender = item.SENDER_FULL_NAME || item.SENDER_USERNAME || "Member";

    return (
      <Pressable
        style={[
          styles.listCard,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.outlineVariant,
          },
        ]}
        onPress={() => handleOpenDoc(item)}
      >
        <View
          style={[
            styles.iconBox,
            {
              backgroundColor: isPdf
                ? "rgba(239, 68, 68, 0.14)"
                : colors.secondaryContainer,
            },
          ]}
        >
          <AppIcon
            name={isPdf ? "document-text" : "document-outline"}
            size={22}
            color={isPdf ? "#EF4444" : colors.onSecondaryContainer}
          />
        </View>

        <View style={styles.listContent}>
          <Text
            numberOfLines={1}
            style={[styles.docTitle, { color: colors.onSurface }]}
          >
            {item.FILE_NAME || "Document"}
          </Text>
          <Text style={[styles.metaText, { color: colors.onSurfaceVariant }]}>
            {[sizeStr, sender, formatShortDate(item.SENT_AT)]
              .filter(Boolean)
              .join(" • ")}
          </Text>
        </View>

        {openingDocId === key ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <AppIcon name="download-outline" size={20} color={colors.primary} />
        )}
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Stack.Screen
        options={{
          title: "Media, Links & Docs",
          headerBackTitleVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onBackground,
        }}
      />

      {/* 3-TAB BAR */}
      <View
        style={[
          styles.tabBar,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.outlineVariant,
          },
        ]}
      >
        {TABS.map((t) => {
          const selected = activeTab === t.key;
          const count =
            t.key === "media"
              ? media.length
              : t.key === "links"
                ? links.length
                : docs.length;

          return (
            <Pressable
              key={t.key}
              onPress={() => setActiveTab(t.key)}
              style={[
                styles.tabButton,
                selected && {
                  borderBottomColor: colors.primary,
                  borderBottomWidth: 2.5,
                },
              ]}
            >
              <AppIcon
                name={t.icon}
                size={17}
                color={selected ? colors.primary : colors.onSurfaceVariant}
              />
              <Text
                style={[
                  styles.tabLabel,
                  {
                    color: selected ? colors.primary : colors.onSurfaceVariant,
                    fontWeight: selected ? "700" : "500",
                  },
                ]}
              >
                {t.label} ({count})
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : activeTab === "media" ? (
        <FlatList
          key="media-grid"
          data={media}
          numColumns={3}
          keyExtractor={(item, idx) =>
            String(item.ATTACHMENT_ID ?? item.MESSAGE_ID ?? idx)
          }
          renderItem={renderMediaItem}
          columnWrapperStyle={{ gap: GRID_GAP }}
          contentContainerStyle={{ gap: GRID_GAP, flexGrow: 1 }}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <AppIcon
                name="images-outline"
                size={42}
                color={colors.onSurfaceVariant}
              />
              <Text
                style={[styles.emptyText, { color: colors.onSurfaceVariant }]}
              >
                No photos or videos shared yet.
              </Text>
            </View>
          }
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        />
      ) : activeTab === "links" ? (
        <FlatList
          key="links-list"
          data={links}
          keyExtractor={(item, idx) => String(item.id ?? idx)}
          renderItem={renderLinkItem}
          contentContainerStyle={{ flexGrow: 1 }}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <AppIcon
                name="link-outline"
                size={42}
                color={colors.onSurfaceVariant}
              />
              <Text
                style={[styles.emptyText, { color: colors.onSurfaceVariant }]}
              >
                No links shared yet.
              </Text>
            </View>
          }
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        />
      ) : (
        <FlatList
          key="docs-list"
          data={docs}
          keyExtractor={(item, idx) =>
            String(item.ATTACHMENT_ID ?? item.MESSAGE_ID ?? idx)
          }
          renderItem={renderDocItem}
          contentContainerStyle={{ flexGrow: 1 }}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <AppIcon
                name="document-text-outline"
                size={42}
                color={colors.onSurfaceVariant}
              />
              <Text
                style={[styles.emptyText, { color: colors.onSurfaceVariant }]}
              >
                No documents shared yet.
              </Text>
            </View>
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
  tabBar: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 13,
  },
  tabLabel: {
    fontSize: 14,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
  },
  emptyText: {
    fontSize: 15,
    marginTop: 10,
    textAlign: "center",
  },
  mediaTile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    backgroundColor: "#000000",
    position: "relative",
  },
  mediaImage: {
    width: "100%",
    height: "100%",
  },
  videoOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  videoPlayBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  listCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: {
    flex: 1,
  },
  linkTitle: {
    fontSize: 14.5,
    fontWeight: "600",
  },
  docTitle: {
    fontSize: 15,
    fontWeight: "600",
  },
  snippetText: {
    fontSize: 13,
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
    marginTop: 4,
  },
});
