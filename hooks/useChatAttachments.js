import { Alert } from "react-native";
import {
  capturePhotoFromCamera,
  pickDocumentFromDevice,
  pickMediaFromGallery,
  recordVideoFromCamera,
} from "../services/attachmentService";

// passes camera and picker results into the chat attachment flow
export function useChatAttachments({
  onAttachmentSelected,
  onCloseMenu,
}) {
  const capturePhoto = async () => {
    onCloseMenu?.();

    try {
      const attachment = await capturePhotoFromCamera();
      if (attachment) {
        onAttachmentSelected(attachment);
      }
    } catch (err) {
      console.error("Camera photo error:", err);
      Alert.alert(
        "Unable to take photo",
        err.message || "Please try again.",
      );
    }
  };

  const recordVideo = async () => {
    onCloseMenu?.();

    try {
      const attachment = await recordVideoFromCamera();
      if (attachment) {
        onAttachmentSelected(attachment);
      }
    } catch (err) {
      console.error("Camera video error:", err);
      Alert.alert(
        "Unable to record video",
        err.message || "Please try again.",
      );
    }
  };

  const pickMedia = async () => {
    onCloseMenu?.();

    try {
      const attachment = await pickMediaFromGallery();
      if (attachment) {
        onAttachmentSelected(attachment);
      }
    } catch (err) {
      console.error("Media picker error:", err);
      Alert.alert(
        "Unable to open gallery",
        err.message || "Please try again.",
      );
    }
  };

  const pickDocument = async () => {
    onCloseMenu?.();

    try {
      const attachment = await pickDocumentFromDevice();
      if (attachment) {
        onAttachmentSelected(attachment);
      }
    } catch (err) {
      console.error("Document picker error:", err);
      Alert.alert(
        "Unable to open documents",
        err.message || "Please try again.",
      );
    }
  };

  return {
    capturePhoto,
    recordVideo,
    pickMedia,
    pickDocument,
  };
}