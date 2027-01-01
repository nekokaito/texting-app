import AppIcon from "../AppIcon";
import { Image as ExpoImage } from "expo-image";
import {
  cloneElement,
  Fragment,
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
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
import { getChatMediaPreviewUrls } from "../../utils/chatMediaPreview.mjs";
import { parseAnnouncementMessage } from "../../utils/announcementMessage.mjs";
import { splitMentionText } from "../../utils/groupMentions.mjs";
import { getProxyMediaUrl, openDocumentInApp } from "../../utils/mediaUtils";
import {
  formatMessageTime,
  getMessageDisplayContent,
} from "../../utils/messageUtils";
import VoiceMessagePlayer from "./VoiceMessagePlayer";
import { getMyReaction } from "../../constants/reactions";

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

// removes trailing punctuation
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

// opens url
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

// converts a stored flag to a boolean
function toFlagBool(value) {
  return (
    value === true || value === 1 || String(value || "").toUpperCase() === "Y"
  );
}

// renders forwarded label
function renderForwardedLabel(color) {
  return (
    <View style={metaStyles.forwardedRow}>
      <AppIcon name="arrow-redo-outline" size={12} color={color} />
      <Text style={[metaStyles.forwardedText, { color }]}>Forwarded</Text>
    </View>
  );
}

// shows the source group of a forwarded announcement
function AnnouncementOrigin({ origin, isAssignment, colors }) {
  const captionColor = { color: colors.onSurfaceVariant };
  const avatarColor = { backgroundColor: colors.secondaryContainer };

  return (
    <View style={announcementStyles.origin}>
      <View style={announcementStyles.originRow}>
        <View style={[announcementStyles.originAvatar, avatarColor]}>
          <AppIcon
            name="people"
            size={15}
            color={colors.onSecondaryContainer}
          />
        </View>
        <Text style={[announcementStyles.originText, captionColor]}>
          {origin.group}
        </Text>
      </View>
      <View style={announcementStyles.originRow}>
        <View style={[announcementStyles.originAvatar, avatarColor]}>
          <Text
            style={[
              announcementStyles.originInitial,
              { color: colors.onSecondaryContainer },
            ]}
          >
            {Array.from(origin.author)[0]?.toUpperCase()}
          </Text>
          {!!origin.avatar && (
            <ExpoImage
              accessibilityLabel={`${origin.author}'s profile picture`}
              source={{ uri: origin.avatar }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
          )}
        </View>
        <Text style={[announcementStyles.originText, captionColor]}>
          {isAssignment ? "Assigned by " : "Posted by "}
          {origin.author}
        </Text>
      </View>
    </View>
  );
}

// calculates media dimensions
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

// gets readable file name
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

// shows image and video previews and handles opening them
function MediaAttachmentView({
  url,
  isVideo,
  fileName,
  initialWidth,
  initialHeight,
  styles,
  onOpenModal,
  onLongPress,
  overlay,
}) {
  const canonicalUrl = unwrapMediaUrl(url) || url;
  const fallbackUri =
    isVideo && !/^https?:/i.test(canonicalUrl)
      ? ""
      : getProxyMediaUrl(
          isVideo
            ? getVideoThumbnailUrl(canonicalUrl)
            : toDisplayableImageUrl(canonicalUrl, fileName),
          fileName,
        );
  const previewUris = getChatMediaPreviewUrls(
    canonicalUrl,
    isVideo,
    fallbackUri,
  );
  const [preview, setPreview] = useState(null);
  const currentPreview = preview?.url === canonicalUrl ? preview : null;
  const previewIndex = currentPreview?.index ?? 0;
  const displayUri = previewUris[previewIndex];

  const cacheKey = String(canonicalUrl);

  const hasKnownDimensions = Boolean(
    initialWidth && initialHeight && Number(initialHeight) > 0,
  );

  const initialRatio = useMemo(() => {
    if (hasKnownDimensions) {
      const r = Number(initialWidth) / Number(initialHeight);
      setCachedAspectRatio(cacheKey, r);
      return r;
    }
    const cachedRatio = getCachedAspectRatio(cacheKey);
    if (cachedRatio) {
      return cachedRatio;
    }
    return isVideo ? 9 / 16 : 4 / 3;
  }, [cacheKey, hasKnownDimensions, initialWidth, initialHeight, isVideo]);

  const aspectRatio = currentPreview?.ratio ?? initialRatio;

  const handleLoad = ({ source }) => {
    let ratio;
    if (!hasKnownDimensions && source?.width > 0 && source?.height > 0) {
      ratio = source.width / source.height;
      setCachedAspectRatio(cacheKey, ratio);
    }
    setPreview({ url: canonicalUrl, index: previewIndex, loaded: true, ratio });
  };

  // the player consumes ranges from the proxy only while the viewer is open
  const handleMediaPress = () => {
    onOpenModal(
      aspectRatio,
      isVideo ? getProxyMediaUrl(canonicalUrl, fileName) : "",
    );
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
        accessibilityLabel={isVideo ? "Play video" : "View image"}
        onPress={handleMediaPress}
        onLongPress={onLongPress}
        delayLongPress={300}
        style={[
          styles.chatAttachmentMediaBox,
          { width: dimensions.width, height: dimensions.height },
        ]}
      >
        {displayUri ? (
          <ExpoImage
            key={displayUri}
            source={{ uri: displayUri }}
            style={styles.chatAttachmentImageDynamic}
            contentFit="cover"
            cachePolicy="memory-disk"
            loading="eager"
            onLoad={handleLoad}
            onError={() =>
              setPreview({ url: canonicalUrl, index: previewIndex + 1 })
            }
          />
        ) : null}

        {!isVideo && !currentPreview?.loaded ? (
          <View style={styles.imageLoading} pointerEvents="none">
            {displayUri ? (
              <ActivityIndicator size="small" />
            ) : (
              <Text style={styles.imageUnavailable}>Preview unavailable</Text>
            )}
          </View>
        ) : null}

        {isVideo ? (
          <View style={styles.videoCenterOverlay}>
            <View style={styles.playIconCircleLarge}>
              <AppIcon
                name="play"
                size={30}
                color="#101110"
                style={styles.playIconOffset}
              />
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

// document attachment view component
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
  onOpenSubmission,
  onOpenMention,
  onOpenReactions,
  onUnsentMessage,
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
  const reactionSummary = Array.isArray(message.reactions)
    ? message.reactions
    : [];
  const myReactionEmoji = getMyReaction(
    message.reaction_details,
    currentUserId,
  );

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
    if (message.local_status) {
      onUnsentMessage?.(message);
      return;
    }
    actionAnchor.current?.measureInWindow((x, y, width, height) => {
      onLongPress(message, { x, y, width, height });
    });
  }, [message, onLongPress, onUnsentMessage]);

  // renders receipt
  const renderReceipt = (color) =>
    isMine &&
    !isDeleted &&
    (message.local_status ? (
      <Text
        accessibilityRole={
          message.local_status === "failed" ? "button" : undefined
        }
        onPress={
          message.local_status === "failed" ? triggerLongPress : undefined
        }
        style={[styles.messageTime, { color }]}
      >
        {message.local_status === "failed"
          ? "Failed · Retry"
          : message.local_status === "uploading"
            ? "Uploading…"
            : "Sending…"}
      </Text>
    ) : (
      <AppIcon
        name={messageStatus === "SEEN" ? "check-all" : "check"}
        size={15}
        color={color}
        accessible
        accessibilityLabel={messageStatus === "SEEN" ? "Read" : "Sent"}
      />
    ));

  // renders the message time and delivery status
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
    () => parseAnnouncementMessage(messageType, message.content, isForwarded),
    [messageType, message.content, isForwarded],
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
    const canOpen = !isForwarded || !!announcement.sourceChatId;
    const announcementAttachments =
      isForwarded && isAssignment ? [] : attachments;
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
          onPress={
            canOpen
              ? () =>
                  onOpenAnnouncement?.(
                    announcement.kind,
                    announcement.sourceChatId,
                  )
              : undefined
          }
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
          {isForwarded && renderForwardedLabel(theme.colors.onSurfaceVariant)}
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
                {isAssignment
                  ? announcement.termLabel || "ASSIGNMENT"
                  : "NOTICE & ANNOUNCEMENT"}
              </Text>
            </View>

            {!announcement.origin && !!message.sender_name && (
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

          {!!announcement.origin && (
            <AnnouncementOrigin
              origin={announcement.origin}
              isAssignment={isAssignment}
              colors={theme.colors}
            />
          )}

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

          {announcementAttachments.map((attachment, index) => {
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
            {canOpen && (
              <View style={announcementStyles.ctaRow}>
                <Text
                  style={[announcementStyles.ctaText, { color: accentColor }]}
                >
                  {announcement.sourceChatId
                    ? "Open Group Assignments"
                    : isAssignment
                      ? "View & Submit Assignment"
                      : "View All Notices"}
                </Text>
                <AppIcon name="chevron-forward" size={15} color={accentColor} />
              </View>
            )}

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
            durationSeconds={attachment.DURATION_SECONDS}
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
          {isForwarded && renderForwardedLabel(metaColor)}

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
                  : getMessageDisplayContent(replyPreview) ||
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
                {splitMentionText(
                  String(message.content),
                  message.mention_ranges,
                ).map(({ text, mention, target }, index) =>
                  mention ? (
                    <Text
                      key={index}
                      style={bubbleLinkStyle}
                      accessibilityRole={onOpenMention ? "button" : undefined}
                      onLongPress={triggerLongPress}
                      onPress={
                        onOpenMention
                          ? (event) => {
                              event.stopPropagation();
                              const { pageX, pageY } = event.nativeEvent;
                              if (
                                Number.isFinite(pageX) &&
                                Number.isFinite(pageY) &&
                                (pageX || pageY)
                              ) {
                                onOpenMention({
                                  text,
                                  target,
                                  anchor: { x: pageX, y: pageY },
                                });
                              } else {
                                actionAnchor.current?.measureInWindow(
                                  (x, y, width, height) =>
                                    onOpenMention({
                                      text,
                                      target,
                                      anchor: { x, y, width, height },
                                    }),
                                );
                              }
                            }
                          : undefined
                      }
                    >
                      {text}
                    </Text>
                  ) : (
                    <LinkedText
                      key={index}
                      content={text}
                      linkStyle={bubbleLinkStyle}
                      onLongPress={triggerLongPress}
                    />
                  ),
                )}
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

          {!isForwarded &&
            Boolean(message.submission_ref?.assignmentId) &&
            Boolean(onOpenSubmission) && (
              <TouchableOpacity
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="View submission"
                onPress={() => onOpenSubmission(message.submission_ref)}
                style={[
                  metaStyles.submissionBtn,
                  {
                    borderColor: isMine
                      ? theme.colors.onPrimaryContainer
                      : theme.colors.primary,
                  },
                ]}
              >
                <AppIcon
                  name="eye-outline"
                  size={14}
                  color={
                    isMine
                      ? theme.colors.onPrimaryContainer
                      : theme.colors.primary
                  }
                />
                <Text
                  style={[
                    metaStyles.submissionBtnText,
                    {
                      color: isMine
                        ? theme.colors.onPrimaryContainer
                        : theme.colors.primary,
                    },
                  ]}
                >
                  View
                </Text>
              </TouchableOpacity>
            )}
        </View>
      </Pressable>
      {reactionSummary.length > 0 && (
        <Pressable
          onPress={() => onOpenReactions?.(message)}
          accessibilityRole="button"
          accessibilityLabel="View reactions"
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 4,
            marginTop: 4,
            paddingHorizontal: 4,
            alignSelf: isMine ? "flex-end" : "flex-start",
          }}
        >
          {reactionSummary.map((group) => {
            const emoji = group.emoji || group.EMOJI;
            const count = Number(group.count ?? group.COUNT ?? 0);
            if (!emoji || count <= 0) return null;
            const active = myReactionEmoji === emoji;
            return (
              <View
                key={emoji}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3,
                  paddingHorizontal: 7,
                  paddingVertical: 2,
                  borderRadius: 12,
                  borderWidth: StyleSheet.hairlineWidth,
                  backgroundColor: active
                    ? theme.colors.primaryContainer
                    : theme.colors.surface,
                  borderColor: active
                    ? theme.colors.primary
                    : theme.colors.outlineVariant,
                }}
              >
                <Text style={{ fontSize: 14 }}>{emoji}</Text>
                {count > 1 && (
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: "700",
                      color: active
                        ? theme.colors.onPrimaryContainer
                        : theme.colors.onSurfaceVariant,
                    }}
                  >
                    {count}
                  </Text>
                )}
              </View>
            );
          })}
        </Pressable>
      )}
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
  submissionBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  submissionBtnText: {
    fontSize: 12.5,
    fontWeight: "700",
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
  origin: {
    gap: 6,
    marginTop: 8,
  },
  originRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  originAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  originText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  originInitial: {
    fontSize: 12,
    fontWeight: "700",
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
