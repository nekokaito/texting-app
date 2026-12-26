import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { API_URL } from "../constants/API";

// picks profile picture
export async function pickProfilePicture() {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });
  return result.canceled ? null : (result.assets[0] ?? null);
}

// reads image as base64
async function readImageAsBase64(asset) {
  if (Platform.OS === "web") {
    // 1. Handle data URIs directly (e.g., data:image/jpeg;base64,...)
    if (typeof asset.uri === "string" && asset.uri.startsWith("data:")) {
      const commaIndex = asset.uri.indexOf(",");
      if (commaIndex !== -1) {
        const header = asset.uri.slice(0, commaIndex);
        const mimeMatch = header.match(/^data:([^;]+);base64$/i);
        return {
          base64: asset.uri.slice(commaIndex + 1),
          detectedMimeType: mimeMatch ? mimeMatch[1].toLowerCase() : null,
        };
      }
    }

    // 2. Read from browser File/Blob or fetch blob: URI
    let blob = asset.file instanceof Blob ? asset.file : null;
    if (!blob) {
      const response = await fetch(asset.uri);
      if (!response.ok) {
        throw new Error("Unable to read the selected image.");
      }
      blob = await response.blob();
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === "string") {
          resolve(reader.result);
        } else {
          reject(new Error("Failed to encode image as Base64."));
        }
      };
      reader.onerror = () => reject(new Error("Failed to read image file."));
      reader.readAsDataURL(blob);
    });

    const commaIndex = dataUrl.indexOf(",");
    const base64 = commaIndex !== -1 ? dataUrl.slice(commaIndex + 1) : "";
    return {
      base64,
      detectedMimeType: blob.type ? blob.type.toLowerCase() : null,
    };
  }

  // Native (iOS / Android)
  const base64 = await FileSystem.readAsStringAsync(asset.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  return {
    base64,
    detectedMimeType: null,
  };
}

// uploads profile picture
export async function uploadProfilePicture(asset) {
  // Read the selected image as Base64 on both Web and Native.
  const { base64: base64Image, detectedMimeType } =
    await readImageAsBase64(asset);

  let mimeType = (
    asset.mimeType ||
    detectedMimeType ||
    "image/jpeg"
  ).toLowerCase();

  if (mimeType === "image/jpg") {
    mimeType = "image/jpeg";
  }

  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

  if (!allowedTypes.includes(mimeType)) {
    throw new Error("Please select a JPEG, PNG, or WebP image.");
  }

  if (!base64Image) {
    throw new Error("Unable to read the selected image.");
  }

  // Send JSON instead of multipart FormData.
  const response = await fetch(`${API_URL}/api/media/profile-picture`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      image: base64Image,
      mimeType,
      fileName: asset.fileName || "profile-picture",
    }),
  });

  const data = await response.json();

  if (!response.ok || !data.success || !data.secure_url) {
    throw new Error(data.message || "Failed to upload profile picture.");
  }

  return data.secure_url;
}
