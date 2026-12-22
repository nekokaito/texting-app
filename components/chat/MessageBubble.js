import AppIcon from "../AppIcon";
import * as FileSystem from "expo-file-system";
import { Image as ExpoImage } from "expo-image";
import {
  cloneElement,
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Image as RNImage,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import {
  getCachedAspectRatio,
  getVideoThumbnailUrl,
  setCachedAspectRatio,
  toDisplayableImageUrl,
  unwrapMediaUrl,
} from "../../services/chatCacheService";
import { getProxyMediaUrl, openDocumentInApp } from "../../utils/mediaUtils";
import { formatMessageTime } from "../../utils/messageUtils";
import VoiceMessagePlayer from "./VoiceMessagePlayer";

const localVideoCache = new Map();

const MAX_MEDIA_WIDTH = 240;
const MAX_MEDIA_HEIGHT = 320;
const MIN_MEDIA_WIDTH = 140;
const MIN_MEDIA_HEIGHT = 120;

const VIDEO_EXT_REGEX =
  /\.(mp4|mov|m4v|webm|mkv|avi|3gp|3g2|wmv|flv|mpeg|mpg|ts|hevc)(\?|$)/i;
const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|gif|webp|heic|heif|bmp|svg)(\?|$)/i;
const DOCUMENT_EXT_REGEX =
  /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|rtf|odt|ods|odp|zip|rar|7z)(\?|$)/i;
const AUDIO_EXT_REGEX = /\.(m4a|mp3|wav|aac|ogg|opus|flac|caf|amr|weba)(\?|$)/i;

const URL_SPLIT_REGEX = /((?:https?:\/\/|www\.)[^\s<>"'`]+)/gi;
const TRAILING_PUNCTUATION_REGEX = /[.,!?;:\]]+$/;

function stripTrailingPunctuation(rawCandidate) {
  let clean = rawCandidate.replace(TRAILING_PUNCTUATION_REGEX, "");

  while (clean.endsWith(")")) {
    const openCount = (clean.match(/\(/g) || []).length;
    const closeCount = (clean.match(/\)/g) || []).length;
    if (closeCount > openCount) {
      clean = clean.slice(0, -1);
    } else {
      break;
    }
  }

  return {
    cleanUrl: clean,
    trailing: rawCandidate.slice(clean.length),
  };
}

async function handleOpenUrl(rawUrl) {
  if (!rawUrl) return;
  const normalizedUrl = /^https?:\/\//i.test(rawUrl)
    ? rawUrl
    : `https://${rawUrl}`;

  try {
    await Linking.openURL(normalizedUrl);
  } catch {
    Alert.alert("Link Error", "Unable to open this link.");
  }
}

// renders links inside otherwise plain message text
function LinkedText({ content, linkStyle, onLongPress }) {
  if (!content) return null;
  const parts = String(content).split(URL_SPLIT_REGEX);

  return parts.map((part, index) => {
    if (index % 2 === 0) {
      return part;
    }

    const { cleanUrl, trailing } = stripTrailingPunctuation(part);
    if (!cleanUrl) return part;

    return (
      <Fragment key={`link-${index}`}>
        <Text
          style={linkStyle}
          onPress={() => handleOpenUrl(cleanUrl)}
          onLongPress={onLongPress}
          suppressHighlighting={false}
        >
          {cleanUrl}
        </Text>
        {trailing}
      </Fragment>
    );
  });
}

function toFlagBool(value) {
  return (
    value === true || value === 1 || String(value || "").toUpperCase() === "Y"
  );
}

function parseAnnouncementMessage(messageType, rawContent) {
  const text = String(rawContent || "").trim();
  const isNoticePrefix = /^📢\s*NOTICE:/i.test(text);
  const isAssignmentPrefix = /^📝\s*ASSIGNMENT:/i.test(text);

  if (
    messageType !== "ANNOUNCEMENT" &&
    !isNoticePrefix &&
    !isAssignmentPrefix
  ) {
    return null;
  }

  const kind = isAssignmentPrefix ? "ASSIGNMENT" : "NOTICE";
  const lines = text.split("\n");
  const firstLine = lines[0] || "";

  const title = firstLine
    .replace(/^📢\s*NOTICE:\s*/i, "")
    .replace(/^📝\s*ASSIGNMENT:\s*/i, "")
    .trim();

  let dueText = "";
  let bodyStartIndex = 1;

  if (kind === "ASSIGNMENT" && lines[1] && /^Due:\s*/i.test(lines[1].trim())) {
    dueText = lines[1]
      .trim()
      .replace(/^Due:\s*/i, "")
      .trim();
    bodyStartIndex = 2;
  }

  const body = lines.slice(bodyStartIndex).join("\n").trim();

  return {
    kind,
    title: title || (kind === "ASSIGNMENT" ? "New Assignment" : "New Notice"),
    dueText,
    body,
  };
}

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

// shows image and video previews and handles opening them
function MediaAttachmentView({
  url,
  isVideo,
  isImage,
  fileName,
  initialWidth,
  initialHeight,
  styles,
  onOpenModal,
  onLongPress,
  overlay,
}) {
  const rawCanonical = unwrapMediaUrl(url) || url;
  const canonicalUrl = isVideo
    ? rawCanonical
    : toDisplayableImageUrl(rawCanonical, fileName);
  const thumbnailSourceUrl = isVideo
    ? getVideoThumbnailUrl(canonicalUrl)
    : canonicalUrl;

  const displayUri = isImage
    ? getProxyMediaUrl(canonicalUrl, fileName)
    : isVideo
      ? getProxyMediaUrl(thumbnailSourceUrl, fileName)
      : canonicalUrl;

  const cacheKey = String(canonicalUrl);

  const hasKnownDimensions = Boolean(
    initialWidth && initialHeight && Number(initialHeight) > 0,
  );

  const initialRatio = useMemo(() => {
    if (hasKnownDimensions) {
      const r = Number(initialWidth) / Number(initialHeight);
      setCachedAspectRatio(cacheKey, r);
      setCachedAspectRatio(rawCanonical, r);
      return r;
    }
    const cachedRatio =
      getCachedAspectRatio(cacheKey) ?? getCachedAspectRatio(rawCanonical);
    if (cachedRatio) {
      return cachedRatio;
    }
    return isVideo ? 9 / 16 : 4 / 3;
  }, [
    cacheKey,
    rawCanonical,
    hasKnownDimensions,
    initialWidth,
    initialHeight,
    isVideo,
  ]);

  const [aspectRatio, setAspectRatio] = useState(initialRatio);
  const [isLoaded, setIsLoaded] = useState(
    Boolean(
      hasKnownDimensions ||
      getCachedAspectRatio(cacheKey) ||
      getCachedAspectRatio(rawCanonical),
    ),
  );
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

    const cachedRatio =
      getCachedAspectRatio(cacheKey) ?? getCachedAspectRatio(rawCanonical);
    if (cachedRatio) {
      setAspectRatio(cachedRatio);
      setIsLoaded(true);
      return;
    }

    RNImage.getSize(
      String(displayUri),
      (w, h) => {
        if (w && h && isMountedRef.current) {
          const ratio = w / h;
          setCachedAspectRatio(cacheKey, ratio);
          setCachedAspectRatio(rawCanonical, ratio);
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
  }, [displayUri, cacheKey, rawCanonical]);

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
    <View
      style={[styles.chatAttachment, overlay && styles.lastMediaAttachment]}
    >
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
        onLongPress={onLongPress}
        delayLongPress={300}
        style={[
          styles.chatAttachmentMediaBox,
          { width: dimensions.width, height: dimensions.height },
        ]}
      >
        {!thumbnailFailed ? (
          <ExpoImage
            source={{ uri: String(displayUri) }}
            style={[
              styles.chatAttachmentImageDynamic,
              !isLoaded && styles.imageLoading,
            ]}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={isLoaded ? 0 : 120}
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
                <AppIcon
                  name="play"
                  size={30}
                  color="#FFFFFF"
                  style={styles.playIconOffset}
                />
              ) : (
                <AppIcon name="arrow-down" size={28} color="#FFFFFF" />
              )}
            </View>

            <View style={styles.videoTypeBadge}>
              <AppIcon name="videocam" size={12} color="#FFFFFF" />
              <Text style={styles.videoTypeBadgeText}>Video</Text>
            </View>
          </View>
        ) : null}
        {overlay}
      </TouchableOpacity>
    </View>
  );
}

function DocumentAttachmentView({
  url,
  fileName,
  isMine,
  theme,
  styles,
  onLongPress,
}) {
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
      onLongPress={onLongPress}
      delayLongPress={300}
      style={styles.chatAttachment}
    >
      <View style={styles.chatAttachmentFile}>
        <View
          style={[
            styles.chatAttachmentDocIconBox,
            isPdf && styles.chatAttachmentPdfIconBox,
          ]}
        >
          <AppIcon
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
          <Text
            style={[styles.chatAttachmentFileMeta, { color: subTextColor }]}
          >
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
          <AppIcon name="download-outline" size={20} color={textColor} />
        )}
      </View>
    </TouchableOpacity>
  );
}

// chooses how to display each message and its status
function MessageBubble({
  message,
  replyPreview,
  currentUserId,
  theme,
  styles,
  onLongPress,
  onOpenMedia,
  onOpenAnnouncement,
}) {
  const isMine =
    currentUserId != null &&
    String(message.sender_id) === String(currentUserId);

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

  const isDeleted = toFlagBool(
    message.is_deleted ??
      message.IS_DELETED ??
      message.deleted_for_all ??
      message.DELETED_FOR_ALL,
  );
  const isForwarded = toFlagBool(message.is_forwarded ?? message.IS_FORWARDED);
  const isEdited = toFlagBool(message.is_edited ?? message.IS_EDITED);
  const isStarred = toFlagBool(message.is_starred ?? message.IS_STARRED);

  const metaColor = isMine
    ? theme.colors.onPrimaryContainer
    : theme.colors.onSurfaceVariant;

  const bubbleLinkStyle = useMemo(
    () => ({
      color: isMine ? undefined : theme.colors.primary,
      textDecorationLine: "underline",
      fontWeight: "600",
    }),
    [isMine, theme.colors.primary],
  );

  const actionAnchor = useRef(null);
  const triggerLongPress = useCallback(() => {
    actionAnchor.current?.measureInWindow((x, y, width, height) => {
      onLongPress(message, { x, y, width, height });
    });
  }, [message, onLongPress]);

  const renderReceipt = (color) =>
    isMine &&
    !isDeleted && (
      <AppIcon
        name={messageStatus === "SEEN" ? "check-all" : "check"}
        size={15}
        color={color}
        accessible
        accessibilityLabel={messageStatus === "SEEN" ? "Read" : "Sent"}
      />
    );

  const renderMetaFooter = (extraStyle, overMedia = false) => (
    <View style={[metaStyles.row, extraStyle]}>
      {!isDeleted && isStarred && (
        <AppIcon
          name="star"
          size={11}
          color="#F59E0B"
          style={metaStyles.starIcon}
        />
      )}
      {!isDeleted && isEdited && (
        <Text
          style={[
            styles.messageTime,
            isMine ? styles.myMessageTime : styles.otherMessageTime,
            metaStyles.inlineTimeText,
            { fontStyle: "italic" },
            overMedia && styles.mediaTimestampText,
          ]}
        >
          Edited
        </Text>
      )}
      <Text
        style={[
          styles.messageTime,
          isMine ? styles.myMessageTime : styles.otherMessageTime,
          metaStyles.inlineTimeText,
          overMedia && styles.mediaTimestampText,
        ]}
      >
        {formatMessageTime(message.created_at)}
      </Text>
      {renderReceipt(overMedia ? "#FFFFFF" : metaColor)}
    </View>
  );

  const announcement = useMemo(
    () => parseAnnouncementMessage(messageType, message.content),
    [messageType, message.content],
  );

  if (isDeleted) {
    return (
      <View
        style={[
          styles.messageRow,
          isMine ? styles.myMessageRow : styles.otherMessageRow,
        ]}
      >
        <Pressable onLongPress={triggerLongPress} delayLongPress={300}>
          <View
            ref={actionAnchor}
            collapsable={false}
            style={[
              styles.messageBubble,
              isMine ? styles.myBubble : styles.otherBubble,
              { opacity: 0.78 },
            ]}
          >
            <View style={styles.messageContentRow}>
              <View style={metaStyles.deletedRow}>
                <AppIcon name="ban-outline" size={14} color={metaColor} />
                <Text
                  style={[
                    styles.messageText,
                    isMine ? styles.myMessageText : styles.otherMessageText,
                    { fontStyle: "italic", color: metaColor },
                  ]}
                >
                  {isMine
                    ? "You deleted this message"
                    : "This message was deleted"}
                </Text>
              </View>
              {renderMetaFooter()}
            </View>
          </View>
        </Pressable>
      </View>
    );
  }

  if (announcement) {
    const isAssignment = announcement.kind === "ASSIGNMENT";
    const accentColor = isAssignment
      ? theme.colors.tertiary
      : theme.colors.primary;
    const badgeBg = isAssignment
      ? theme.colors.tertiaryContainer
      : theme.colors.primaryContainer;
    const badgeFg = isAssignment
      ? theme.colors.onTertiaryContainer
      : theme.colors.onPrimaryContainer;

    return (
      <View
        ref={actionAnchor}
        collapsable={false}
        style={announcementStyles.wrapper}
      >
        <Pressable
          onPress={() => onOpenAnnouncement?.(announcement.kind)}
          onLongPress={triggerLongPress}
          delayLongPress={300}
          style={[
            announcementStyles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.outlineVariant,
              borderLeftColor: accentColor,
            },
          ]}
        >
          <View style={announcementStyles.topRow}>
            <View
              style={[announcementStyles.badge, { backgroundColor: badgeBg }]}
            >
              <AppIcon
                name={isAssignment ? "document-text" : "megaphone"}
                size={14}
                color={badgeFg}
              />
              <Text style={[announcementStyles.badgeText, { color: badgeFg }]}>
                {isAssignment ? "ASSIGNMENT" : "NOTICE & ANNOUNCEMENT"}
              </Text>
            </View>

            {!!message.sender_name && (
              <Text
                numberOfLines={1}
                style={[
                  announcementStyles.senderText,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {message.sender_name}
              </Text>
            )}
          </View>

          <Text
            style={[
              announcementStyles.title,
              { color: theme.colors.onSurface },
            ]}
          >
            {announcement.title}
          </Text>

          {!!announcement.dueText && (
            <View
              style={[
                announcementStyles.duePill,
                { backgroundColor: theme.colors.secondaryContainer },
              ]}
            >
              <AppIcon
                name="calendar-outline"
                size={13}
                color={theme.colors.onSecondaryContainer}
              />
              <Text
                style={[
                  announcementStyles.dueText,
                  { color: theme.colors.onSecondaryContainer },
                ]}
              >
                Due: {announcement.dueText}
              </Text>
            </View>
          )}

          {!!announcement.body && (
            <Text
              style={[
                announcementStyles.body,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              <LinkedText
                content={announcement.body}
                linkStyle={{
                  color: theme.colors.primary,
                  textDecorationLine: "underline",
                  fontWeight: "600",
                }}
                onLongPress={triggerLongPress}
              />
            </Text>
          )}

          {attachments.map((attachment, index) => {
            if (!attachment || typeof attachment !== "object") return null;

            const rawUrl =
              attachment.URL ??
              attachment.url ??
              attachment.FILE_URL ??
              attachment.file_url ??
              attachment.fileUrl ??
              attachment.FILE_PATH ??
              attachment.file_path ??
              attachment.filePath ??
              null;

            const url = unwrapMediaUrl(rawUrl) || rawUrl;
            if (!url) return null;

            const fileName = getReadableFileName(
              attachment.FILE_NAME ??
                attachment.file_name ??
                attachment.fileName ??
                attachment.name,
              url,
            );

            const rawType = String(
              attachment.FILE_TYPE ??
                attachment.file_type ??
                attachment.fileType ??
                attachment.MIME_TYPE ??
                attachment.mimeType ??
                "",
            ).toLowerCase();

            const urlStr = String(url);
            const isVideo =
              rawType.startsWith("video/") ||
              /\/video\/upload\//i.test(urlStr) ||
              VIDEO_EXT_REGEX.test(urlStr) ||
              VIDEO_EXT_REGEX.test(fileName);

            const isImage =
              !isVideo &&
              (rawType.startsWith("image/") ||
                IMAGE_EXT_REGEX.test(urlStr) ||
                IMAGE_EXT_REGEX.test(fileName));

            if (isImage || isVideo) {
              return (
                <MediaAttachmentView
                  key={
                    attachment.ATTACHMENT_ID ??
                    attachment.attachment_id ??
                    `${message.message_id}-att-${index}`
                  }
                  url={url}
                  isVideo={isVideo}
                  isImage={isImage}
                  fileName={fileName}
                  initialWidth={attachment.WIDTH ?? attachment.width ?? null}
                  initialHeight={attachment.HEIGHT ?? attachment.height ?? null}
                  styles={styles}
                  onLongPress={triggerLongPress}
                  onOpenModal={(aspectRatio, resolvedUri) =>
                    onOpenMedia?.({
                      url,
                      resolvedUri,
                      type: isVideo ? "video" : "image",
                      name: fileName,
                      aspectRatio,
                    })
                  }
                />
              );
            }

            return (
              <DocumentAttachmentView
                key={
                  attachment.ATTACHMENT_ID ??
                  attachment.attachment_id ??
                  `${message.message_id}-att-${index}`
                }
                url={url}
                fileName={fileName}
                isMine={false}
                theme={theme}
                styles={styles}
                onLongPress={triggerLongPress}
              />
            );
          })}

          <View
            style={[
              announcementStyles.footer,
              { borderTopColor: theme.colors.outlineVariant },
            ]}
          >
            <View style={announcementStyles.ctaRow}>
              <Text
                style={[announcementStyles.ctaText, { color: accentColor }]}
              >
                {isAssignment ? "View & Submit Assignment" : "View All Notices"}
              </Text>
              <AppIcon name="chevron-forward" size={15} color={accentColor} />
            </View>

            <View style={metaStyles.announcementMetaRow}>
              {isStarred && (
                <AppIcon
                  name="star"
                  size={12}
                  color="#F59E0B"
                  style={metaStyles.starIcon}
                />
              )}
              <Text
                style={[
                  announcementStyles.timeText,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {formatMessageTime(message.created_at)}
              </Text>
              {renderReceipt(theme.colors.onSurfaceVariant)}
            </View>
          </View>
        </Pressable>
      </View>
    );
  }

  const isReplyDeleted =
    replyPreview &&
    toFlagBool(
      replyPreview.is_deleted ??
        replyPreview.IS_DELETED ??
        replyPreview.deleted_for_all ??
        replyPreview.DELETED_FOR_ALL,
    );

  const renderedAttachments = attachments
    .map((attachment, index) => {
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

      const isAudio =
        (attachments.length === 1 && messageType === "AUDIO") ||
        rawTypeCandidates.some(
          (t) => t.startsWith("audio/") || t === "audio" || t === "voice",
        ) ||
        AUDIO_EXT_REGEX.test(urlStr) ||
        AUDIO_EXT_REGEX.test(fileNameStr);

      const isVideo =
        !isAudio &&
        ((attachments.length === 1 && messageType === "VIDEO") ||
          rawTypeCandidates.some(
            (t) => t.startsWith("video/") || t === "video",
          ) ||
          /\/video\/upload\//i.test(urlStr) ||
          VIDEO_EXT_REGEX.test(urlStr) ||
          VIDEO_EXT_REGEX.test(fileNameStr));

      const isDocument =
        !isAudio &&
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
        !isAudio &&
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

      if (isAudio) {
        return (
          <VoiceMessagePlayer
            key={
              attachment.ATTACHMENT_ID ??
              attachment.attachment_id ??
              `${message.message_id}-${index}`
            }
            url={url}
            fileName={fileName}
            isMine={isMine}
            theme={theme}
            onLongPress={triggerLongPress}
          />
        );
      }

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
            onLongPress={triggerLongPress}
            onOpenModal={(aspectRatio, resolvedUri) =>
              onOpenMedia?.({
                url,
                resolvedUri,
                type: isVideo ? "video" : "image",
                name: fileName,
                aspectRatio,
              })
            }
          />
        );
      }

      return (
        <DocumentAttachmentView
          key={
            attachment.ATTACHMENT_ID ??
            attachment.attachment_id ??
            `${message.message_id}-att-${index}`
          }
          url={url}
          fileName={fileName}
          isMine={isMine}
          theme={theme}
          styles={styles}
          onLongPress={triggerLongPress}
        />
      );
    })
    .filter(Boolean);
  const showMediaTimestamp =
    !message.content &&
    renderedAttachments.length > 0 &&
    renderedAttachments.every(({ type }) => type === MediaAttachmentView);

  return (
    <View
      style={[
        styles.messageRow,
        isMine ? styles.myMessageRow : styles.otherMessageRow,
      ]}
    >
      <Pressable onLongPress={triggerLongPress} delayLongPress={300}>
        <View
          ref={actionAnchor}
          collapsable={false}
          style={[
            styles.messageBubble,
            isMine ? styles.myBubble : styles.otherBubble,
            showMediaTimestamp && styles.mediaMessageBubble,
          ]}
        >
          {isForwarded && (
            <View style={metaStyles.forwardedRow}>
              <AppIcon name="arrow-redo-outline" size={12} color={metaColor} />
              <Text style={[metaStyles.forwardedText, { color: metaColor }]}>
                Forwarded
              </Text>
            </View>
          )}

          {!isMine && (
            <Text style={styles.senderName}>
              {message.sender_name || "User"}
            </Text>
          )}

          {replyPreview && (
            <View
              style={[
                metaStyles.replyQuote,
                {
                  borderLeftColor: isMine
                    ? theme.colors.onPrimaryContainer
                    : theme.colors.primary,
                  backgroundColor: isMine
                    ? "rgba(0,0,0,0.08)"
                    : "rgba(0,0,0,0.05)",
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  metaStyles.replyQuoteSender,
                  {
                    color: isMine
                      ? theme.colors.onPrimaryContainer
                      : theme.colors.primary,
                  },
                ]}
              >
                {String(replyPreview.sender_id) === String(currentUserId)
                  ? "You"
                  : replyPreview.sender_name || "User"}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  metaStyles.replyQuoteBody,
                  {
                    color: metaColor,
                    fontStyle: isReplyDeleted ? "italic" : "normal",
                  },
                ]}
              >
                {isReplyDeleted
                  ? "This message was deleted"
                  : replyPreview.content ||
                    (replyPreview.message_type === "IMAGE"
                      ? "Photo"
                      : replyPreview.message_type === "VIDEO"
                        ? "Video"
                        : replyPreview.message_type === "AUDIO"
                          ? "Voice message"
                          : "Attachment")}
              </Text>
            </View>
          )}

          {renderedAttachments.map((attachment, index) =>
            showMediaTimestamp && index === renderedAttachments.length - 1
              ? cloneElement(attachment, {
                  overlay: renderMetaFooter(styles.mediaTimestamp, true),
                })
              : attachment,
          )}

          {message.content ? (
            <View style={styles.messageContentRow}>
              <Text
                style={[
                  styles.messageText,
                  isMine ? styles.myMessageText : styles.otherMessageText,
                ]}
              >
                <LinkedText
                  content={message.content}
                  linkStyle={bubbleLinkStyle}
                  onLongPress={triggerLongPress}
                />
              </Text>

              {renderMetaFooter()}
            </View>
          ) : !showMediaTimestamp ? (
            <View
              style={[styles.messageContentRow, { justifyContent: "flex-end" }]}
            >
              {renderMetaFooter({ marginLeft: 0 })}
            </View>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

const metaStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-end",
    minHeight: 20,
    marginLeft: 8,
    gap: 4,
  },
  announcementMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  starIcon: {
    marginTop: -1,
  },
  inlineTimeText: {
    marginLeft: 0,
  },
  deletedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  forwardedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 3,
    opacity: 0.85,
  },
  forwardedText: {
    fontSize: 11.5,
    fontStyle: "italic",
    fontWeight: "500",
  },
  replyQuote: {
    borderLeftWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 6,
  },
  replyQuoteSender: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  replyQuoteBody: {
    fontSize: 12,
    marginTop: 1,
  },
});

const announcementStyles = StyleSheet.create({
  wrapper: {
    width: "100%",
    paddingHorizontal: 10,
    marginVertical: 8,
  },
  card: {
    width: "100%",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  senderText: {
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24,
    marginTop: 9,
  },
  duePill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 7,
  },
  dueText: {
    fontSize: 12,
    fontWeight: "600",
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    marginTop: 7,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  ctaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  ctaText: {
    fontSize: 13,
    fontWeight: "700",
  },
  timeText: {
    fontSize: 11,
  },
});

export default memo(MessageBubble);
