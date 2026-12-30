import { Directory, File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import * as WebBrowser from "expo-web-browser";
import { Linking, Platform, Share } from "react-native";

import { API_URL } from "../constants/API";
import { openPdfViewer } from "./pdfViewerBus";
import { getItem, removeItem, saveItem } from "./storage";

const documentDownloads = new Map();
const MEDIA_TOKEN_KEY = "media_read_token";
const MEDIA_TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;

let mediaTokenCache = null;
let mediaTokenRefresh = null;
let tokenEpoch = 0;

// reads the current auth token from the stored session
async function getAuthToken() {
  try {
    const session = JSON.parse((await getItem("user_session")) || "null");
    return session?.token || "";
  } catch {
    return "";
  }
}

// checks whether a cached media token is present and unexpired
function isMediaTokenUsable(entry, marginMs = 0) {
  return Boolean(
    entry?.token &&
      Number.isFinite(Number(entry.expiresAt)) &&
      Number(entry.expiresAt) - Date.now() > marginMs,
  );
}

// loads a persisted media token into memory so cold starts can sign media URLs
export async function hydrateMediaToken() {
  if (isMediaTokenUsable(mediaTokenCache)) return mediaTokenCache;
  const startEpoch = tokenEpoch;
  try {
    const raw = await getItem(MEDIA_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (isMediaTokenUsable(parsed)) {
      if (startEpoch === tokenEpoch && !mediaTokenCache) {
        mediaTokenCache = parsed;
      }
      return parsed;
    }
  } catch {}
  return null;
}

// fetches and caches a fresh short-lived media read token
export async function refreshMediaToken() {
  if (isMediaTokenUsable(mediaTokenCache, MEDIA_TOKEN_REFRESH_MARGIN_MS)) {
    return mediaTokenCache;
  }
  if (mediaTokenRefresh) return mediaTokenRefresh;
  const startEpoch = tokenEpoch;
  const request = (async () => {
    const authToken = await getAuthToken();
    if (!authToken) return null;
    try {
      const response = await fetch(`${API_URL}/api/media/token`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!response.ok) return null;
      const data = await response.json();
      if (!data?.token || !data?.expiresAt) return null;
      // drop results that resolved after a logout bumped the epoch
      if (startEpoch !== tokenEpoch) return null;
      const entry = { token: data.token, expiresAt: data.expiresAt };
      mediaTokenCache = entry;
      await saveItem(MEDIA_TOKEN_KEY, JSON.stringify(entry)).catch(() => {});
      return entry;
    } catch {
      return null;
    }
  })().finally(() => {
    if (mediaTokenRefresh === request) mediaTokenRefresh = null;
  });
  mediaTokenRefresh = request;
  return request;
}

// clears the cached and persisted media token (on logout/session expiry)
export async function clearMediaToken() {
  tokenEpoch += 1;
  mediaTokenCache = null;
  mediaTokenRefresh = null;
  try {
    await removeItem(MEDIA_TOKEN_KEY);
  } catch {}
}

// appends the signed media token to a proxy URL when available
function withMediaToken(targetUrl) {
  if (!isMediaTokenUsable(mediaTokenCache)) return targetUrl;
  if (/[?&]mt=/.test(targetUrl)) return targetUrl;
  const separator = targetUrl.includes("?") ? "&" : "?";
  return `${targetUrl}${separator}mt=${encodeURIComponent(mediaTokenCache.token)}`;
}

/**
 * Returns a proxy URL for Cloudinary resources / PDFs that require backend signature/streaming.
 */
export function getProxyMediaUrl(url, fileName) {
  if (!url) return "";
  const stringUrl = String(url);

  // if already proxied, keep the URL but ensure it carries the media token
  if (stringUrl.includes("/api/media/file")) {
    return withMediaToken(stringUrl);
  }

  // only cloudinary delivery URLs use the media proxy
  if (/^https:\/\/res\.cloudinary\.com\//i.test(stringUrl)) {
    const encodedUrl = encodeURIComponent(stringUrl);
    const encodedName = fileName ? encodeURIComponent(fileName) : "";
    return withMediaToken(
      `${API_URL}/api/media/file?url=${encodedUrl}${encodedName ? `&name=${encodedName}` : ""}`,
    );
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
  const headers = {};
  if (API_URL && downloadUrl.startsWith(API_URL)) {
    const token = await getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const task = File.downloadFileAsync(downloadUrl, partial, {
    idempotent: true,
    headers,
  })
    .then(async (file) => {
      if (target.exists) target.delete();
      await file.move(target);
      return target.uri;
    })
    .finally(() => {
      documentDownloads.delete(originalUrl);
      if (partial.exists) partial.delete();
    });
  documentDownloads.set(originalUrl, task);
  return task;
}

// gets lowercase extension from file name or url without query strings
function getDocumentExtension(url, fileName) {
  for (const candidate of [fileName, url]) {
    const clean = String(candidate || "")
      .split("?")[0]
      .split("#")[0];
    let decoded = clean;
    try {
      decoded = decodeURIComponent(clean);
    } catch {}
    const match = /\.[a-zA-Z0-9]{2,5}$/.exec(decoded);
    if (match) return match[0].toLowerCase();
  }
  return "";
}

const OFFICE_EXTENSIONS = new Set([
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
]);

/**
 * Opens documents in-app (PDF) or in an external app (Office docs and other files).
 */
export async function openDocumentInApp(url, fileName, mimeType) {
  if (!url) return;
  const extension = getDocumentExtension(url, fileName);
  const normalizedMime = String(mimeType || "").toLowerCase();
  const isPdfMime = normalizedMime.includes("application/pdf");

  // PDFs use the built-in native/web viewer; mime detection covers extensionless URLs
  if (
    extension === ".pdf" ||
    (isPdfMime && !OFFICE_EXTENSIONS.has(extension))
  ) {
    openPdfViewer({
      fileUrl: url,
      fileName: fileName || "Document.pdf",
      mimeType: normalizedMime || "application/pdf",
    });
    return;
  }

  const proxiedUrl = getProxyMediaUrl(url, fileName);

  if (Platform.OS === "web") {
    try {
      const headers = {};
      if (API_URL && proxiedUrl.startsWith(API_URL)) {
        const token = await getAuthToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const response = await fetch(proxiedUrl, { headers });
      if (!response.ok) {
        console.warn("[DocumentOpen] Download failed:", response.status);
        return;
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    } catch (err) {
      console.warn("[DocumentOpen] Web download failed:", err);
    }
    return;
  }

  try {
    const localUri = await downloadDocumentToDevice(url, proxiedUrl, fileName);
    const mimeType = getMimeTypeFromFileName(fileName, url);
    const isOffice = OFFICE_EXTENSIONS.has(extension);

    if (Platform.OS === "android") {
      const contentUri = await getContentUriAsync(localUri);

      try {
        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
          data: contentUri,
          flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
          type: mimeType,
        });
        return;
      } catch (intentError) {
        console.warn("[DocumentOpen] Android viewer launch failed:", intentError);
      }

      // Fall back to the system share sheet when no viewer app is installed
      try {
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(localUri, { mimeType });
          return;
        }
      } catch (shareError) {
        console.warn("[DocumentOpen] Android share fallback failed:", shareError);
      }

      await Linking.openURL(proxiedUrl).catch(() => {});
      return;
    }

    if (Platform.OS === "ios") {
      if (await Sharing.isAvailableAsync()) {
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
