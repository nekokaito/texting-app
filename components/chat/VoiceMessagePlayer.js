import AppIcon from "../AppIcon";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { useEffect, useId } from "react";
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

const playbackStoppers = new Map();
let activePlaybackId = null;

export function registerPlaybackStopper(id, stopFn) {
  if (!id || typeof stopFn !== "function") return () => {};
  playbackStoppers.set(id, stopFn);
  return () => {
    playbackStoppers.delete(id);
    if (activePlaybackId === id) {
      activePlaybackId = null;
    }
  };
}

// stops other media before starting a new player
export function stopAllMediaPlayback(exceptId = null) {
  for (const [id, stopFn] of playbackStoppers.entries()) {
    if (id !== exceptId) {
      try {
        stopFn();
      } catch {}
    }
  }
  if (!exceptId) {
    activePlaybackId = null;
  }
}

export default function VoiceMessagePlayer({
  url,
  fileName,
  isMine,
  theme,
  onLongPress,
}) {
  const playerId = useId();
  const playbackUri = getProxyMediaUrl(url, fileName);
  const player = useAudioPlayer(playbackUri ? { uri: playbackUri } : null);
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    return registerPlaybackStopper(playerId, () => {
      try {
        player.pause();
      } catch {}
    });
  }, [playerId, player]);

  useEffect(() => {
    if (status.didJustFinish) {
      if (activePlaybackId === playerId) {
        activePlaybackId = null;
      }
      player.seekTo(0);
    }
  }, [status.didJustFinish, player, playerId]);

  const duration = Number(status.duration) || 0;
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

  const handleTogglePlay = async () => {
    if (!playbackUri) return;

    if (status.playing) {
      player.pause();
      if (activePlaybackId === playerId) {
        activePlaybackId = null;
      }
      return;
    }

    stopAllMediaPlayback(playerId);
    activePlaybackId = playerId;

    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
    } catch {}

    try {
      player.muted = false;
      player.volume = 1;
    } catch {}

    if (duration > 0 && currentTime >= duration - 0.05) {
      await player.seekTo(0);
    }

    player.play();
  };

  const handleSeek = (event) => {
    if (!duration || duration <= 0) return;
    const { locationX } = event.nativeEvent;
    const barWidth = 148;
    const ratio = Math.min(1, Math.max(0, locationX / barWidth));
    player.seekTo(ratio * duration);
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
              isMine
                ? theme.colors.onPrimary
                : theme.colors.onPrimaryContainer
            }
          />
        ) : (
          <AppIcon
            name={status.playing ? "pause" : "play"}
            size={19}
            color={
              isMine
                ? theme.colors.onPrimary
                : theme.colors.onPrimaryContainer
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