import AppIcon from "../AppIcon";
import { Image as ExpoImage } from "expo-image";
import { memo, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";

import {
  getCachedAspectRatio,
  getVideoThumbnailUrl,
  setCachedAspectRatio,
  toDisplayableImageUrl,
  unwrapMediaUrl,
} from "../../services/chatCacheService";
import { getChatMediaPreviewUrls } from "../../utils/chatMediaPreview.mjs";
import { getProxyMediaUrl, openDocumentInApp } from "../../utils/mediaUtils";
import MediaViewerModal from "../chat/MediaViewerModal";
import VoiceMessagePlayer, {
  stopAllMediaPlayback,
} from "../chat/VoiceMessagePlayer";

const VIDEO_EXT_REGEX =
  /\.(mp4|mov|m4v|webm|mkv|avi|3gp|3g2|wmv|flv|mpeg|mpg|ts|hevc)(\?|$)/i;
const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|gif|webp|heic|heif|bmp|svg)(\?|$)/i;
const AUDIO_EXT_REGEX = /\.(m4a|mp3|wav|aac|ogg|opus|flac|caf|amr|weba)(\?|$)/i;

// classifies an attachment by MIME type first, then by file extension
function classifyAttachment(fileType, fileName, url) {
  const mime = String(fileType || "").toLowerCase();
  if (mime.startsWith("audio/") || mime === "audio" || mime === "voice") {
    return "audio";
  }
  if (mime.startsWith("video/") || mime === "video") return "video";
  if (mime.startsWith("image/") || mime === "image") return "image";
  if (
    mime === "document" ||
    mime === "pdf" ||
    mime.startsWith("application/") ||
    mime.startsWith("text/")
  ) {
    return "document";
  }

  // .webm stays video unless the MIME above explicitly said audio
  const target = `${fileName || ""} ${url || ""}`;
  if (AUDIO_EXT_REGEX.test(target)) return "audio";
  if (VIDEO_EXT_REGEX.test(target)) return "video";
  if (IMAGE_EXT_REGEX.test(target)) return "image";
  return "document";
}

// gets readable file name
function getReadableFileName(rawName, rawUrl) {
  const trimmed = String(rawName || "").trim();
  if (trimmed && trimmed.toLowerCase() !== "attachment") {
    return trimmed;
  }

  const cleanUrl = String(rawUrl || "").split("?")[0];
  const leaf = cleanUrl.split("/").pop();
  if (leaf) {
    try {
      return decodeURIComponent(leaf);
    } catch {
      return leaf;
    }
  }
  return "Document";
}

// formats bytes for a readable size label
function formatFileSize(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size <= 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

// normalizes raw attachment rows from the API into preview items
function normalizeAttachments(attachments) {
  if (!Array.isArray(attachments)) return [];

  return attachments
    .map((attachment, index) => {
      if (!attachment || typeof attachment !== "object") return null;

      const rawUrl =
        attachment.fileUrl ??
        attachment.FILE_URL ??
        attachment.url ??
        attachment.URL ??
        attachment.filePath ??
        attachment.FILE_PATH ??
        attachment.file_path ??
        attachment.MEDIA_URL ??
        attachment.mediaUrl ??
        attachment.uri ??
        null;
      if (!rawUrl) return null;

      const url = unwrapMediaUrl(rawUrl) || rawUrl;
      const fileName = getReadableFileName(
        attachment.fileName ??
          attachment.FILE_NAME ??
          attachment.file_name ??
          attachment.name,
        url,
      );
      const fileType = String(
        attachment.fileType ??
          attachment.FILE_TYPE ??
          attachment.file_type ??
          attachment.mimeType ??
          attachment.MIME_TYPE ??
          "",
      ).toLowerCase();
      const kind = classifyAttachment(fileType, fileName, url);
      const width = attachment.width ?? attachment.WIDTH ?? null;
      const height = attachment.height ?? attachment.HEIGHT ?? null;

      return {
        key:
          attachment.attachmentId ??
          attachment.ATTACHMENT_ID ??
          `${url}-${index}`,
        url: String(url),
        fileName,
        fileType,
        kind,
        proxyUrl: getProxyMediaUrl(url, fileName),
        durationSeconds:
          attachment.durationSeconds ??
          attachment.DURATION_SECONDS ??
          attachment.duration,
        sizeLabel: formatFileSize(
          attachment.fileSize ?? attachment.FILE_SIZE ?? attachment.size,
        ),
        aspectRatio:
          Number(width) > 0 && Number(height) > 0
            ? Number(width) / Number(height)
            : null,
      };
    })
    .filter(Boolean);
}

// builds authenticated preview urls for a tile
function getPreviewUris(item) {
  const isVideo = item.kind === "video";
  const fallbackUri = getProxyMediaUrl(
    isVideo
      ? getVideoThumbnailUrl(item.url)
      : toDisplayableImageUrl(item.url, item.fileName),
    item.fileName,
  );
  const candidates = getChatMediaPreviewUrls(item.url, isVideo, fallbackUri);
  const proxied = candidates.map((candidate) =>
    getProxyMediaUrl(candidate, item.fileName),
  );

  return [...new Set([...proxied, item.proxyUrl].filter(Boolean))];
}

// image or video tile with play overlay
function MediaPreviewTile({ item, compact, onPress }) {
  const previewUris = useMemo(
    () => getPreviewUris(item),
    [item.url, item.fileName, item.kind, item.proxyUrl],
  );
  const [previewIndex, setPreviewIndex] = useState(0);
  const previewUri =
    previewIndex < previewUris.length ? previewUris[previewIndex] : "";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        item.kind === "video"
          ? `Play ${item.fileName}`
          : `View ${item.fileName}`
      }
      onPress={onPress}
      style={[styles.mediaTile, compact && styles.mediaTileCompact]}
    >
      {previewUri ? (
        <ExpoImage
          key={previewUri}
          source={{ uri: previewUri }}
          style={styles.mediaTileImage}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={({ source }) => {
            if (!item.aspectRatio && source?.width > 0 && source?.height > 0) {
              setCachedAspectRatio(item.url, source.width / source.height);
            }
          }}
          onError={() => setPreviewIndex((current) => current + 1)}
        />
      ) : (
        <View style={styles.mediaTileFallback}>
          <AppIcon
            name={item.kind === "video" ? "videocam-outline" : "image-outline"}
            size={22}
            color="#FFFFFF"
          />
        </View>
      )}

      {item.kind === "video" && (
        <View style={styles.playOverlay} pointerEvents="none">
          <View style={styles.playCircle}>
            <AppIcon
              name="play"
              size={20}
              color="#FFFFFF"
              style={styles.playIconOffset}
            />
          </View>
        </View>
      )}

      <View style={styles.mediaTileCaption} pointerEvents="none">
        <Text numberOfLines={1} style={styles.mediaTileCaptionText}>
          {item.fileName}
        </Text>
        {!!item.sizeLabel && (
          <Text numberOfLines={1} style={styles.mediaTileCaptionMeta}>
            {item.sizeLabel}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

// compact document chip
function DocumentChip({ item, compact, theme, onPress }) {
  const [opening, setOpening] = useState(false);
  const isPdf =
    item.fileType.includes("pdf") || /\.pdf(\?|$)/i.test(item.fileName);

  const handlePress = async () => {
    if (opening) return;
    try {
      setOpening(true);
      await onPress(item);
    } finally {
      setOpening(false);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${item.fileName}`}
      onPress={handlePress}
      style={[
        styles.documentChip,
        compact && styles.documentChipCompact,
        { backgroundColor: theme.colors.secondaryContainer },
      ]}
    >
      <AppIcon
        name={isPdf ? "document-text" : "document-attach-outline"}
        size={compact ? 15 : 17}
        color={theme.colors.onSecondaryContainer}
      />
      <Text
        numberOfLines={1}
        style={[
          styles.documentChipText,
          compact && styles.documentChipTextCompact,
          { color: theme.colors.onSecondaryContainer },
        ]}
      >
        {item.fileName}
      </Text>
      {opening ? (
        <ActivityIndicator size="small" color={theme.colors.onSecondaryContainer} />
      ) : null}
    </Pressable>
  );
}

// shared attachment preview list for notices, assignments, and tasks
function AttachmentPreviewList({
  attachments,
  compact = false,
  onOpenImage,
  onOpenVideo,
  onOpenDocument,
}) {
  const theme = useTheme();
  const [viewer, setViewer] = useState(null);

  const items = useMemo(() => normalizeAttachments(attachments), [attachments]);
  const imageItems = useMemo(
    () => items.filter((item) => item.kind === "image"),
    [items],
  );

  if (items.length === 0) return null;

  // routes image/video taps to the screen viewer when provided
  const openMedia = (item) => {
    const gallery =
      item.kind === "image" && imageItems.length > 0 ? imageItems : [item];
    const aspectRatio =
      item.aspectRatio ?? getCachedAspectRatio(item.url) ?? null;
    const payload = {
      url: item.url,
      resolvedUri: item.kind === "video" ? item.proxyUrl : "",
      type: item.kind,
      fileName: item.fileName,
      fileType: item.fileType,
      aspectRatio,
      index: Math.max(0, gallery.indexOf(item)),
      galleryCount: gallery.length,
    };

    if (item.kind === "image" && onOpenImage) {
      stopAllMediaPlayback();
      onOpenImage(payload);
      return;
    }
    if (item.kind === "video" && onOpenVideo) {
      stopAllMediaPlayback();
      onOpenVideo(payload);
      return;
    }
    stopAllMediaPlayback();
    setViewer({ gallery, index: payload.index });
  };

  const openDocument = async (item) => {
    if (onOpenDocument) {
      await onOpenDocument(item);
      return;
    }
    await openDocumentInApp(item.url, item.fileName, item.fileType);
  };

  const activeMedia = viewer ? viewer.gallery[viewer.index] : null;

  return (
    <>
      <View style={[styles.list, compact && styles.listCompact]}>
        {items.map((item) => {
          if (item.kind === "audio") {
            return (
              <View key={item.key} style={styles.audioRow}>
                <VoiceMessagePlayer
                  url={item.proxyUrl}
                  fileName={item.fileName}
                  isMine={false}
                  theme={theme}
                  durationSeconds={item.durationSeconds}
                />
              </View>
            );
          }

          if (item.kind === "image" || item.kind === "video") {
            return (
              <MediaPreviewTile
                key={item.key}
                item={item}
                compact={compact}
                onPress={() => openMedia(item)}
              />
            );
          }

          return (
            <DocumentChip
              key={item.key}
              item={item}
              compact={compact}
              theme={theme}
              onPress={openDocument}
            />
          );
        })}
      </View>

      {activeMedia && (
        <MediaViewerModal
          visible
          mediaUrl={activeMedia.url}
          resolvedUri={activeMedia.proxyUrl}
          mediaType={activeMedia.kind === "video" ? "video" : "image"}
          fileName={activeMedia.fileName}
          aspectRatio={
            activeMedia.aspectRatio ??
            getCachedAspectRatio(activeMedia.url) ??
            undefined
          }
          onClose={() => setViewer(null)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  list: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: 8,
    marginTop: 10,
  },
  listCompact: {
    gap: 6,
    marginTop: 8,
  },
  mediaTile: {
    width: 148,
    height: 112,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#111111",
  },
  mediaTileCompact: {
    width: 112,
    height: 86,
    borderRadius: 9,
  },
  mediaTileImage: {
    width: "100%",
    height: "100%",
  },
  mediaTileFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  playCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.55)",
  },
  playIconOffset: {
    marginLeft: 2,
  },
  mediaTileCaption: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
  },
  mediaTileCaptionText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
  },
  mediaTileCaptionMeta: {
    color: "rgba(255, 255, 255, 0.82)",
    fontSize: 10,
    fontWeight: "500",
    marginTop: 1,
  },
  audioRow: {
    alignSelf: "flex-start",
  },
  documentChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  documentChipCompact: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 7,
  },
  documentChipText: {
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
  documentChipTextCompact: {
    fontSize: 12,
  },
});

export default memo(AttachmentPreviewList);
