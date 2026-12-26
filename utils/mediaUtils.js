import { Directory, File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as WebBrowser from "expo-web-browser";
import { Linking, Platform, Share } from "react-native";

import { API_URL } from "../constants/API";

const documentDownloads = new Map();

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

  // only cloudinary delivery URLs use the media proxy
  if (/^https:\/\/res\.cloudinary\.com\//i.test(stringUrl)) {
    const encodedUrl = encodeURIComponent(stringUrl);
    const encodedName = fileName ? encodeURIComponent(fileName) : "";
    return `${API_URL}/api/media/file?url=${encodedUrl}${encodedName ? `&name=${encodedName}` : ""}`;
  }

  return stringUrl;
}

// hashes string
function hashString(input) {
  let hash = 0;
  const str = String(input || "");
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

// gets safe local doc file name
function getSafeLocalDocFileName(originalUrl, fileName) {
  const cleanUrl = String(originalUrl || "").split("?")[0];
  const urlLeaf = cleanUrl.split("/").pop() || "";
  const baseCandidate = (
    fileName && fileName !== "Attachment" ? fileName : urlLeaf || "document.pdf"
  ).replace(/[^a-zA-Z0-9._-]/g, "_");

  const prefix = hashString(cleanUrl || baseCandidate);

  if (/\.[a-zA-Z0-9]{2,5}$/.test(baseCandidate)) {
    return `${prefix}_${baseCandidate}`;
  }

  const extMatch = urlLeaf.match(/\.[a-zA-Z0-9]{2,5}$/);
  const ext = extMatch ? extMatch[0] : ".pdf";
  return `${prefix}_${baseCandidate}${ext}`;
}

// gets mime type from file name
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

// downloads document to device
async function downloadDocumentToDevice(originalUrl, downloadUrl, fileName) {
  if (Platform.OS === "web") return downloadUrl;
  if (documentDownloads.has(originalUrl))
    return documentDownloads.get(originalUrl);

  const dir = new Directory(Paths.cache, "chat_docs");
  dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, getSafeLocalDocFileName(originalUrl, fileName));
  if (target.exists && target.size > 0) return target.uri;

  // move the completed file into place so interrupted downloads cannot be reused
  const partial = new File(dir, `${target.name}.partial`);
  const task = File.downloadFileAsync(downloadUrl, partial, {
    idempotent: true,
  })
    .then((file) => {
      if (target.exists) target.delete();
      file.move(target);
      return target.uri;
    })
    .finally(() => {
      documentDownloads.delete(originalUrl);
      if (partial.exists) partial.delete();
    });
  documentDownloads.set(originalUrl, task);
  return task;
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
      const contentUri = await getContentUriAsync(localUri);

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
