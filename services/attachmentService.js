import { File, Paths } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

const MIME_TO_EXT = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/bmp": "bmp",
  "image/avif": "avif",
  "image/tiff": "tif",
  "image/tif": "tif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/x-m4v": "m4v",
  "video/3gpp": "3gp",
  "video/x-matroska": "mkv",
};

function cleanMime(mimeType) {
  return String(mimeType || "").toLowerCase().split(";")[0].trim();
}

function getExtensionFromPath(value) {
  const leaf = String(value || "").split(/[?#]/)[0].split("/").pop() || "";
  const dot = leaf.lastIndexOf(".");
  if (dot <= 0 || dot === leaf.length - 1) return "";
  return leaf.slice(dot + 1).toLowerCase();
}

function deriveMimeFromDataUri(uri) {
  const match = /^data:([^;,]+)/i.exec(String(uri || ""));
  return match ? cleanMime(match[1]) : "";
}

function deriveExtension(mimeType, name, kind) {
  const fromMime = MIME_TO_EXT[cleanMime(mimeType)];
  if (fromMime) return fromMime;
  const fromName = getExtensionFromPath(name);
  if (fromName) return fromName;
  return kind === "video" ? "mp4" : "jpg";
}

function normalizeAssetName(rawName, mimeType, kind, prefix) {
  const ext = deriveExtension(mimeType, rawName, kind);
  const trimmed = String(rawName || "").trim();
  if (!trimmed) return `${prefix}_${Date.now()}.${ext}`;
  const currentExt = getExtensionFromPath(trimmed);
  if (!currentExt) return `${trimmed}.${ext}`;
  const mimeExt = MIME_TO_EXT[cleanMime(mimeType)];
  // align extension with reported mime (e.g. .heic filename with image/jpeg bytes)
  if (mimeExt && currentExt !== mimeExt && !(currentExt === "jpeg" && mimeExt === "jpg")) {
    return `${trimmed.slice(0, -(currentExt.length + 1))}.${mimeExt}`;
  }
  return trimmed;
}

function readNativeFileSize(uri) {
  if (Platform.OS === "web" || !uri) return 0;
  try {
    return new File(uri).size || 0;
  } catch {
    return 0;
  }
}

// copy content://, ph://, extension-less, or mime-mismatched URIs into cache with the right extension
async function prepareNativeUri(uri, name, mimeType, kind) {
  if (Platform.OS === "web" || !uri) {
    return { uri, temporary: false, size: 0 };
  }
  const lowerUri = String(uri).toLowerCase();
  const isSpecialScheme =
    lowerUri.startsWith("content://") || lowerUri.startsWith("ph://");
  const uriExt = getExtensionFromPath(uri);
  const expectedExt = deriveExtension(mimeType, name, kind);
  const extMismatch =
    !uriExt ||
    (MIME_TO_EXT[cleanMime(mimeType)] &&
      uriExt !== expectedExt &&
      !(uriExt === "jpeg" && expectedExt === "jpg"));

  if (!isSpecialScheme && !extMismatch) {
    return { uri, temporary: false, size: readNativeFileSize(uri) };
  }

  const tempName = `upload_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${expectedExt}`;
  const target = new File(Paths.cache, tempName);
  try {
    await Promise.resolve(new File(uri).copy(target));
  } catch (error) {
    throw new Error(
      "Could not prepare the selected file for upload. Please try another photo or file.",
      { cause: error },
    );
  }
  return {
    uri: target.uri,
    temporary: true,
    size: readNativeFileSize(target.uri),
  };
}

async function buildMediaAttachment(asset, kind, prefix) {
  const defaultMime = kind === "video" ? "video/mp4" : "image/jpeg";
  const mimeType =
    cleanMime(asset.mimeType) ||
    cleanMime(asset.file?.type) ||
    deriveMimeFromDataUri(asset.uri) ||
    defaultMime;
  const name = normalizeAssetName(asset.fileName, mimeType, kind, prefix);
  const prepared = await prepareNativeUri(asset.uri, name, mimeType, kind);
  const size =
    asset.fileSize ||
    asset.file?.size ||
    prepared.size ||
    readNativeFileSize(asset.uri) ||
    0;

  return {
    uri: prepared.uri,
    temporary: prepared.temporary,
    name,
    mimeType,
    size,
    width: asset.width ?? null,
    height: asset.height ?? null,
    kind,
    file: asset.file || null,
  };
}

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

  return buildMediaAttachment(asset, "image", "photo");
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

  return buildMediaAttachment(asset, "video", "video");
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

  const isVideo =
    asset.type === "video" ||
    cleanMime(asset.mimeType).startsWith("video/");

  return buildMediaAttachment(
    asset,
    isVideo ? "video" : "image",
    isVideo ? "video" : "image",
  );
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

  const mimeType =
    cleanMime(asset.mimeType) ||
    cleanMime(asset.file?.type) ||
    deriveMimeFromDataUri(asset.uri) ||
    "application/octet-stream";
  const isImage = mimeType.startsWith("image/");
  const name = isImage
    ? normalizeAssetName(asset.name, mimeType, "image", "image")
    : asset.name || "document";

  return {
    uri: asset.uri,
    name,
    temporary: true,
    mimeType,
    size: asset.size || asset.file?.size || readNativeFileSize(asset.uri) || 0,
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
