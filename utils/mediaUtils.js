import * as WebBrowser from "expo-web-browser";
import { API_URL } from "../constants/API";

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

/**
 * Smart attachment opener:
 * - Images and Videos can use In-App Media Viewer Modal or WebBrowser
 * - PDFs and Documents use WebBrowser.openBrowserAsync with proxied URL
 */
export async function openDocumentInApp(url, fileName) {
  if (!url) return;
  const proxiedUrl = getProxyMediaUrl(url, fileName);

  try {
    await WebBrowser.openBrowserAsync(proxiedUrl, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
      controlsColor: "#8B5CF6",
      showTitle: true,
    });
  } catch (err) {
    console.error("Failed to open document in-app browser:", err);
  }
}
