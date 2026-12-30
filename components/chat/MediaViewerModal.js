import AppIcon from "../AppIcon";
import { setAudioModeAsync } from "expo-audio";
import { useVideoPlayer, VideoView } from "expo-video";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import {
  AppState,
  Image,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getProxyMediaUrl } from "../../utils/mediaUtils";
import { stopAllMediaPlayback } from "./VoiceMessagePlayer";

// Mounted ONLY while modal is visible so closing immediately stops all audio/video playback
function ModalVideoPlayer({
  sourceUri,
  width,
  height,
  savedPositionRef,
  didFinishRef,
}) {
  const player = useVideoPlayer(sourceUri, (playerInstance) => {
    playerInstance.loop = false;

    setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    }).catch(() => {});

    if (didFinishRef.current) {
      didFinishRef.current = false;
      savedPositionRef.current = 0;
      playerInstance.currentTime = 0;
      playerInstance.play();
    } else if (savedPositionRef.current > 0) {
      playerInstance.currentTime = savedPositionRef.current;
      playerInstance.play();
    } else {
      playerInstance.play();
    }
  });

  useEffect(() => {
    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state !== "active" && player.playing) player.pause();
    });
    const endSub = player.addListener("playToEnd", () => {
      didFinishRef.current = true;
      savedPositionRef.current = 0;
    });

    const playingSub = player.addListener("playingChange", ({ isPlaying }) => {
      if (!isPlaying && !didFinishRef.current) {
        savedPositionRef.current = player.currentTime || 0;
      }
    });

    return () => {
      if (!didFinishRef.current && player.currentTime > 0) {
        savedPositionRef.current = player.currentTime;
      }
      try {
        player.pause();
      } catch (e) {}
      appStateSub.remove();
      endSub.remove();
      playingSub.remove();
    };
  }, [player, didFinishRef, savedPositionRef]);

  return (
    <View style={[styles.videoFrame, { width, height }]}>
      <VideoView
        key={sourceUri}
        style={{ width, height }}
        player={player}
        contentFit="contain"
        allowsFullscreen
        allowsPictureInPicture
        nativeControls
      />
    </View>
  );
}

// opens chat media in a viewer with sharing controls
export default function MediaViewerModal({
  visible,
  mediaUrl,
  resolvedUri = "",
  mediaType = "image",
  fileName = "media",
  aspectRatio = 16 / 9,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const proxyUrl = getProxyMediaUrl(mediaUrl, fileName);
  const playbackSource =
    mediaType === "video" && resolvedUri ? resolvedUri : proxyUrl;

  const [stageSize, setStageSize] = useState({
    width: windowWidth,
    height: Math.max(200, windowHeight - insets.top - insets.bottom - 56),
  });

  const savedPositionRef = useRef(0);
  const didFinishRef = useRef(false);
  const lastMediaKeyRef = useRef("");

  // Stop any playing voice message whenever an image or video opens
  useEffect(() => {
    if (visible) {
      stopAllMediaPlayback();
    }
  }, [visible, mediaUrl, mediaType]);

  // Reset playback state when opening a different video
  useEffect(() => {
    const mediaKey = `${mediaType}:${mediaUrl}`;
    if (lastMediaKeyRef.current !== mediaKey) {
      lastMediaKeyRef.current = mediaKey;
      savedPositionRef.current = 0;
      didFinishRef.current = false;
    }
  }, [mediaType, mediaUrl]);

  // opens the current attachment outside the app
  const handleOpenExternal = async () => {
    try {
      if (Platform.OS === "web") {
        window.open(proxyUrl, "_blank");
      } else {
        await WebBrowser.openBrowserAsync(proxyUrl, {
          presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
        });
      }
    } catch (err) {
      console.error("Error opening media in browser:", err);
    }
  };

  const handleShare = async () => {
    try {
      await Share.share({
        url: proxyUrl,
        message: `Check out this ${mediaType}: ${proxyUrl}`,
      });
    } catch (err) {
      console.error("Error sharing media:", err);
    }
  };

  // Fit media cleanly inside the exact stage below the header and above bottom safe area
  const safeAspectRatio =
    Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 16 / 9;

  const availableWidth = Math.max(100, stageSize.width);
  const availableHeight = Math.max(100, stageSize.height);

  let fittedWidth = availableWidth;
  let fittedHeight = fittedWidth / safeAspectRatio;

  if (fittedHeight > availableHeight) {
    fittedHeight = availableHeight;
    fittedWidth = fittedHeight * safeAspectRatio;
  }

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        {/* Top Header Bar in normal flex flow so media never overlaps it */}
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.iconButton}>
            <AppIcon name="close" size={26} color="#FFFFFF" />
          </Pressable>

          <Text numberOfLines={1} style={styles.title}>
            {fileName ||
              (mediaType === "video" ? "Video Player" : "Image View")}
          </Text>

          <View style={styles.headerActions}>
            <Pressable onPress={handleShare} style={styles.iconButton}>
              <AppIcon name="share-outline" size={22} color="#FFFFFF" />
            </Pressable>
            <Pressable onPress={handleOpenExternal} style={styles.iconButton}>
              <AppIcon name="open-outline" size={22} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>

        {/* Centered Media Stage occupying remaining viewport space */}
        <View
          style={styles.body}
          onLayout={({ nativeEvent }) => {
            const { width, height } = nativeEvent.layout;
            if (width > 0 && height > 0) {
              setStageSize({ width, height });
            }
          }}
        >
          {visible && mediaType === "video" && playbackSource ? (
            <ModalVideoPlayer
              key={playbackSource}
              sourceUri={playbackSource}
              width={fittedWidth}
              height={fittedHeight}
              savedPositionRef={savedPositionRef}
              didFinishRef={didFinishRef}
            />
          ) : visible ? (
            <Image
              source={{ uri: proxyUrl }}
              style={{ width: availableWidth, height: availableHeight }}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.96)",
  },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 15,
    backgroundColor: "rgba(0, 0, 0, 0.85)",
    zIndex: 10,
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
  },
  title: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
    marginHorizontal: 10,
    textAlign: "center",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  body: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  videoFrame: {
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
});
