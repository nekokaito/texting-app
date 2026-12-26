import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import * as FileSystem from "expo-file-system";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Platform } from "react-native";

import { stopAllMediaPlayback } from "../components/chat/VoiceMessagePlayer";

// formats audio duration
export function formatAudioDuration(seconds) {
  const totalSecs = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

// manages recording and preparing a voice message
export function useVoiceRecorder() {
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder, 250);
  const [isPreparing, setIsPreparing] = useState(false);
  const activeRecordingRef = useRef(false);

  const resetAudioMode = useCallback(async () => {
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
    } catch {}
  }, []);

  useEffect(() => {
    return () => {
      if (activeRecordingRef.current) {
        audioRecorder.stop().catch(() => {});
        resetAudioMode();
      }
    };
  }, [audioRecorder, resetAudioMode]);

  // requests microphone permission and starts recording
  const startRecording = useCallback(async () => {
    if (isPreparing || recorderState.isRecording) return false;

    try {
      setIsPreparing(true);
      stopAllMediaPlayback();

      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Microphone Permission",
          "Please allow microphone access to record voice messages.",
        );
        return false;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      activeRecordingRef.current = true;
      return true;
    } catch (err) {
      console.error("Start voice recording error:", err);
      activeRecordingRef.current = false;
      await resetAudioMode();
      Alert.alert(
        "Recording Error",
        err.message || "Could not start voice recording.",
      );
      return false;
    } finally {
      setIsPreparing(false);
    }
  }, [audioRecorder, isPreparing, recorderState.isRecording, resetAudioMode]);

  const cancelRecording = useCallback(async () => {
    try {
      if (recorderState.isRecording || activeRecordingRef.current) {
        await audioRecorder.stop();
      }
    } catch {}
    activeRecordingRef.current = false;
    await resetAudioMode();
  }, [audioRecorder, recorderState.isRecording, resetAudioMode]);

  // stops recording and returns the audio for sending
  const stopAndGetRecording = useCallback(async () => {
    const durationMs = recorderState.durationMillis || 0;

    try {
      await audioRecorder.stop();
    } catch (err) {
      console.error("Stop voice recording error:", err);
      activeRecordingRef.current = false;
      await resetAudioMode();
      return null;
    }

    activeRecordingRef.current = false;
    await resetAudioMode();

    const uri = audioRecorder.uri;
    if (!uri) return null;

    if (durationMs < 500) {
      Alert.alert(
        "Too Short",
        "Hold or record a little longer to send a voice message.",
      );
      return null;
    }

    let fileSize = 0;
    if (Platform.OS !== "web") {
      try {
        if (FileSystem.File) {
          const info = new FileSystem.File(uri);
          fileSize = info.size || 0;
        } else {
          const info = await FileSystem.getInfoAsync(uri);
          fileSize = info.size || 0;
        }
      } catch {}
    }

    const isWeb = Platform.OS === "web";
    return {
      uri,
      name: `voice_${Date.now()}.${isWeb ? "webm" : "m4a"}`,
      mimeType: isWeb ? "audio/webm" : "audio/mp4",
      size: fileSize,
      kind: "audio",
      temporary: true,
      durationSeconds: Math.max(1, Math.round(durationMs / 1000)),
    };
  }, [audioRecorder, recorderState.durationMillis, resetAudioMode]);

  return {
    isRecording: Boolean(recorderState.isRecording),
    isPreparing,
    durationSeconds: Math.floor((recorderState.durationMillis || 0) / 1000),
    startRecording,
    cancelRecording,
    stopAndGetRecording,
  };
}
