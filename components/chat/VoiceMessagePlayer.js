import AppIcon from "../AppIcon";
import { setAudioModeAsync, createAudioPlayer } from "expo-audio";
import { useEffect, useId, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { formatAudioDuration } from "../../hooks/useVoiceRecorder";
import { getProxyMediaUrl } from "../../utils/mediaUtils";

import { createVoicePlayback } from "../../utils/voicePlayback.mjs";

const playback = createVoicePlayback(createAudioPlayer, () =>
  setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }),
);

// stops all media playback
export function stopAllMediaPlayback() {
  playback.stop();
}

// voice message player component
export default function VoiceMessagePlayer({
  url,
  fileName,
  isMine,
  theme,
  durationSeconds,
  onLongPress,
}) {
  const playerId = useId();
  const playbackUri = getProxyMediaUrl(url, fileName);
  const [status, setStatus] = useState({});

  useEffect(
    () => () => playback.stop(playerId, false),
    [playerId, playbackUri],
  );

  const duration = Number(status.duration) || Number(durationSeconds) || 0;
  const currentTime = Number(status.currentTime) || 0;
  const progress =
    duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  const accentColor = isMine
    ? theme.colors.onPrimaryContainer
    : theme.colors.primary;
  const trackBg = isMine
    ? "rgba(0, 0, 0, 0.16)"
    : theme.dark
      ? "rgba(255, 255, 255, 0.16)"
      : "rgba(0, 0, 0, 0.12)";
  const subColor = isMine
    ? theme.colors.onPrimaryContainer
    : theme.colors.onSurfaceVariant;

  // pauses or resumes the voice message
  const handleTogglePlay = () => {
    if (!playbackUri) return;
    void playback
      .toggle(playerId, playbackUri, status, (update) =>
        setStatus((previous) => ({ ...previous, ...update })),
      )
      .catch((error) => console.warn("Voice playback failed:", error.message));
  };

  const handleSeek = (event) => {
    if (!duration) return;
    const { locationX } = event.nativeEvent;
    const ratio = Math.min(1, Math.max(0, locationX / 148));
    const seconds = ratio * duration;
    Promise.resolve(playback.seek(playerId, seconds))
      .then(() => {
        setStatus((previous) => ({ ...previous, currentTime: seconds }));
      })
      .catch((error) => console.warn("Voice seek failed:", error.message));
  };

  const displayedTime =
    status.playing || currentTime > 0
      ? formatAudioDuration(currentTime)
      : duration > 0
        ? formatAudioDuration(duration)
        : "0:00";

  return (
    <Pressable
      onLongPress={onLongPress}
      delayLongPress={300}
      style={playerStyles.container}
    >
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={handleTogglePlay}
        onLongPress={onLongPress}
        style={[
          playerStyles.playButton,
          {
            backgroundColor: isMine
              ? theme.colors.primary
              : theme.colors.primaryContainer,
          },
        ]}
      >
        {status.isBuffering && !status.playing ? (
          <ActivityIndicator
            size="small"
            color={
              isMine ? theme.colors.onPrimary : theme.colors.onPrimaryContainer
            }
          />
        ) : (
          <AppIcon
            name={status.playing ? "pause" : "play"}
            size={19}
            color={
              isMine ? theme.colors.onPrimary : theme.colors.onPrimaryContainer
            }
            style={!status.playing ? { marginLeft: 2 } : undefined}
          />
        )}
      </TouchableOpacity>

      <View style={playerStyles.rightSection}>
        <Pressable
          onPress={handleSeek}
          onLongPress={onLongPress}
          style={playerStyles.trackHitArea}
        >
          <View style={[playerStyles.trackBar, { backgroundColor: trackBg }]}>
            <View
              style={[
                playerStyles.trackFill,
                {
                  width: `${Math.round(progress * 100)}%`,
                  backgroundColor: accentColor,
                },
              ]}
            />
          </View>
        </Pressable>

        <View style={playerStyles.bottomRow}>
          <View style={playerStyles.micTag}>
            <AppIcon name="mic" size={11} color={subColor} />
            <Text style={[playerStyles.durationText, { color: subColor }]}>
              {displayedTime}
            </Text>
          </View>

          {duration > 0 && (status.playing || currentTime > 0) && (
            <Text style={[playerStyles.durationText, { color: subColor }]}>
              {formatAudioDuration(duration)}
            </Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}

const playerStyles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 215,
    maxWidth: 255,
    paddingVertical: 4,
    paddingRight: 4,
    gap: 10,
  },
  playButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  rightSection: {
    flex: 1,
  },
  trackHitArea: {
    paddingVertical: 8,
  },
  trackBar: {
    width: 148,
    height: 4,
    borderRadius: 2,
    overflow: "hidden",
  },
  trackFill: {
    height: "100%",
    borderRadius: 2,
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: 148,
  },
  micTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  durationText: {
    fontSize: 11,
    fontWeight: "600",
    opacity: 0.85,
  },
});
