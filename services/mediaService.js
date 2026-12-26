import { File, UploadType } from "expo-file-system";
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

// check the file itself when a device picker omits the size
export async function inspectAttachment(attachment, signal) {
  const name = attachment.name || attachment.fileName;
  const declaredType = attachment.mimeType || "application/octet-stream";
  const kind = name && classifyMedia(name, declaredType);
  if (!kind) throw new Error("This file type is not supported.");
  const extension = name.split(".").pop().toLowerCase();
  const mimeType =
    declaredType === "application/octet-stream" && kind !== "document"
      ? kind + "/" + (extension === "jpg" ? "jpeg" : extension)
      : declaredType;

  let webFile = attachment.file;
  if (Platform.OS === "web" && !webFile) {
    const response = await fetch(attachment.uri, { signal });
    if (!response.ok) throw new Error("Unable to read the selected file.");
    webFile = await response.blob();
  }

  const size =
    webFile?.size ||
    attachment.size ||
    attachment.fileSize ||
    (Platform.OS === "web" ? 0 : new File(attachment.uri).size);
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
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 120_000);

  try {
    const { name, mimeType, webFile } = await inspectAttachment(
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
        body.append("file", webFile.slice(0, webFile.size, mimeType), name);
        const response = await fetch(url, {
          method: "POST",
          headers,
          body,
          signal,
        });
        status = response.status;
        responseBody = await response.text();
      } else {
        // expo's native fetch cannot encode uri objects in multipart forms
        const response = await new File(attachment.uri).upload(url, {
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
      const error = new Error(
        data?.message || data?.error || "Upload failed. Please try again.",
      );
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
