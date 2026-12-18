import { File } from "expo-file-system";
import * as LegacyFileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { API_URL } from "../constants/API";

// gets the signed upload details from the server
export async function getUploadSignature(token = null) {
  const response = await fetch(`${API_URL}/api/media/signature`, {
    method: "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });

  const data = await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      data.message || "Could not get Cloudinary upload signature",
    );
  }

  return data;
}

// uploads an attachment using the platform's supported method
export async function uploadToCloudinary(attachment, token = null) {
  const signatureData = await getUploadSignature(token);

  const cloudinaryUrl = `https://api.cloudinary.com/v1_1/${signatureData.cloudName}/auto/upload`;
  const fileName = attachment.name || attachment.fileName || "attachment";
  const mimeType =
    attachment.mimeType || attachment.type || "application/octet-stream";

  // 1. Web upload
  if (Platform.OS === "web") {
    let webFile = attachment.file;

    if (!webFile) {
      const fileResponse = await fetch(attachment.uri);
      if (!fileResponse.ok) {
        throw new Error("Could not read the selected file");
      }
      const blob = await fileResponse.blob();
      webFile = new globalThis.File([blob], fileName, { type: mimeType });
    }

    const formData = new FormData();
    formData.append("file", webFile);
    formData.append("api_key", String(signatureData.apiKey));
    formData.append("timestamp", String(signatureData.timestamp));
    formData.append("folder", signatureData.folder);
    formData.append("signature", signatureData.signature);

    const uploadResponse = await fetch(cloudinaryUrl, {
      method: "POST",
      body: formData,
    });

    const uploadData = await uploadResponse.json();
    if (!uploadResponse.ok || !uploadData.secure_url) {
      throw new Error(uploadData.error?.message || "Cloudinary upload failed");
    }
    return uploadData;
  }

  // 2. Native iOS / Android upload (supports all file types: PDF, Office, Archives, Audio, Images, Videos)
  try {
    const formData = new FormData();
    const nativeFile = new File(attachment.uri);
    formData.append("file", nativeFile);
    formData.append("api_key", String(signatureData.apiKey));
    formData.append("timestamp", String(signatureData.timestamp));
    formData.append("folder", signatureData.folder);
    formData.append("signature", signatureData.signature);

    const uploadResponse = await fetch(cloudinaryUrl, {
      method: "POST",
      body: formData,
    });

    const uploadData = await uploadResponse.json();
    if (!uploadResponse.ok || !uploadData.secure_url) {
      throw new Error(uploadData.error?.message || "Cloudinary upload failed");
    }
    return uploadData;
  } catch {
    // Fallback to Expo legacy multipart upload if content:// or cache URI needs streaming
    const result = await LegacyFileSystem.uploadAsync(
      cloudinaryUrl,
      attachment.uri,
      {
        httpMethod: "POST",
        uploadType: LegacyFileSystem.FileSystemUploadType.MULTIPART,
        fieldName: "file",
        mimeType,
        parameters: {
          api_key: String(signatureData.apiKey),
          timestamp: String(signatureData.timestamp),
          folder: String(signatureData.folder),
          signature: String(signatureData.signature),
        },
      },
    );

    const parsed = JSON.parse(result.body || "{}");
    if (result.status < 200 || result.status >= 300 || !parsed.secure_url) {
      throw new Error(parsed.error?.message || "Cloudinary upload failed");
    }
    return parsed;
  }
}

export async function uploadAttachmentToCloudinary(attachment, token = null) {
  const uploaded = await uploadToCloudinary(attachment, token);
  return {
    fileName: attachment.name || attachment.fileName || "Attachment",
    filePath: uploaded.secure_url,
    fileUrl: uploaded.secure_url,
    fileType:
      attachment.mimeType || attachment.type || "application/octet-stream",
    fileSize: attachment.size || attachment.fileSize || uploaded.bytes || 0,
    width: uploaded.width || attachment.width || null,
    height: uploaded.height || attachment.height || null,
  };
}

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
    fileSize: file.fileSize || file.size || data.bytes || 0,
    mimeType: file.mimeType || file.type || "application/octet-stream",
  };
}
