import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { getProxyMediaUrl, openDocumentInApp } from "../../utils/mediaUtils";
import { formatMessageTime } from "../../utils/messageUtils";
import MediaViewerModal from "./MediaViewerModal";

// Session-wide caches keyed by original media URL so each file keeps its own dimensions & local path
const aspectRatioCache = new Map();
const localVideoCache = new Map();

const MAX_MEDIA_WIDTH = 240;
const MAX_MEDIA_HEIGHT = 320;
const MIN_MEDIA_WIDTH = 140;
const MIN_MEDIA_HEIGHT = 120;

const VIDEO_EXT_REGEX =
  /\.(mp4|mov|m4v|webm|mkv|avi|3gp|3g2|wmv|flv|mpeg|mpg|ts|hevc)(\?|$)/i;
const IMAGE_EXT_REGEX =
  /\.(jpg|jpeg|png|gif|webp|heic|heif|bmp|svg)(\?|$)/i;
const DOCUMENT_EXT_REGEX =
  /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|rtf|odt|ods|odp|zip|rar|7z)(\?|$)/i;

function computeMediaDimensions(aspectRatio) {
  const safeRatio =
    Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 4 / 3;

  let width = MAX_MEDIA_WIDTH;
  let height = width / safeRatio;

  if (height > MAX_MEDIA_HEIGHT) {
    height = MAX_MEDIA_HEIGHT;
    width = Math.max(MIN_MEDIA_WIDTH, height * safeRatio);
  } else if (height < MIN_MEDIA_HEIGHT) {
    height = MIN_MEDIA_HEIGHT;
  }

  return {
    width: Math.round(width),
    height: Math.round(height),
  };
}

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

function getReadableFileName(rawName, rawUrl) {
  const trimmed = String(rawName || "").trim();
  if (trimmed && trimmed.toLowerCase() !== "attachment") {
    return trimmed;
  }

  const cleanUrl = unwrapMediaUrl(rawUrl).split("?")[0];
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

function hashString(input) {
  let hash = 0;
  const str = String(input || "");
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function getSafeLocalVideoFileName(originalUrl, fileName) {
  const cleanOriginal = unwrapMediaUrl(originalUrl).split("?")[0];
  const urlLeaf = cleanOriginal.split("/").pop() || "";
  const candidate = (urlLeaf || fileName || "video").replace(
    /[^a-zA-Z0-9._-]/g,
    "_",
  );
  const uniquePrefix = hashString(cleanOriginal || fileName);

  if (/\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(candidate)) {
    return `${uniquePrefix}_${candidate}`;
  }
  return `${uniquePrefix}_${candidate || "video"}.mp4`;
}

async function findCachedVideoOnDevice(originalUrl, fileName) {
  if (Platform.OS === "web") return null;
  const canonicalUrl = unwrapMediaUrl(originalUrl) || originalUrl;
  if (localVideoCache.has(canonicalUrl)) {
    return localVideoCache.get(canonicalUrl);
  }

  const safeName = getSafeLocalVideoFileName(canonicalUrl, fileName);

  try {
    if (FileSystem.File && FileSystem.Paths) {
      const dir = new FileSystem.Directory(
        FileSystem.Paths.cache,
        "chat_videos",
      );
      const file = new FileSystem.File(dir, safeName);
      if (file.exists && file.size > 0) {
        localVideoCache.set(canonicalUrl, file.uri);
        return file.uri;
      }
      return null;
    }

    const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!baseDir) return null;

    const fileUri = `${baseDir}chat_videos/${safeName}`;
    const info = await FileSystem.getInfoAsync(fileUri);
    if (info.exists && info.size > 0) {
      localVideoCache.set(canonicalUrl, fileUri);
      return fileUri;
    }
  } catch (err) {
    console.warn("[VideoCache] Check failed:", err);
  }

  return null;
}

async function downloadVideoToDevice(
  originalUrl,
  downloadUrl,
  fileName,
  onProgress,
) {
  if (Platform.OS === "web") return downloadUrl;
  const canonicalUrl = unwrapMediaUrl(originalUrl) || originalUrl;

  const existing = await findCachedVideoOnDevice(canonicalUrl, fileName);
  if (existing) return existing;

  const safeName = getSafeLocalVideoFileName(canonicalUrl, fileName);

  if (FileSystem.File && FileSystem.Paths) {
    const dir = new FileSystem.Directory(FileSystem.Paths.cache, "chat_videos");
    if (!dir.exists) {
      dir.create({ intermediates: true });
    }
    const targetFile = new FileSystem.File(dir, safeName);
    const downloaded = await FileSystem.File.downloadFileAsync(
      downloadUrl,
      targetFile,
      { idempotent: true },
    );
    localVideoCache.set(canonicalUrl, downloaded.uri);
    return downloaded.uri;
  }

  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  const dirUri = `${baseDir}chat_videos/`;
  await FileSystem.makeDirectoryAsync(dirUri, { intermediates: true }).catch(
    () => {},
  );
  const fileUri = `${dirUri}${safeName}`;

  const downloadResumable = FileSystem.createDownloadResumable(
    downloadUrl,
    fileUri,
    {},
    (progressEvent) => {
      if (onProgress && progressEvent.totalBytesExpectedToWrite > 0) {
        const pct = Math.round(
          (progressEvent.totalBytesWritten /
            progressEvent.totalBytesExpectedToWrite) *
            100,
        );
        onProgress(pct);
      }
    },
  );

  const result = await downloadResumable.downloadAsync();
  if (!result?.uri) {
    throw new Error("Video download returned empty URI");
  }

  localVideoCache.set(canonicalUrl, result.uri);
  return result.uri;
}

function MediaAttachmentView({
  url,
  isVideo,
  isImage,
  fileName,
  initialWidth,
  initialHeight,
  styles,
  onOpenModal,
}) {
  const canonicalUrl = unwrapMediaUrl(url) || url;
  const thumbnailSourceUrl = isVideo
    ? getVideoThumbnailUrl(canonicalUrl)
    : canonicalUrl;

  const displayUri = isImage
    ? getProxyMediaUrl(canonicalUrl, fileName)
    : isVideo
    ? getProxyMediaUrl(thumbnailSourceUrl, fileName)
    : canonicalUrl;

  const cacheKey = String(canonicalUrl);

  const initialRatio = useMemo(() => {
    if (initialWidth && initialHeight && Number(initialHeight) > 0) {
      const r = Number(initialWidth) / Number(initialHeight);
      aspectRatioCache.set(cacheKey, r);
      return r;
    }
    if (aspectRatioCache.has(cacheKey)) {
      return aspectRatioCache.get(cacheKey);
    }
    return isVideo ? 9 / 16 : 4 / 3;
  }, [cacheKey, initialWidth, initialHeight, isVideo]);

  const [aspectRatio, setAspectRatio] = useState(initialRatio);
  const [isLoaded, setIsLoaded] = useState(aspectRatioCache.has(cacheKey));
  const [thumbnailFailed, setThumbnailFailed] = useState(false);

  const remoteVideoUrl = isVideo
    ? getProxyMediaUrl(canonicalUrl, fileName)
    : null;
  const [localVideoUri, setLocalVideoUri] = useState(() =>
    isVideo && localVideoCache.has(canonicalUrl)
      ? localVideoCache.get(canonicalUrl)
      : Platform.OS === "web"
      ? remoteVideoUrl
      : null,
  );
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!displayUri) return;

    if (aspectRatioCache.has(cacheKey)) {
      setAspectRatio(aspectRatioCache.get(cacheKey));
      setIsLoaded(true);
      return;
    }

    Image.getSize(
      String(displayUri),
      (w, h) => {
        if (w && h && isMountedRef.current) {
          const ratio = w / h;
          aspectRatioCache.set(cacheKey, ratio);
          setAspectRatio(ratio);
          setIsLoaded(true);
        }
      },
      () => {
        if (isMountedRef.current) {
          setIsLoaded(true);
        }
      },
    );
  }, [displayUri, cacheKey]);

  useEffect(() => {
    if (!isVideo || !canonicalUrl || localVideoUri) return;

    findCachedVideoOnDevice(canonicalUrl, fileName).then((cachedUri) => {
      if (cachedUri && isMountedRef.current) {
        setLocalVideoUri(cachedUri);
      }
    });
  }, [isVideo, canonicalUrl, fileName, localVideoUri]);

  const handleMediaPress = async () => {
    if (!isVideo) {
      onOpenModal(aspectRatio, "");
      return;
    }

    if (isDownloading || !remoteVideoUrl) return;

    if (localVideoUri) {
      onOpenModal(aspectRatio, localVideoUri);
      return;
    }

    try {
      setIsDownloading(true);
      setDownloadProgress(0);
      const savedUri = await downloadVideoToDevice(
        canonicalUrl,
        remoteVideoUrl,
        fileName,
        (pct) => {
          if (isMountedRef.current) setDownloadProgress(pct);
        },
      );
      if (isMountedRef.current) {
        setLocalVideoUri(savedUri);
        setIsDownloading(false);
        setDownloadProgress(null);
        onOpenModal(aspectRatio, savedUri);
      }
    } catch (err) {
      console.error("[VideoDownload] Failed:", err);
      if (isMountedRef.current) {
        setIsDownloading(false);
        setDownloadProgress(null);
        onOpenModal(aspectRatio, remoteVideoUrl);
      }
    }
  };

  const dimensions = useMemo(
    () => computeMediaDimensions(aspectRatio),
    [aspectRatio],
  );

  return (
    <View style={styles.chatAttachment}>
      <TouchableOpacity
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={
          isVideo
            ? localVideoUri
              ? "Play video"
              : "Download and play video"
            : "View image"
        }
        onPress={handleMediaPress}
        style={[
          styles.chatAttachmentMediaBox,
          { width: dimensions.width, height: dimensions.height },
        ]}
      >
        {!thumbnailFailed ? (
          <Image
            source={{ uri: String(displayUri) }}
            style={[
              styles.chatAttachmentImageDynamic,
              !isLoaded && styles.imageLoading,
            ]}
            resizeMode="cover"
            onLoadEnd={() => setIsLoaded(true)}
            onError={() => {
              setThumbnailFailed(true);
              setIsLoaded(true);
            }}
          />
        ) : null}

        {isVideo ? (
          <View style={styles.videoCenterOverlay}>
            <View style={styles.playIconCircleLarge}>
              {isDownloading ? (
                <View style={{ alignItems: "center" }}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  {downloadProgress !== null ? (
                    <Text style={styles.downloadProgressText}>
                      {downloadProgress}%
                    </Text>
                  ) : null}
                </View>
              ) : localVideoUri ? (
                <Ionicons
                  name="play"
                  size={30}
                  color="#FFFFFF"
                  style={styles.playIconOffset}
                />
              ) : (
                <Ionicons name="arrow-down" size={28} color="#FFFFFF" />
              )}
            </View>

            <View style={styles.videoTypeBadge}>
              <Ionicons name="videocam" size={12} color="#FFFFFF" />
              <Text style={styles.videoTypeBadgeText}>Video</Text>
            </View>
          </View>
        ) : null}
      </TouchableOpacity>
    </View>
  );
}

function DocumentAttachmentView({ url, fileName, isMine, theme, styles }) {
  const [opening, setOpening] = useState(false);

  const isPdf = /\.pdf(\?|$)/i.test(`${fileName} ${url}`);
  const textColor = isMine
    ? theme.colors.onPrimaryContainer
    : theme.colors.onSurface;
  const subTextColor = isMine
    ? theme.colors.onPrimaryContainer
    : theme.colors.onSurfaceVariant;

  const handlePress = async () => {
    if (opening) return;
    try {
      setOpening(true);
      await openDocumentInApp(url, fileName);
    } finally {
      setOpening(false);
    }
  };

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`Open ${fileName}`}
      onPress={handlePress}
      style={styles.chatAttachment}
    >
      <View style={styles.chatAttachmentFile}>
        <View
          style={[
            styles.chatAttachmentDocIconBox,
            isPdf && styles.chatAttachmentPdfIconBox,
          ]}
        >
          <Ionicons
            name={isPdf ? "document-text" : "document-outline"}
            size={24}
            color={isPdf ? "#EF4444" : theme.colors.primary}
          />
        </View>

        <View style={styles.chatAttachmentFileInfo}>
          <Text
            numberOfLines={2}
            style={[styles.chatAttachmentFileName, { color: textColor }]}
          >
            {String(fileName)}
          </Text>
          <Text style={[styles.chatAttachmentFileMeta, { color: subTextColor }]}>
            {opening
              ? "Downloading..."
              : isPdf
                ? "PDF Document • Tap to open"
                : "Document • Tap to open"}
          </Text>
        </View>

        {opening ? (
          <ActivityIndicator size="small" color={textColor} />
        ) : (
          <Ionicons name="download-outline" size={20} color={textColor} />
        )}
      </View>
    </TouchableOpacity>
  );
}

function MessageBubble({
  message,
  currentUserId,
  theme,
  styles,
  onLongPress,
  isLastMessage,
}) {
  const [viewerVisible, setViewerVisible] = useState(false);
  const [activeMedia, setActiveMedia] = useState({
    url: "",
    resolvedUri: "",
    type: "image",
    name: "",
    aspectRatio: 16 / 9,
  });

  const isMine =
    currentUserId != null &&
    String(message.sender_id) === String(currentUserId);

  const statusLabels = {
    SENT: "Sent",
    DELIVERED: "Delivered",
    SEEN: "Seen",
  };

  const messageStatus = String(
    message.message_status ??
      message.status ??
      message.MESSAGE_STATUS ??
      "SENT",
  ).toUpperCase();

  const messageType = String(
    message.MESSAGE_TYPE ?? message.message_type ?? "",
  ).toUpperCase();

  const attachments = Array.isArray(message.attachments)
    ? message.attachments
    : [];

  const handleAttachmentPress = (
    url,
    isVideo,
    isImage,
    fileName,
    aspectRatio = 16 / 9,
    resolvedUri = "",
  ) => {
    if (isImage || isVideo) {
      setActiveMedia({
        url,
        resolvedUri,
        type: isVideo ? "video" : "image",
        name: fileName,
        aspectRatio,
      });
      setViewerVisible(true);
    }
  };

  return (
    <View
      style={[
        styles.messageRow,
        isMine ? styles.myMessageRow : styles.otherMessageRow,
      ]}
    >
      <Pressable onLongPress={() => onLongPress(message)} delayLongPress={300}>
        <View
          style={[
            styles.messageBubble,
            isMine ? styles.myBubble : styles.otherBubble,
          ]}
        >
          {!isMine && (
            <Text style={styles.senderName}>
              {message.sender_name || "User"}
            </Text>
          )}

          {attachments.map((attachment, index) => {
            if (!attachment || typeof attachment !== "object") {
              return null;
            }

            const rawUrl =
              attachment.URL ??
              attachment.url ??
              attachment.FILE_URL ??
              attachment.file_url ??
              attachment.fileUrl ??
              attachment.FILE_PATH ??
              attachment.file_path ??
              attachment.filePath ??
              attachment.MEDIA_URL ??
              attachment.media_url ??
              attachment.mediaUrl ??
              attachment.SECURE_URL ??
              attachment.secure_url ??
              attachment.uri ??
              null;

            const url = unwrapMediaUrl(rawUrl) || rawUrl;

            const fileName = getReadableFileName(
              attachment.FILE_NAME ??
                attachment.file_name ??
                attachment.fileName ??
                attachment.name,
              url,
            );

            const rawTypeCandidates = [
              attachment.FILE_TYPE,
              attachment.file_type,
              attachment.fileType,
              attachment.MIME_TYPE,
              attachment.mime_type,
              attachment.mimeType,
              attachment.TYPE,
              attachment.type,
              attachment.MEDIA_TYPE,
              attachment.media_type,
              attachment.mediaType,
              attachment.RESOURCE_TYPE,
              attachment.resource_type,
              attachment.resourceType,
            ]
              .filter(Boolean)
              .map((v) => String(v).toLowerCase());

            const initialWidth = attachment.WIDTH ?? attachment.width ?? null;
            const initialHeight = attachment.HEIGHT ?? attachment.height ?? null;

            const urlStr = String(url || "");
            const fileNameStr = String(fileName || "");

            const isVideo =
              (attachments.length === 1 && messageType === "VIDEO") ||
              rawTypeCandidates.some(
                (t) => t.startsWith("video/") || t === "video",
              ) ||
              /\/video\/upload\//i.test(urlStr) ||
              VIDEO_EXT_REGEX.test(urlStr) ||
              VIDEO_EXT_REGEX.test(fileNameStr);

            const isDocument =
              !isVideo &&
              ((attachments.length === 1 && messageType === "DOCUMENT") ||
                rawTypeCandidates.some(
                  (t) =>
                    t === "document" ||
                    t === "pdf" ||
                    t.startsWith("application/") ||
                    t.startsWith("text/"),
                ) ||
                DOCUMENT_EXT_REGEX.test(urlStr) ||
                DOCUMENT_EXT_REGEX.test(fileNameStr));

            const isImage =
              !isVideo &&
              !isDocument &&
              ((attachments.length === 1 && messageType === "IMAGE") ||
                rawTypeCandidates.some(
                  (t) => t.startsWith("image/") || t === "image",
                ) ||
                /\/image\/upload\//i.test(urlStr) ||
                IMAGE_EXT_REGEX.test(urlStr) ||
                IMAGE_EXT_REGEX.test(fileNameStr));

            if (!url) return null;

            if (isImage || isVideo) {
              return (
                <MediaAttachmentView
                  key={
                    attachment.ATTACHMENT_ID ??
                    attachment.attachment_id ??
                    `${message.message_id}-${index}`
                  }
                  url={url}
                  isVideo={isVideo}
                  isImage={isImage}
                  fileName={fileName}
                  initialWidth={initialWidth}
                  initialHeight={initialHeight}
                  styles={styles}
                  onOpenModal={(aspectRatio, resolvedUri) =>
                    handleAttachmentPress(
                      url,
                      isVideo,
                      isImage,
                      fileName,
                      aspectRatio,
                      resolvedUri,
                    )
                  }
                />
              );
            }

            return (
              <DocumentAttachmentView
                key={
                  attachment.ATTACHMENT_ID ??
                  attachment.attachment_id ??
                  `${message.message_id}-${index}`
                }
                url={url}
                fileName={fileName}
                isMine={isMine}
                theme={theme}
                styles={styles}
              />
            );
          })}

          {message.content ? (
            <View style={styles.messageContentRow}>
              <Text
                style={[
                  styles.messageText,
                  isMine ? styles.myMessageText : styles.otherMessageText,
                ]}
              >
                {message.content}
              </Text>

              <Text
                style={[
                  styles.messageTime,
                  isMine ? styles.myMessageTime : styles.otherMessageTime,
                ]}
              >
                {formatMessageTime(message.created_at)}
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.messageContentRow,
                { justifyContent: "flex-end" },
              ]}
            >
              <Text
                style={[
                  styles.messageTime,
                  isMine ? styles.myMessageTime : styles.otherMessageTime,
                ]}
              >
                {formatMessageTime(message.created_at)}
              </Text>
            </View>
          )}
        </View>
      </Pressable>

      <MediaViewerModal
        visible={viewerVisible}
        mediaUrl={activeMedia.url}
        resolvedUri={activeMedia.resolvedUri}
        mediaType={activeMedia.type}
        fileName={activeMedia.name}
        aspectRatio={activeMedia.aspectRatio}
        onClose={() => setViewerVisible(false)}
      />

      {isMine && isLastMessage && (
        <Text style={styles.messageStatusText}>
          {statusLabels[messageStatus] || "Sent"}
        </Text>
      )}
    </View>
  );
}

export default memo(MessageBubble);