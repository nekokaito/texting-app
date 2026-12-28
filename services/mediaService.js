import { File, Paths, UploadType } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { API_URL } from "../constants/API";
import { classifyMedia, mediaSizeError } from "../utils/mediaPolicy.mjs";
import { createUploadGate } from "../utils/uploadGate.mjs";

export const mediaUploadGate = createUploadGate();

// tracks whether a media upload is in progress
export function useMediaUploadBusy() {
  return useSyncExternalStore(
    mediaUploadGate.subscribe,
    mediaUploadGate.isActive,
    () => false,
  );
}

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
};

function getExtension(value) {
  const leaf = String(value || "").split(/[?#]/)[0].split("/").pop() || "";
  const dot = leaf.lastIndexOf(".");
  if (dot <= 0 || dot === leaf.length - 1) return "";
  return leaf.slice(dot + 1).toLowerCase();
}

function getDataUriMime(uri) {
  const match = /^data:([^;,]+)/i.exec(String(uri || ""));
  return match ? match[1].toLowerCase().trim() : "";
}

function safeNativeFileSize(uri) {
  if (Platform.OS === "web" || !uri) return 0;
  try {
    return new File(uri).size || 0;
  } catch {
    return 0;
  }
}

// check the file itself when a device picker omits the size
export async function inspectAttachment(attachment, signal) {
  let webFile = attachment.file;
  const rawDeclaredType = String(attachment.mimeType || "")
    .toLowerCase()
    .split(";")[0]
    .trim();
  const uriMime =
    Platform.OS === "web" && !rawDeclaredType ? getDataUriMime(attachment.uri) : "";
  if (Platform.OS === "web" && !webFile) {
    const response = await fetch(attachment.uri, { signal });
    if (!response.ok) throw new Error("Unable to read the selected file.");
    webFile = await response.blob();
  }

  const webMime = String(webFile?.type || "").toLowerCase().split(";")[0].trim();
  const declaredType =
    rawDeclaredType && rawDeclaredType !== "application/octet-stream"
      ? rawDeclaredType
      : webMime || uriMime || "application/octet-stream";

  let name = String(attachment.name || attachment.fileName || "").trim();
  if (!name && declaredType.startsWith("image/")) {
    name = `image_${Date.now()}.${MIME_TO_EXT[declaredType] || "jpg"}`;
  } else if (!name && declaredType.startsWith("video/")) {
    name = `video_${Date.now()}.${MIME_TO_EXT[declaredType] || "mp4"}`;
  } else if (name && !name.includes(".") && MIME_TO_EXT[declaredType]) {
    name = `${name}.${MIME_TO_EXT[declaredType]}`;
  }

  const kind = classifyMedia(name, declaredType);
  if (!kind) throw new Error("This file type is not supported.");
  const extension = getExtension(name);
  const mimeType =
    declaredType === "application/octet-stream" && kind !== "document" && extension
      ? kind + "/" + (extension === "jpg" ? "jpeg" : extension)
      : declaredType;

  const size =
    webFile?.size ||
    attachment.size ||
    attachment.fileSize ||
    safeNativeFileSize(attachment.uri);
  const error = mediaSizeError(kind, size);
  if (error) throw new Error(error);

  return { name, mimeType, webFile, kind };
}

// the caller holds the upload gate until the attachment flow finishes
export async function uploadMedia(
  attachment,
  token,
  controller = new AbortController(),
) {
  const { signal } = controller;
  let timedOut = false;
  let tempUploadFile = null;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 120_000);

  try {
    const { name, mimeType, webFile, kind } = await inspectAttachment(
      attachment,
      signal,
    );
    const url = API_URL + "/api/media/attachments";
    const headers = {
      Authorization: "Bearer " + token,
      Accept: "application/json",
    };
    let status;
    let responseBody;
    try {
      if (Platform.OS === "web") {
        const body = new FormData();
        body.append(
          "file",
          webFile.slice(0, webFile.size, mimeType),
          name || "file",
        );
        const response = await fetch(url, {
          method: "POST",
          headers,
          body,
          signal,
        });
        status = response.status;
        responseBody = await response.text();
      } else {
        // copy special or extension-mismatched native uris to cache before multipart upload
        let uploadUri = attachment.uri;
        const lowerUri = String(uploadUri || "").toLowerCase();
        const uriExt = getExtension(uploadUri);
        const targetExt =
          MIME_TO_EXT[mimeType] ||
          getExtension(name) ||
          (kind === "video" ? "mp4" : "jpg");
        const needsCopy =
          lowerUri.startsWith("content://") ||
          lowerUri.startsWith("ph://") ||
          !uriExt ||
          (MIME_TO_EXT[mimeType] &&
            uriExt !== targetExt &&
            !(uriExt === "jpeg" && targetExt === "jpg"));
        if (needsCopy) {
          tempUploadFile = new File(
            Paths.cache,
            `multipart_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${targetExt}`,
          );
          await Promise.resolve(new File(uploadUri).copy(tempUploadFile));
          uploadUri = tempUploadFile.uri;
        }
        // expo's native fetch cannot encode uri objects in multipart forms
        const response = await new File(uploadUri).upload(url, {
          uploadType: UploadType.MULTIPART,
          fieldName: "file",
          mimeType,
          headers,
          signal,
        });
        status = response.status;
        responseBody = response.body;
      }
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error("Upload failed. Please try again.", { cause: error });
    }

    let data;
    try {
      data = JSON.parse(responseBody);
    } catch {
      // the status still identifies the failure if a proxy returns a non-json response
      data = null;
    }
    if (status < 200 || status >= 300 || !data?.secure_url) {
      const fallback = status
        ? `Upload failed (HTTP ${status}). Please try again.`
        : "Upload failed. Please try again.";
      const error = new Error(data?.message || data?.error || fallback);
      error.status = status;
      throw error;
    }
    return data;
  } catch (error) {
    if (timedOut) {
      const timeoutError = new Error("Upload timed out. Please try again.");
      timeoutError.name = "TimeoutError";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    if (tempUploadFile) {
      try {
        if (tempUploadFile.exists) tempUploadFile.delete();
      } catch {
        console.warn("Could not remove temporary multipart upload file.");
      }
    }
  }
}

// uploads to cloudinary
export function uploadToCloudinary(attachment, token) {
  return mediaUploadGate.run(() => uploadMedia(attachment, token));
}

// uploads attachment to cloudinary
export async function uploadAttachmentToCloudinary(attachment, token = null) {
  const uploaded = await uploadToCloudinary(attachment, token);
  return {
    fileName: attachment.name || attachment.fileName || "Attachment",
    filePath: uploaded.secure_url,
    fileUrl: uploaded.secure_url,
    fileType:
      attachment.mimeType || attachment.type || "application/octet-stream",
    fileSize: uploaded.bytes,
    width: uploaded.width || attachment.width || null,
    height: uploaded.height || attachment.height || null,
  };
}

// uploads document to cloudinary
export async function uploadDocumentToCloudinary(file, token = null) {
  const data = await uploadToCloudinary(file, token);
  return {
    url: data.secure_url,
    publicId: data.public_id,
    resourceType: data.resource_type,
    format: data.format,
    width: data.width || null,
    height: data.height || null,
    fileName: file.fileName || file.name || "document",
    fileSize: data.bytes,
    mimeType: file.mimeType || file.type || "application/octet-stream",
  };
}
