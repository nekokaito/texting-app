import * as FileSystem from "expo-file-system";
import * as WebBrowser from "expo-web-browser";
import { Linking, Platform, Share } from "react-native";

import { API_URL } from "../constants/API";

const localDocumentCache = new Map();

/**
 * Returns a proxy URL for Cloudinary resources / PDFs that require backend signature/streaming.
 */
export function getProxyMediaUrl(url, fileName) {
  if (!url) return "";
  const stringUrl = String(url);

  // If already proxied, return as-is
  if (stringUrl.includes("/api/media/file")) {
    return stringUrl;
  }

  // Route Cloudinary URLs and PDF files through backend proxy
  if (
    stringUrl.includes("res.cloudinary.com") ||
    stringUrl.toLowerCase().endsWith(".pdf") ||
    stringUrl.toLowerCase().includes(".pdf?")
  ) {
    const encodedUrl = encodeURIComponent(stringUrl);
    const encodedName = fileName ? encodeURIComponent(fileName) : "";
    return `${API_URL}/api/media/file?url=${encodedUrl}${encodedName ? `&name=${encodedName}` : ""}`;
  }

  return stringUrl;
}

function hashString(input) {
  let hash = 0;
  const str = String(input || "");
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function getSafeLocalDocFileName(originalUrl, fileName) {
  const cleanUrl = String(originalUrl || "").split("?")[0];
  const urlLeaf = cleanUrl.split("/").pop() || "";
  const baseCandidate = (fileName && fileName !== "Attachment"
    ? fileName
    : urlLeaf || "document.pdf"
  ).replace(/[^a-zA-Z0-9._-]/g, "_");

  const prefix = hashString(cleanUrl || baseCandidate);

  if (/\.[a-zA-Z0-9]{2,5}$/.test(baseCandidate)) {
    return `${prefix}_${baseCandidate}`;
  }

  const extMatch = urlLeaf.match(/\.[a-zA-Z0-9]{2,5}$/);
  const ext = extMatch ? extMatch[0] : ".pdf";
  return `${prefix}_${baseCandidate}${ext}`;
}

function getMimeTypeFromFileName(fileName, url) {
  const target = `${fileName || ""} ${url || ""}`.toLowerCase();
  if (target.includes(".pdf")) return "application/pdf";
  if (target.includes(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (target.includes(".doc")) return "application/msword";
  if (target.includes(".xlsx")) {
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (target.includes(".xls")) return "application/vnd.ms-excel";
  if (target.includes(".pptx")) {
    return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  }
  if (target.includes(".ppt")) return "application/vnd.ms-powerpoint";
  if (target.includes(".txt")) return "text/plain";
  if (target.includes(".csv")) return "text/csv";
  return "application/pdf";
}

async function downloadDocumentToDevice(originalUrl, downloadUrl, fileName) {
  if (Platform.OS === "web") return downloadUrl;

  if (localDocumentCache.has(originalUrl)) {
    return localDocumentCache.get(originalUrl);
  }

  const safeName = getSafeLocalDocFileName(originalUrl, fileName);

  // New Expo FileSystem API (SDK 52+)
  if (FileSystem.File && FileSystem.Paths) {
    const dir = new FileSystem.Directory(FileSystem.Paths.cache, "chat_docs");
    if (!dir.exists) {
      dir.create({ intermediates: true });
    }
    const targetFile = new FileSystem.File(dir, safeName);
    if (targetFile.exists && targetFile.size > 0) {
      localDocumentCache.set(originalUrl, targetFile.uri);
      return targetFile.uri;
    }

    const downloaded = await FileSystem.File.downloadFileAsync(
      downloadUrl,
      targetFile,
      { idempotent: true },
    );
    localDocumentCache.set(originalUrl, downloaded.uri);
    return downloaded.uri;
  }

  // Legacy Expo FileSystem API
  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!baseDir) {
    throw new Error("Local storage directory unavailable");
  }

  const dirUri = `${baseDir}chat_docs/`;
  await FileSystem.makeDirectoryAsync(dirUri, { intermediates: true }).catch(
    () => {},
  );
  const fileUri = `${dirUri}${safeName}`;

  const info = await FileSystem.getInfoAsync(fileUri);
  if (info.exists && info.size > 0) {
    localDocumentCache.set(originalUrl, fileUri);
    return fileUri;
  }

  const result = await FileSystem.downloadAsync(downloadUrl, fileUri);
  if (!result?.uri) {
    throw new Error("Document download returned empty URI");
  }

  localDocumentCache.set(originalUrl, result.uri);
  return result.uri;
}

/**
 * Downloads the document to the device and opens it in the phone's native PDF viewer / app chooser.
 */
// opens a shared document using the current platform
export async function openDocumentInApp(url, fileName) {
  if (!url) return;
  const proxiedUrl = getProxyMediaUrl(url, fileName);

  if (Platform.OS === "web") {
    window.open(proxiedUrl, "_blank");
    return;
  }

  try {
    const localUri = await downloadDocumentToDevice(url, proxiedUrl, fileName);
    const mimeType = getMimeTypeFromFileName(fileName, url);

    if (Platform.OS === "android") {
      const contentUri = await FileSystem.getContentUriAsync(localUri);

      // Prefer Android's native ACTION_VIEW app chooser if expo-intent-launcher is installed
      let IntentLauncher = null;
      try {
        IntentLauncher = require("expo-intent-launcher");
      } catch {}

      if (IntentLauncher?.startActivityAsync) {
        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
          data: contentUri,
          flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
          type: mimeType,
        });
        return;
      }

      // Built-in React Native fallback using content:// URI
      await Linking.openURL(contentUri);
      return;
    }

    if (Platform.OS === "ios") {
      let Sharing = null;
      try {
        Sharing = require("expo-sharing");
      } catch {}

      if (Sharing?.shareAsync && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(localUri, {
          mimeType,
          UTI: mimeType === "application/pdf" ? "com.adobe.pdf" : undefined,
        });
        return;
      }

      // Built-in iOS native sheet (Books, Files, Acrobat, Quick Look Markup)
      await Share.share({
        url: localUri,
        title: fileName || "Document",
      });
      return;
    }
  } catch (err) {
    console.warn("[DocumentOpen] Native viewer fallback:", err);
  }

  // Fallback to external browser if native file intent fails
  try {
    await WebBrowser.openBrowserAsync(proxiedUrl, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
      controlsColor: "#8B5CF6",
      showTitle: true,
    });
  } catch (err) {
    console.error("Failed to open document:", err);
  }
}