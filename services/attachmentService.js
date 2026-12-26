import { File, Paths } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

// checks camera permission
async function ensureCameraPermission() {
  if (Platform.OS === "web") return;
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      "Camera permission is required to capture photos or videos.",
    );
  }
}

// captures photo from camera
export async function capturePhotoFromCamera() {
  await ensureCameraPermission();

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"],
    allowsEditing: false,
    quality: 0.82,
  });

  if (result.canceled) return null;

  const asset = result.assets?.[0];
  if (!asset) return null;

  return {
    uri: asset.uri,
    name: asset.fileName || `photo_${Date.now()}.jpg`,
    mimeType: asset.mimeType || "image/jpeg",
    size: asset.fileSize || 0,
    width: asset.width ?? null,
    height: asset.height ?? null,
    kind: "image",
    file: asset.file || null,
  };
}

// records video from camera
export async function recordVideoFromCamera() {
  await ensureCameraPermission();

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ["videos"],
    allowsEditing: false,
    quality: 1,
  });

  if (result.canceled) return null;

  const asset = result.assets?.[0];
  if (!asset) return null;

  return {
    uri: asset.uri,
    name: asset.fileName || `video_${Date.now()}.mp4`,
    mimeType: asset.mimeType || "video/mp4",
    size: asset.fileSize || 0,
    width: asset.width ?? null,
    height: asset.height ?? null,
    kind: "video",
    file: asset.file || null,
  };
}

// picks media from gallery
export async function pickMediaFromGallery() {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsMultipleSelection: false,
    quality: 0.82,
  });

  if (result.canceled) return null;

  const asset = result.assets?.[0];
  if (!asset) return null;

  const isVideo = asset.type === "video";

  return {
    uri: asset.uri,
    name: asset.fileName || (isVideo ? "video.mp4" : "image.jpg"),
    mimeType: asset.mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
    size: asset.fileSize || 0,
    width: asset.width ?? null,
    height: asset.height ?? null,
    kind: isVideo ? "video" : "image",
    file: asset.file || null,
  };
}

// picks document from device
export async function pickDocumentFromDevice() {
  const result = await DocumentPicker.getDocumentAsync({
    type: "*/*",
    multiple: false,
    copyToCacheDirectory: true,
  });

  if (result.canceled) return null;

  const asset = result.assets?.[0];
  if (!asset) return null;

  return {
    uri: asset.uri,
    name: asset.name || "document",
    temporary: true,
    mimeType: asset.mimeType || "application/octet-stream",
    size: asset.size || 0,
    kind: "document",
    file: asset.file || null,
  };
}

const retainedAttachments = new Set();

// the outbox owns the picker copy until upload completes or the draft is discarded
export function retainAttachment(attachment) {
  retainedAttachments.add(attachment);
  return () => {
    retainedAttachments.delete(attachment);
    releaseAttachment(attachment);
  };
}

// delete only copies owned by the app's picker cache
export function releaseAttachment(attachment) {
  if (
    Platform.OS === "web" ||
    !attachment?.temporary ||
    !attachment.uri ||
    retainedAttachments.has(attachment)
  )
    return;
  const cache = Paths.cache.uri.replace(/\/$/, "") + "/";
  if (!attachment.uri.startsWith(cache)) return;
  try {
    const file = new File(attachment.uri);
    if (file.exists) file.delete();
  } catch {
    console.warn("Could not remove cached attachment.");
  }
}
